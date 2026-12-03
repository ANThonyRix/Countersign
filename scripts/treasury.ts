import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";
import { config, ROOT } from "../src/config.ts";
import { agentAccount } from "../src/core/wallet.ts";
import { assessTreasury, readPortfolio, readReserves } from "../src/treasury/assessment.ts";
import { buyUsdc, marketBudgetUsd, quoteUsdc } from "../src/treasury/market.ts";
import { signTreasuryReport } from "../src/treasury/report.ts";

const help = `Stablecoin Treasury Intelligence (#51)

  npm run treasury -- example                        Offline calculation using illustrative market prices
  npm run treasury -- quote [--network sepolia|solana]
  npm run treasury -- run [--network sepolia|solana] [--portfolio file] [--reserves file]
  npm run treasury -- watch [--network sepolia|solana] [--portfolio file] [--reserves file] [--count 2] [--interval-seconds 900]

run/watch buy up to 0.02 test USDC per report on Sepolia escrow (default) or Solana Devnet x402. Each report is signed and saved outside the public memo directory.
watch runs in the foreground with 2–12 reports and a minimum interval of 60 seconds.`;

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));

function readInputs(portfolio?: string, reserves?: string) {
  return {
    portfolio: readPortfolio(readJson(portfolio ?? path.join(ROOT, "examples", "treasury-portfolio.json"))),
    reserves: readReserves(readJson(reserves ?? path.join(ROOT, "examples", "treasury-usdc-reserves.json"))),
  };
}

function parseIntOption(value: string, name: string, min: number, max: number): number {
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be between ${min} and ${max}.`);
  }
  return parsed;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      portfolio: { type: "string" }, reserves: { type: "string" },
      network: { type: "string" },
      count: { type: "string" }, "interval-seconds": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, extra] = positionals;
  if (!command || values.help) return console.log(help);
  if (extra || !["example", "quote", "run", "watch"].includes(command)) throw new Error(help);
  const network = values.network ?? "sepolia";
  if (network !== "sepolia" && network !== "solana") throw new Error("--network must be sepolia or solana.");
  if (command === "example" && values.network !== undefined) throw new Error("example is offline; choose --network with quote, run or watch.");
  if (command !== "watch" && (values.count !== undefined || values["interval-seconds"] !== undefined)) {
    throw new Error("--count and --interval-seconds apply to watch only.");
  }
  if (command === "quote") {
    const prices = await quoteUsdc(network);
    console.log(JSON.stringify({ network, quotes: prices.map(({ miner, priceUsd }) => ({ miner, priceUsd })), capTestUsdc: marketBudgetUsd }, null, 2));
    return;
  }
  const inputs = readInputs(values.portfolio, values.reserves);
  if (command === "example") {
    const assessment = assessTreasury(inputs.portfolio, inputs.reserves, { observedMicros: 999_900, spreadBps: 0, basis: "illustrative" });
    console.log(JSON.stringify(assessment, null, 2));
    return;
  }
  const count = command === "watch" ? parseIntOption(values.count ?? "2", "--count", 2, 12) : 1;
  const interval = parseIntOption(values["interval-seconds"] ?? "900", "--interval-seconds", 60, 86_400);
  const account = agentAccount();
  const reportDir = path.join(config.dataDir, "treasury");
  mkdirSync(reportDir, { recursive: true });
  for (let i = 0; i < count; i++) {
    if (i) await wait(interval * 1_000);
    const current = i ? readInputs(values.portfolio, values.reserves) : inputs;
    const prices = await buyUsdc(account, network);
    const { memo, assessment } = await signTreasuryReport(current.portfolio, current.reserves, prices, account);
    const file = path.join(reportDir, memo.id + ".json");
    writeFileSync(file, JSON.stringify(memo, null, 2) + "\n", { flag: "wx" });
    console.log(JSON.stringify({ report: file, digest: memo.digest, network: memo.network.chain, costTestUsdc: memo.cost.total_usd, ...assessment, error: prices.error }, null, 2));
    if (!prices.market) process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
