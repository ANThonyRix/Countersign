import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { verifyMemoSignature } from "../src/core/memo.ts";
import { solanaDevnet, solanaUsdc } from "../src/telegraph/solana.ts";
import { assessTreasury, consensusUsdcPrice, readPortfolio, readReserves } from "../src/treasury/assessment.ts";
import { signTreasuryReport } from "../src/treasury/report.ts";

const sample = (name: string) => JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8"));
const portfolio = readPortfolio(sample("treasury-portfolio"));
const reserves = readReserves(sample("treasury-usdc-reserves"));
const date = new Date("2026-12-03T12:00:00Z");

test("USDC valuation covers spot but exposes separate depeg and protocol withdrawal shortfalls", () => {
  const result = assessTreasury(portfolio, reserves, { observedMicros: 1_000_000, spreadBps: 0, basis: "illustrative" }, date);
  assert.equal(result.issuerEvidence.reserveSurplusUsd, 78_057_575);
  assert.equal(result.issuerEvidence.netCirculationChangeUsdc, -1_097_476_760);
  assert.equal(result.positionEvidence.restrictedUsdcCents, 15_000_000);
  assert.deepEqual(result.scenarios.map(s => [s.name, s.status, s.shortfallUsdCents]), [
    ["spot", "COVERED", 0], ["depeg", "REVIEW", 2_150_000], ["withdrawal-freeze", "REVIEW", 2_000_000],
  ]);
  assert.equal(result.status, "REVIEW");
});

test("missing agreed prices and stale issuer snapshots require review without assuming par", () => {
  const result = assessTreasury(portfolio, reserves, undefined, new Date("2026-12-16T12:00:00Z"));
  assert.equal(result.issuerEvidence.fresh, false);
  assert.equal(result.status, "REVIEW");
  assert.deepEqual(result.scenarios, []);
  assert.equal(result.reasons.length, 2);
  assert.equal(consensusUsdcPrice([980_000, 1_000_000]), undefined);
  assert.deepEqual(consensusUsdcPrice([999_900, 1_000_100]), { observedMicros: 999_900, spreadBps: 3 });
});

test("withdrawable protocol balance cannot exceed the position", () => {
  assert.throws(() => readPortfolio({
    ...portfolio, protocols: [{ name: "Locked vault", usdcCents: 100, withdrawableCents: 101 }],
  }), /withdrawable/);
});

test("a Solana market report identifies the Devnet payer separately from the report signer", async () => {
  const signer = privateKeyToAccount(generatePrivateKey());
  const payer = "5PAFXNbwdrjouwC7Qz8XpAntkoRgDEcD2iZXiZXG4WP3";
  const { memo } = await signTreasuryReport(portfolio, reserves, {
    network: "solana", paymentPayer: payer, evidence: [],
  }, signer, date);
  assert.equal(memo.network.chain, solanaDevnet);
  assert.equal(memo.network.asset, solanaUsdc);
  assert.equal(memo.payment_payer, payer);
  assert.equal(memo.agent, signer.address);
  assert.equal(memo.decision, "REVIEW");
  const signature = await verifyMemoSignature(memo);
  assert.equal(signature.digestMatches && signature.signerMatches, true);
});
