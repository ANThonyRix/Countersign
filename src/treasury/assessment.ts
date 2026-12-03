const PRICE_SCALE = 1_000_000n;
const BPS_SCALE = 10_000;
const DAY_MS = 86_400_000;
const RESERVE_MAX_AGE_DAYS = 45;
const MAX_CENTS = 10 ** 13;

export interface ReserveEvidence {
  reportUrl: string;
  redemptionTermsUrl: string;
  reportPublished: string;
  snapshots: { asOf: string; reserveUsd: number; circulationUsdc: number }[];
}

export interface TreasuryPortfolio {
  name: string;
  basis: "illustrative" | "operator-supplied";
  liquidUsdcCents: number;
  redemptionUsdCents: number;
  depegStressBps: number;
  protocols: { name: string; usdcCents: number; withdrawableCents: number }[];
}

export interface MarketPrice {
  observedMicros: number;
  spreadBps: number;
  basis: "telegraph" | "illustrative";
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  return value as Record<string, unknown>;
}

function string(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 400) throw new Error(`${label} must be a short string.`);
  return value.trim();
}

function integer(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return value;
}

function date(value: unknown, label: string): string {
  const text = string(value, label);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`${label} must be a calendar date (YYYY-MM-DD).`);
  const ms = Date.parse(text);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== text) {
    throw new Error(`${label} is not a valid calendar date.`);
  }
  return text;
}

function httpsUrl(value: unknown, label: string): string {
  const url = new URL(string(value, label));
  if (url.protocol !== "https:" || url.username || url.password) throw new Error(`${label} must be an HTTPS source URL.`);
  return url.href;
}

export function readReserves(value: unknown): ReserveEvidence {
  const input = object(value, "Issuer reserve evidence");
  const reportPublished = date(input.reportPublished, "Report publication date");
  if (!Array.isArray(input.snapshots) || input.snapshots.length < 2 || input.snapshots.length > 24) {
    throw new Error("Provide 2–24 dated reserve snapshots.");
  }
  const snapshots = input.snapshots.map((value) => {
    const snapshot = object(value, "Reserve snapshot");
    return {
      asOf: date(snapshot.asOf, "Reserve snapshot date"),
      reserveUsd: integer(snapshot.reserveUsd, "Reserve USD", 1, Number.MAX_SAFE_INTEGER),
      circulationUsdc: integer(snapshot.circulationUsdc, "USDC in circulation", 1, Number.MAX_SAFE_INTEGER),
    };
  }).sort((a, b) => a.asOf.localeCompare(b.asOf));
  if (new Set(snapshots.map(s => s.asOf)).size !== snapshots.length || snapshots.at(-1)!.asOf > reportPublished) {
    throw new Error("Reserve snapshot dates must be distinct and no later than the report publication date.");
  }
  return {
    reportUrl: httpsUrl(input.reportUrl, "Reserve report"),
    redemptionTermsUrl: httpsUrl(input.redemptionTermsUrl, "Redemption terms"),
    reportPublished,
    snapshots,
  };
}

export function readPortfolio(value: unknown): TreasuryPortfolio {
  const input = object(value, "Portfolio");
  if (input.basis !== "illustrative" && input.basis !== "operator-supplied") {
    throw new Error("Portfolio basis must be illustrative or operator-supplied.");
  }
  if (!Array.isArray(input.protocols) || input.protocols.length > 20) throw new Error("Provide 0–20 protocol positions.");
  const protocols = input.protocols.map((value) => {
    const protocol = object(value, "Protocol position");
    const usdcCents = integer(protocol.usdcCents, "Position USDC cents", 1, MAX_CENTS);
    return {
      name: string(protocol.name, "Protocol name"),
      usdcCents,
      withdrawableCents: integer(protocol.withdrawableCents, "Currently withdrawable USDC cents", 0, usdcCents),
    };
  });
  if (new Set(protocols.map(p => p.name.toLowerCase())).size !== protocols.length) {
    throw new Error("Protocol position names must be distinct.");
  }
  return {
    name: string(input.name, "Portfolio name"),
    basis: input.basis,
    liquidUsdcCents: integer(input.liquidUsdcCents, "Liquid USDC cents", 0, MAX_CENTS),
    redemptionUsdCents: integer(input.redemptionUsdCents, "Redemption USD cents", 1, MAX_CENTS),
    depegStressBps: integer(input.depegStressBps, "Depeg stress basis points", 1, 9_999),
    protocols,
  };
}

export function consensusUsdcPrice(prices: number[]): Omit<MarketPrice, "basis"> | undefined {
  if (prices.length !== 2 || prices.some(price => !Number.isSafeInteger(price) || price < 1 || price > 2_000_000)) return;
  const [low, high] = [...prices].sort((a, b) => a - b);
  const spreadBps = Math.ceil((high - low) * BPS_SCALE / low);
  if (spreadBps <= 50) return { observedMicros: low, spreadBps };
}

export function assessTreasury(portfolio: TreasuryPortfolio, reserves: ReserveEvidence, market: MarketPrice | undefined, at = new Date()) {
  const latest = reserves.snapshots.at(-1)!;
  const previous = reserves.snapshots.at(-2)!;
  const ageDays = Math.floor((at.getTime() - Date.parse(latest.asOf)) / DAY_MS);
  const issuerEvidence = {
    ...latest, previous, reportPublished: reserves.reportPublished, ageDays,
    reserveSurplusUsd: latest.reserveUsd - latest.circulationUsdc,
    backingBps: Number(BigInt(latest.reserveUsd) * BigInt(BPS_SCALE) / BigInt(latest.circulationUsdc)),
    netCirculationChangeUsdc: latest.circulationUsdc - previous.circulationUsdc,
    fresh: ageDays >= 0 && ageDays <= RESERVE_MAX_AGE_DAYS && reserves.reportPublished <= at.toISOString().slice(0, 10),
  };
  const deployedCents = portfolio.protocols.reduce((sum, position) => sum + position.usdcCents, 0);
  const withdrawableCents = portfolio.protocols.reduce((sum, position) => sum + position.withdrawableCents, 0);
  const positionEvidence = {
    basis: portfolio.basis, walletUsdcCents: portfolio.liquidUsdcCents, deployedUsdcCents: deployedCents,
    withdrawableUsdcCents: withdrawableCents, restrictedUsdcCents: deployedCents - withdrawableCents,
    protocols: portfolio.protocols,
  };
  const scenarios = [];
  if (market) {
    const spotPriceMicros = Math.min(market.observedMicros, Number(PRICE_SCALE));
    const depegPriceMicros = Math.floor(spotPriceMicros * (BPS_SCALE - portfolio.depegStressBps) / BPS_SCALE);
    const immediatelyLiquid = portfolio.liquidUsdcCents + withdrawableCents;
    for (const [name, priceMicros, liquidUsdcCents] of [
      ["spot", spotPriceMicros, immediatelyLiquid],
      ["depeg", depegPriceMicros, immediatelyLiquid],
      ["withdrawal-freeze", spotPriceMicros, portfolio.liquidUsdcCents],
    ] as const) {
      const availableUsdCents = Number(BigInt(liquidUsdcCents) * BigInt(priceMicros) / PRICE_SCALE);
      const shortfallUsdCents = Math.max(0, portfolio.redemptionUsdCents - availableUsdCents);
      scenarios.push({ name, priceMicros, liquidUsdcCents, availableUsdCents,
        redemptionUsdCents: portfolio.redemptionUsdCents, shortfallUsdCents,
        status: shortfallUsdCents ? "REVIEW" as const : "COVERED" as const });
    }
  }
  const reasons = [
    ...(!issuerEvidence.fresh ? ["Issuer reserve evidence is stale or dated in the future."] : []),
    ...(issuerEvidence.reserveSurplusUsd < 0 ? ["Reported issuer reserve value is below circulating USDC."] : []),
    ...(!market ? ["Two fresh and verified USDC/USD quotes in agreement are required."] : []),
    ...(market && Math.abs(market.observedMicros - Number(PRICE_SCALE)) >= 5_000 ? ["Observed USDC price deviates from par by at least 50 bps."] : []),
    ...scenarios.filter(s => s.shortfallUsdCents > 0).map(s => `${s.name} shortfall: $${(s.shortfallUsdCents / 100).toFixed(2)}.`),
  ];
  return { status: reasons.length ? "REVIEW" as const : "COVERED" as const, issuerEvidence, positionEvidence, market, scenarios, reasons };
}
