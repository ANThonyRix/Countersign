import { setTimeout as wait } from "node:timers/promises";
import type { LocalAccount } from "viem/accounts";
import { config } from "../config.ts";
import { Budget } from "../core/budget.ts";
import type { Evidence } from "../core/types.ts";
import { requireFundedWallet } from "../core/wallet.ts";
import { ask, computeSignalHash, getSignal, quote } from "../telegraph/client.ts";
import { solanaDevnet, startupSolanaSigner, startupSolanaWallet, verifySolanaPayment, type SolanaPaymentSigner } from "../telegraph/solana.ts";
import type { TelegraphReceipt } from "../telegraph/types.ts";
import { consensusUsdcPrice, type MarketPrice } from "./assessment.ts";

const intent = "CRYPTO_PRICE_USD";
const input = { intent, params: { symbol: "USDC" } };
const sources = ["crypto-kraken", "crypto-coinbase"] as const;
const maxAgeMs = 15 * 60_000;
const clockSkewMs = 60_000;
const devnode = "https://devnode.telegraphprotocol.com";
const maxPerSource = 0.01;
export const marketBudgetUsd = 2 * maxPerSource;
export type TreasuryNetwork = "sepolia" | "solana";
const isHash = (value: unknown): value is string => typeof value === "string" && /^0x[\da-f]{64}$/i.test(value);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "USDC market data request failed.";
}

export async function quoteUsdc(network: TreasuryNetwork = "sepolia") {
  if (config.node !== devnode || (network === "sepolia" && config.paymentRail !== "escrow")) {
    throw new Error("Treasury purchases require the public Telegraph devnode with Sepolia escrow or Solana Devnet x402.");
  }
  return Promise.all(sources.map(async miner => {
    const result = await quote(input, miner, network === "solana");
    if (!result.ok || result.amountAtomic === undefined || result.amountAtomic < 1n || result.amountAtomic > 10_000n) {
      throw new Error(`${miner} did not quote a USDC/USD check within the 0.01 test USDC cap.`);
    }
    return { miner, priceUsd: result.priceUsd!, amountAtomic: result.amountAtomic };
  }));
}

function requestMatches(value: unknown): boolean {
  const body = typeof value === "string" && value.match(/^\[intent\] CRYPTO_PRICE_USD \u2192 (\{.*\})$/);
  if (!body) return false;
  try { return JSON.parse(body[1]).symbol === "USDC"; } catch { return false; }
}

async function waitForSolanaPayment(receipt: TelegraphReceipt, payer: string, transaction: string | undefined) {
  if (!transaction || receipt.tx_hash !== transaction) return false;
  // A served x402 request may arrive while the transfer is still gaining finality.
  for (let attempt = 0; attempt < 8; attempt++) {
    if (await verifySolanaPayment(receipt, payer, transaction)) return true;
    if (attempt < 7) await wait(3_000);
  }
  return false;
}

async function verifyQuote(evidence: Evidence, expectedPayer: string, network: TreasuryNetwork, now: number) {
  const hash = evidence.signalHash;
  const receipt = evidence.receipt;
  const onSolana = network === "solana";
  const receiptMatchesPayer = onSolana
    ? receipt?.payer === expectedPayer
    : receipt?.payer?.toLowerCase() === expectedPayer.toLowerCase();
  if (!isHash(hash) || !receipt || !isHash(receipt.receipt_hash) ||
      receipt.rail !== (onSolana ? "x402" : "escrow") || (onSolana && receipt.chain !== solanaDevnet) ||
      receipt.intent !== intent || !receiptMatchesPayer ||
      !/^\d+$/.test(String(receipt.amount_uusdc)) || Number(receipt.amount_uusdc) !== Math.round(evidence.costUsd * 1e6)) {
    throw new Error("The purchase is missing a matching payment receipt or signal hash.");
  }
  const record = await getSignal(hash);
  const payload = record.payload;
  const payer = record.signal?.wallet_address ?? payload?.wallet_address;
  const localHashMatch = !!payload && computeSignalHash(payload).toLowerCase() === hash.toLowerCase();
  const nodeVerified = record.signal_hash.toLowerCase() === hash.toLowerCase() && record.verification?.verified === true;
  // Telegraph can omit the signal wallet for Solana; the linked finalized transfer authenticates the payer.
  const payerMatches = onSolana
    ? (payer === undefined || payer === "" || payer === expectedPayer) && nodeVerified && localHashMatch &&
      await waitForSolanaPayment(receipt, expectedPayer, record.signal?.tx_hash)
    : typeof payer === "string" && payer.toLowerCase() === expectedPayer.toLowerCase();
  evidence.verification = { found: true, localHashMatch, payerMatches, nodeVerified };
  const answer = payload?.response as { pair?: unknown; price?: unknown; venue?: unknown } | undefined;
  const observed = typeof payload?.timestamp === "string" ? Date.parse(payload.timestamp) : NaN;
  if (!Number.isFinite(observed) || observed > now + clockSkewMs || now - observed > maxAgeMs) {
    throw new Error("The USDC/USD signal timestamp is stale or outside the allowed clock skew.");
  }
  const venue = evidence.minerId?.slice("crypto-".length);
  const rawPrice = answer?.price;
  const price = typeof rawPrice === "number" ? rawPrice :
    typeof rawPrice === "string" && /^\d+(?:\.\d+)?$/.test(rawPrice) ? Number(rawPrice) : NaN;
  const micros = Math.floor(price * 1e6 + 1e-8);
  if (!nodeVerified || !localHashMatch || !payerMatches || record.signal?.miner_slug !== evidence.minerId ||
      record.signal?.intent_id !== intent || !requestMatches(payload?.request) ||
      answer?.pair !== "USDC-USD" || answer.venue !== venue ||
      !Number.isSafeInteger(micros) || micros < 1 || micros > 2_000_000) {
    throw new Error("The verified signal does not contain a fresh, matching USDC/USD source quote.");
  }
  evidence.result = { pair: answer.pair, venue: answer.venue, priceMicros: micros, signalObservedAt: new Date(observed).toISOString() };
  return micros;
}

export interface MarketRun {
  evidence: Evidence[];
  network: TreasuryNetwork;
  paymentPayer?: string;
  market?: MarketPrice;
  error?: string;
}

export async function buyUsdc(account: LocalAccount, network: TreasuryNetwork = "sepolia"): Promise<MarketRun> {
  const evidence: Evidence[] = [];
  const prices: number[] = [];
  let solana: SolanaPaymentSigner | undefined;
  try {
    const quotes = await quoteUsdc(network);
    if (config.maxUsdPerRun < marketBudgetUsd) throw new Error("The configured run budget is below the 0.02 test USDC treasury cap.");
    if (network === "solana") {
      if (!config.startupSolanaKeypairFile) throw new Error("Set STARTUP_SOLANA_KEYPAIR_FILE to a funded Solana Devnet JSON keypair.");
      solana = await startupSolanaSigner();
      const wallet = await startupSolanaWallet(solana);
      if (Number(wallet.usdc) < quotes.reduce((total, quote) => total + quote.priceUsd, 0)) {
        throw new Error("Fund the Solana Devnet payer with enough Circle test USDC for both quotes.");
      }
    } else {
      await requireFundedWallet(account.address);
    }
    for (const [index, minerId] of sources.entries()) {
      const budget = new Budget(maxPerSource);
      const entry: Evidence = {
        id: `usdc-usd-${minerId}`, checkId: "treasury:market", role: index === 0 ? "primary" : "crosscheck",
        intent, minerId, costUsd: 0, at: new Date().toISOString(),
      };
      evidence.push(entry);
      try {
        const result = await ask(input, { account, minerId, budget, solana });
        entry.costUsd = result.paidUsd;
        entry.receipt = result.receipt;
        entry.signalHash = result.response.signal_hash;
        entry.durationMs = result.response.duration_ms;
        entry.minerName = result.response.miner_name;
        prices.push(await verifyQuote(entry, solana?.address ?? account.address, network, Date.now()));
        entry.verdict = "clear";
      } catch (error) {
        entry.costUsd = Math.max(entry.costUsd, budget.spentUsd);
        entry.verdict = "unknown";
        entry.error = errorMessage(error);
        throw error;
      }
    }
    if (new Set(evidence.map(entry => entry.receipt?.receipt_hash)).size !== sources.length) {
      throw new Error("The two quotes do not have distinct receipts.");
    }
    if (solana && new Set(evidence.map(entry => entry.receipt?.tx_hash)).size !== sources.length) {
      throw new Error("The two Solana quotes do not have distinct finalized transfers.");
    }
    const price = consensusUsdcPrice(prices);
    if (!price) throw new Error("Independent USDC/USD quotes differ by more than 50 bps.");
    return { evidence, network, paymentPayer: solana?.address, market: { ...price, basis: "telegraph" } };
  } catch (error) {
    return { evidence, network, paymentPayer: solana?.address, error: errorMessage(error) };
  }
}
