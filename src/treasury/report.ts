import { randomUUID } from "node:crypto";
import type { LocalAccount } from "viem/accounts";
import { config } from "../config.ts";
import { signMemo } from "../core/memo.ts";
import type { Finding } from "../core/types.ts";
import { solanaDevnet, solanaUsdc } from "../telegraph/solana.ts";
import { assessTreasury, type ReserveEvidence, type TreasuryPortfolio } from "./assessment.ts";
import { marketBudgetUsd, type MarketRun } from "./market.ts";

export async function signTreasuryReport(
  portfolio: TreasuryPortfolio,
  reserves: ReserveEvidence,
  prices: MarketRun,
  account: LocalAccount,
  at = new Date(),
) {
  const assessment = assessTreasury(portfolio, reserves, prices.market, at);
  const issuer = assessment.issuerEvidence;
  const basis = portfolio.basis;
  const findings: Finding[] = [
    {
      checkId: "treasury:issuer", title: "USDC issuer reserves", why: "Track audited period coverage and the age of the published evidence.",
      verdict: !issuer.fresh ? "unknown" : issuer.reserveSurplusUsd < 0 ? "flag" : "clear",
      summary: `${issuer.asOf}: $${issuer.reserveUsd} in reported reserves vs ${issuer.circulationUsdc} USDC in circulation.${issuer.fresh ? "" : " Reserve evidence needs updating."}`,
      facts: issuer, publicSource: reserves.reportUrl, critical: true, corroboration: "not_needed", evidence: [],
    },
    {
      checkId: "treasury:market", title: "USDC/USD market evidence", why: "A spot price is distinct from issuer redemption at par.",
      verdict: !prices.market ? "unknown" : Math.abs(prices.market.observedMicros - 1_000_000) >= 5_000 ? "flag" : "clear",
      summary: prices.market ? `Lower verified venue price: $${(prices.market.observedMicros / 1e6).toFixed(6)} per USDC.` : prices.error ?? "No agreed verified price.",
      facts: prices.market ? { ...prices.market } : undefined, critical: true,
      corroboration: prices.market ? "confirmed" : "single", evidence: prices.evidence.map(item => item.id),
    },
    {
      checkId: "treasury:positions", title: "Protocol exposure and redemption access",
      why: "Issuer reserves do not guarantee liquidity in the portfolio or access to Circle Mint.",
      verdict: "clear", summary: `Protocol positions and wallet balances are ${basis}. Only amounts marked withdrawable are available in the spot scenario.`,
      facts: assessment.positionEvidence, publicSource: reserves.redemptionTermsUrl,
      critical: false, corroboration: "not_needed", evidence: [],
    },
    ...assessment.scenarios.map(scenario => ({
      checkId: `treasury:scenario:${scenario.name}`, title: `Liquidity: ${scenario.name}`,
      why: "Compare immediately available USDC valued in USD with the requested redemption.",
      verdict: scenario.shortfallUsdCents ? "flag" as const : "clear" as const,
      summary: `${scenario.status}: $${(scenario.availableUsdCents / 100).toFixed(2)} available against $${(scenario.redemptionUsdCents / 100).toFixed(2)} requested; shortfall $${(scenario.shortfallUsdCents / 100).toFixed(2)}.`,
      facts: scenario, critical: true, corroboration: "not_needed" as const, evidence: prices.evidence.map(item => item.id),
    })),
  ];
  const timestamp = at.toISOString();
  const unknown = findings.filter(f => f.verdict === "unknown").length;
  const total = Number(prices.evidence.reduce((sum, entry) => sum + entry.costUsd, 0).toFixed(6));
  const memo = await signMemo({
    memo_version: 1, id: `treasury-${timestamp.slice(0, 10)}-${randomUUID().slice(0, 8)}`,
    created_at: timestamp, pack: "treasury", mission: "Stablecoin Treasury Intelligence (#51)",
    subject: { name: portfolio.name, fields: { portfolio: JSON.stringify(portfolio), reserves: JSON.stringify(reserves) } },
    decision: assessment.status === "COVERED" ? "GO" : "REVIEW", decision_label: assessment.status,
    reasons: assessment.reasons.length ? assessment.reasons : ["The disclosed reserve evidence is current and all modeled redemptions are covered."],
    findings, evidence: prices.evidence,
    coverage: { total: findings.length, answered: findings.length - unknown, unknown, skipped: 0 },
    cost: { total_usd: total, paid_calls: prices.evidence.filter(entry => entry.costUsd > 0).length,
      budget_usd: marketBudgetUsd, per_finding_usd: Number((total / findings.length).toFixed(6)) },
    network: prices.network === "solana"
      ? { node: config.node, chain: solanaDevnet, asset: solanaUsdc }
      : { node: config.node, chain: config.network, asset: "test USDC" },
    agent: account.address,
    ...(prices.paymentPayer ? { payment_payer: prices.paymentPayer } : {}),
  }, account);
  return { memo, assessment };
}
