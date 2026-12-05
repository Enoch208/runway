export const ENGINE_VERSION = "swap-planner-v1";
export const HORIZON_MS = 72 * 60 * 60 * 1000;
export const TINYBARS = 100_000_000n;
export const SETTLEMENT_UNITS = 1_000_000n;
export const BPS = 10_000n;
const MAX_UNITS = (1n << 128n) - 1n;

export interface Obligation {
  id: string;
  label: string;
  dueAt: string;
  amount: string;
  /** Held for this obligation only and already excluded from settlementFree. */
  reserved: string;
  status?: "OPEN" | "RESERVED" | "SETTLED" | "CANCELLED";
  priority?: number; // lower values are paid first at the same deadline
}

export interface Scenario {
  id: string;
  label: string;
  mandatory: boolean;
  extraPayment: string;
  extraDueAt: string;
  /** Future mark on unsold HBAR. Does not reprice a swap already made at t0. */
  hbarPriceBps?: number;
}

export interface PlannerInput {
  mode: "SIMULATION";
  observedAt: string;
  provenance: { source: string; classification: "SYNTHETIC" | "TESTNET_REHEARSAL"; seed: number };
  hbarTinybars: string;
  settlementFree: string;
  obligations: Obligation[];
  quote: {
    observedAt: string;
    reserveTinybars: string;
    reserveSettlement: string;
    feeBps: number;
    slippageBps: number;
    gasTinybars: string;
  };
  policy: {
    version: string;
    paused: boolean;
    maxTradeTinybars: string;
    dailyLimitTinybars: string;
    spentTodayTinybars: string;
    minGasTinybars: string;
    minSettlementReserve: string;
    maxSlippageBps: number;
    quoteMaxAgeMs: number;
    horizonYieldBps: number;
    optionalPenaltyBps: number;
  };
  scenarios: Scenario[];
}

export interface Deadline {
  dueAt: string;
  due: string;
  newlyDue: string;
  available: string;
  paid: string;
  shortfall: string;
  coverageBps: string | null;
}

export interface ScenarioResult {
  id: string;
  worstShortfall: string;
  normalizedShortfallBps: string | null;
  missedObligations: number;
  terminalHbarMark: string;
  deadlines: Deadline[];
}

export interface CandidateResult {
  id: string;
  kind: "NOOP" | "SWAP";
  inputTinybars: string;
  minOutput: string;
  cost: string;
  costs: { executionLoss: string; gas: string; foregoneYield: string; optionalPenalty: string };
  feasible: boolean;
  policyReasons: string[];
  reasons: string[];
  /** Worst mandatory-scenario shortfall. */
  worstShortfall: string;
  scenarios: ScenarioResult[];
}

export interface PlannerResult {
  engineVersion: string;
  mode: "SIMULATION";
  decision: "NOOP" | "SWAP" | "ESCALATE";
  selected: CandidateResult | null;
  baseline: CandidateResult;
  alternatives: CandidateResult[];
  reason: string;
  candidateCount: number;
  truncatedCandidates: number;
}

export const min = (a: bigint, b: bigint) => a < b ? a : b;
export const max = (a: bigint, b: bigint) => a > b ? a : b;
export const ceilDiv = (n: bigint, d: bigint) => (n + d - 1n) / d;

export function units(value: unknown, name: string): bigint {
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,38})$/.test(value) || BigInt(value) > MAX_UNITS) {
    throw new Error(`Invalid atomic amount for ${name}`);
  }
  return BigInt(value);
}

function integer(value: unknown, low: number, high: number, name: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < low || value > high) {
    throw new Error(`Invalid ${name}`);
  }
}

function date(value: unknown, name: string): number {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) {
    throw new Error(`Invalid UTC timestamp for ${name}`);
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw new Error(`Invalid date for ${name}`);
  }
  return ms;
}

function label(value: unknown, name: string) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 160) throw new Error(`Invalid ${name}`);
}

function uniqueId(value: unknown, seen: Set<string>) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value) || seen.has(value)) {
    throw new Error("Invalid or duplicate ID");
  }
  seen.add(value);
}

function fields(value: unknown, allowed: string[]) {
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) throw new Error("Expected a JSON object");
  const unexpected = Object.keys(value).find(k => !allowed.includes(k));
  if (unexpected !== undefined) throw new Error("Unexpected simulation field");
}

export function validateInput(input: PlannerInput, classification: PlannerInput['provenance']['classification'] = "SYNTHETIC") {
  fields(input, ["mode", "observedAt", "provenance", "hbarTinybars", "settlementFree", "obligations", "quote", "policy", "scenarios"]);
  fields(input.provenance, ["source", "classification", "seed"]);
  fields(input.quote, ["observedAt", "reserveTinybars", "reserveSettlement", "feeBps", "slippageBps", "gasTinybars"]);
  fields(input.policy, ["version", "paused", "maxTradeTinybars", "dailyLimitTinybars", "spentTodayTinybars", "minGasTinybars", "minSettlementReserve", "maxSlippageBps", "quoteMaxAgeMs", "horizonYieldBps", "optionalPenaltyBps"]);
  if (input.mode !== "SIMULATION" || input.provenance.classification !== classification) {
    throw new Error("Unsupported simulation mode or provenance");
  }
  label(input.provenance.source, "simulation source");
  integer(input.provenance.seed, 0, 0xffffffff, "seed");
  const now = date(input.observedAt, "snapshot");
  const { policy, quote } = input;
  label(policy.version, "policy version");
  if (typeof policy.paused !== "boolean") throw new Error("Invalid pause flag");
  units(input.settlementFree, "spendable settlement");
  units(input.hbarTinybars, "HBAR balance");
  for (const name of ["maxTradeTinybars", "dailyLimitTinybars", "spentTodayTinybars", "minGasTinybars", "minSettlementReserve"] as const) {
    units(policy[name], name);
  }
  for (const name of ["maxSlippageBps", "horizonYieldBps"] as const) integer(policy[name], 0, 10_000, name);
  integer(policy.optionalPenaltyBps, 0, 100_000, "optional shortfall penalty");
  integer(policy.quoteMaxAgeMs, 1, HORIZON_MS, "quote maximum age");
  date(quote.observedAt, "quote");
  if (units(quote.reserveTinybars, "pool HBAR") === 0n || units(quote.reserveSettlement, "pool settlement") === 0n) {
    throw new Error("Simulation pool reserves must be positive");
  }
  units(quote.gasTinybars, "transaction gas");
  integer(quote.feeBps, 0, 9999, "pool fee");
  integer(quote.slippageBps, 0, 9999, "quote slippage");
  if (!Array.isArray(input.obligations) || input.obligations.length > 64) throw new Error("Maximum 64 obligations");
  const obligations = new Set<string>();
  for (const item of input.obligations) {
    fields(item, ["id", "label", "dueAt", "amount", "reserved", "status", "priority"]);
    uniqueId(item.id, obligations);
    label(item.label, "obligation label");
    date(item.dueAt, "obligation");
    const amount = units(item.amount, "obligation");
    const reserved = units(item.reserved, "earmarked reserve");
    if (!amount || reserved > amount) throw new Error("Invalid obligation or earmarked reserve");
    if (item.priority !== undefined) integer(item.priority, 0, 1000, "obligation priority");
    if (item.status !== undefined && !["OPEN","RESERVED","SETTLED","CANCELLED"].includes(item.status)) throw new Error("Invalid obligation status");
    if (reserved && (item.status === "SETTLED" || item.status === "CANCELLED")) throw new Error("Closed obligation still has a reserve");
  }
  if (!Array.isArray(input.scenarios) || !input.scenarios.length || input.scenarios.length > 100) throw new Error("Supply 1–100 scenarios");
  const scenarios = new Set<string>();
  for (const scenario of input.scenarios) {
    fields(scenario, ["id", "label", "mandatory", "extraPayment", "extraDueAt", "hbarPriceBps"]);
    uniqueId(scenario.id, scenarios);
    label(scenario.label, "scenario label");
    if (typeof scenario.mandatory !== "boolean") throw new Error("Invalid mandatory flag");
    if (scenario.hbarPriceBps !== undefined) integer(scenario.hbarPriceBps, 0, 50_000, "future HBAR mark");
    const extra = units(scenario.extraPayment, "scenario payment");
    const due = date(scenario.extraDueAt, "scenario payment");
    if (extra && (due < now || due > now + HORIZON_MS)) throw new Error("Scenario payment outside planning horizon");
  }
  if (!input.scenarios.some(s => s.mandatory)) throw new Error("A mandatory scenario is required");
}

export function makeDemoInput(): PlannerInput {
  const observedAt = "2026-12-05T08:00:00.000Z";
  const extraDueAt = "2026-12-07T08:00:00.000Z";
  return {
    mode: "SIMULATION", observedAt,
    provenance: { source: "RUNWAY synthetic treasury and constant-product pool", classification: "SYNTHETIC", seed: 41205 },
    hbarTinybars: "2400000000000", settlementFree: "3200000000",
    obligations: [
      { id: "contractors", label: "Contributor payroll", amount: "3500000000", reserved: "250000000", dueAt: "2026-12-06T08:00:00.000Z" },
      { id: "infrastructure", label: "Infrastructure", amount: "600000000", reserved: "0", dueAt: extraDueAt },
    ],
    quote: {
      observedAt, reserveTinybars: "200000000000000", reserveSettlement: "400000000000",
      feeBps: 30, slippageBps: 50, gasTinybars: "50000000",
    },
    policy: {
      version: "demo-v1", paused: false, maxTradeTinybars: "1200000000000", dailyLimitTinybars: "1500000000000",
      spentTodayTinybars: "0", minGasTinybars: "1000000000", minSettlementReserve: "100000000",
      maxSlippageBps: 100, quoteMaxAgeMs: 30000, horizonYieldBps: 2, optionalPenaltyBps: 0,
    },
    scenarios: [
      { id: "base", label: "Scheduled payments", mandatory: true, extraPayment: "0", extraDueAt, hbarPriceBps: 10000 },
      { id: "stress", label: "HBAR drawdown and emergency invoice", mandatory: true, extraPayment: "250000000", extraDueAt, hbarPriceBps: 6000 },
    ],
  };
}
