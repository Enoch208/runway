import { ENGINE_VERSION, max, min, units, validateInput } from "../domain/index.ts";
import type { CandidateResult, PlannerInput, PlannerResult } from "../domain/index.ts";
import { evaluateCandidate, inputForOutput, timelines } from "../simulator/index.ts";

export { makeDemoInput } from "../domain/index.ts";
export type { CandidateResult, Deadline, Obligation, PlannerInput, PlannerResult, Scenario, ScenarioResult } from "../domain/index.ts";

const compare = (a: bigint, b: bigint) => a < b ? -1 : a > b ? 1 : 0;

export function normalizeProposals(proposals: string[]): string[] {
  if (!Array.isArray(proposals) || proposals.length > 32) throw new Error("Maximum 32 proposed sizes");
  const amounts = new Set<bigint>();
  for (const raw of proposals) {
    const amount = units(raw, "strategy candidate");
    if (!amount) throw new Error("A proposed swap needs positive input");
    amounts.add(amount);
  }
  return [...amounts].sort(compare).map(String);
}

function rank(a: CandidateResult, b: CandidateResult) {
  // Even when escalation is required the operator sees policy-permitted suggestions first.
  return Number(b.feasible) - Number(a.feasible)
    || Number(!!a.policyReasons.length) - Number(!!b.policyReasons.length)
    || compare(BigInt(a.worstShortfall), BigInt(b.worstShortfall))
    || compare(BigInt(a.cost), BigInt(b.cost))
    || compare(BigInt(a.inputTinybars), BigInt(b.inputTinybars));
}

export function planTreasury(input: PlannerInput, candidateInputsTinybars: string[] = []): PlannerResult {
  validateInput(input);
  return search(input, candidateInputsTinybars);
}

/** Server-built projections of observed testnet balances with an illustrative liability and policy. */
export function planObservedRehearsal(input: PlannerInput, candidateInputsTinybars: string[] = []): PlannerResult {
  validateInput(input, "TESTNET_REHEARSAL");
  return search(input, candidateInputsTinybars);
}

function search(input: PlannerInput, candidateInputsTinybars: string[]): PlannerResult {
  const proposals = normalizeProposals(candidateInputsTinybars);
  const paths = timelines(input);
  const baseline = evaluateCandidate(input, paths, 0n);
  const q = input.quote;
  const p = input.policy;
  const cash = BigInt(input.settlementFree);
  const floor = BigInt(p.minSettlementReserve);
  const topUp = max(0n, floor - cash);
  const maxByCash = max(0n, BigInt(input.hbarTinybars) - BigInt(p.minGasTinybars) - BigInt(q.gasTinybars));
  const cap = BigInt(p.maxTradeTinybars);
  const spendingRoom = max(0n, BigInt(p.dailyLimitTinybars) - BigInt(p.spentTodayTinybars));
  const allowed = min(maxByCash, min(cap, spendingRoom));
  // Retain the mandatory-gap candidate and all validated role proposals before optional scenario sizes.
  const sizes = new Set<bigint>([0n]);
  function addTarget(output: bigint) {
    const amount = inputForOutput(input, output);
    if (amount !== null && amount < (1n << 128n)) sizes.add(amount);
  }
  const required = topUp + BigInt(baseline.worstShortfall);
  addTarget(required);
  for (const size of proposals) sizes.add(BigInt(size));
  sizes.add(allowed);
  sizes.add(allowed / 2n);
  sizes.add(cap);
  addTarget(required / 2n);
  addTarget(required + required / 10n);
  const gaps = baseline.scenarios.map(s => topUp + BigInt(s.worstShortfall)).sort(compare);
  for (const gap of gaps) addTarget(gap);
  const retained = [...sizes].slice(0, 64);
  const alternatives = retained.map(size => size === 0n ? baseline : evaluateCandidate(input, paths, size)).sort(rank);
  const selected = alternatives.find(a => a.feasible) ?? null;
  const decision = selected?.kind ?? "ESCALATE";
  const reason = decision === "NOOP"
    ? "Holding meets all mandatory deadlines at the lowest modeled cost."
    : decision === "SWAP"
      ? "This swap meets all mandatory deadlines at the lowest modeled cost among the evaluated sizes."
      : "No evaluated action meets every mandatory deadline and policy constraint.";
  return {
    engineVersion: ENGINE_VERSION, mode: "SIMULATION", decision, selected, baseline, alternatives,
    reason, candidateCount: retained.length, truncatedCandidates: sizes.size - retained.length,
  };
}
