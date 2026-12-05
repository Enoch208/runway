import { BPS, HORIZON_MS, ceilDiv, max, min } from "../domain/index.ts";
import type { CandidateResult, Deadline, PlannerInput, Scenario, ScenarioResult } from "../domain/index.ts";

export function expectedSwapOutput(input: PlannerInput, principal: bigint) {
  const q = input.quote;
  const afterFee = principal * (BPS - BigInt(q.feeBps));
  return afterFee * BigInt(q.reserveSettlement) / (BigInt(q.reserveTinybars) * BPS + afterFee);
}

export function quoteSwap(input: PlannerInput, principal: bigint) {
  return expectedSwapOutput(input, principal) * (BPS - BigInt(input.quote.slippageBps)) / BPS;
}

/** Exact inverse of the conservative constant-product quote, rounding the input up. */
export function inputForOutput(input: PlannerInput, target: bigint): bigint | null {
  if (target <= 0n) return 0n;
  const q = input.quote;
  const expected = ceilDiv(target * BPS, BPS - BigInt(q.slippageBps));
  const available = BigInt(q.reserveSettlement) - expected;
  if (available <= 0n) return null;
  return ceilDiv(expected * BigInt(q.reserveTinybars) * BPS, available * (BPS - BigInt(q.feeBps)));
}

interface DueItem { id: string; priority: number; amount: bigint; reserved: bigint }
interface Step { dueAt: string; items: DueItem[] }
export interface Timeline { scenario: Scenario; steps: Step[] }

export function timelines(input: PlannerInput): Timeline[] {
  const now = Date.parse(input.observedAt);
  const horizon = now + HORIZON_MS;
  const active = input.obligations.filter(o => o.status !== "CANCELLED" && o.status !== "SETTLED" && Date.parse(o.dueAt) <= horizon);
  return input.scenarios.map(scenario => {
    const steps = new Map<number, DueItem[]>([[now, []], [horizon, []]]);
    const insert = (time: number, item: DueItem) => {
      const due = Math.max(now, time);
      const list = steps.get(due) ?? [];
      list.push(item);
      steps.set(due, list);
    };
    for (const o of active) {
      insert(Date.parse(o.dueAt), { id: o.id, priority: o.priority ?? 0, amount: BigInt(o.amount), reserved: BigInt(o.reserved) });
    }
    if (BigInt(scenario.extraPayment) > 0n) {
      insert(Date.parse(scenario.extraDueAt), { id: "#scenario", priority: 0, amount: BigInt(scenario.extraPayment), reserved: 0n });
    }
    return {
      scenario, steps: [...steps].sort(([a], [b]) => a-b).map(([time, items]) => ({
        dueAt: new Date(time).toISOString(),
        items: items.sort((a,b) => a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      })),
    };
  });
}

function runTimeline(timeline: Timeline, openingFree: bigint, floor: bigint, hbarMark: bigint): ScenarioResult {
  let free = max(0n, openingFree - floor);
  let arrears = 0n;
  let totalDue = 0n;
  let worst = 0n;
  let missedObligations = 0;
  const deadlines: Deadline[] = [];
  for (const { dueAt, items } of timeline.steps) {
    const newlyDue = items.reduce((sum, o) => sum + o.amount, 0n);
    const earmarked = items.reduce((sum, o) => sum + o.reserved, 0n);
    const due = arrears + newlyDue;
    const available = free + earmarked;
    const arrearsPaid = min(arrears, free);
    arrears -= arrearsPaid;
    free -= arrearsPaid;
    for (const item of items) {
      const unsecured = item.amount - item.reserved;
      const fromFree = min(free, unsecured);
      free -= fromFree;
      arrears += unsecured - fromFree;
      if (unsecured > fromFree) missedObligations++;
    }
    totalDue += newlyDue;
    worst = max(worst, arrears);
    deadlines.push({
      dueAt, due: due.toString(), newlyDue: newlyDue.toString(), available: available.toString(),
      paid: (due - arrears).toString(), shortfall: arrears.toString(),
      coverageBps: due ? (available * BPS / due).toString() : null,
    });
  }
  const priceFactor = BigInt(timeline.scenario.hbarPriceBps ?? 10000);
  return {
    id: timeline.scenario.id, worstShortfall: worst.toString(), missedObligations,
    normalizedShortfallBps: totalDue ? ceilDiv(worst * BPS, totalDue).toString() : null,
    terminalHbarMark: (hbarMark * priceFactor / BPS).toString(), deadlines,
  };
}

export function evaluateCandidate(input: PlannerInput, paths: Timeline[], principal: bigint): CandidateResult {
  const p = input.policy;
  const q = input.quote;
  const quoteOutput = quoteSwap(input, principal);
  const gas = principal ? BigInt(q.gasTinybars) : 0n;
  const native = BigInt(input.hbarTinybars);
  const policyReasons: string[] = [];
  const isSwap = principal > 0n;
  if (isSwap) {
    if (p.paused) policyReasons.push("PAUSED");
    if (principal > BigInt(p.maxTradeTinybars)) policyReasons.push("TRADE_CAP");
    if (principal + BigInt(p.spentTodayTinybars) > BigInt(p.dailyLimitTinybars)) policyReasons.push("DAILY_CAP");
    if (principal + gas + BigInt(p.minGasTinybars) > native) policyReasons.push("GAS_RESERVE");
    if (q.slippageBps > p.maxSlippageBps) policyReasons.push("SLIPPAGE_LIMIT");
    const age = Date.parse(input.observedAt) - Date.parse(q.observedAt);
    if (age < 0 || age > p.quoteMaxAgeMs) policyReasons.push("QUOTE_EXPIRED");
    if (!quoteOutput) policyReasons.push("INSUFFICIENT_LIQUIDITY");
  }
  // An invalid action has no modeled balance effects.
  const applied = policyReasons.length === 0;
  const received = applied ? quoteOutput : 0n;
  const hbarLeft = applied ? native - principal - gas : native;
  const spotNumerator = BigInt(q.reserveSettlement);
  const spotDenominator = BigInt(q.reserveTinybars);
  const hbarMark = hbarLeft * spotNumerator / spotDenominator;
  const scenarios = paths.map(t => runTimeline(t, BigInt(input.settlementFree) + received, BigInt(p.minSettlementReserve), hbarMark));
  let worst = 0n;
  let optionalWorst = 0n;
  for (const [i, result] of scenarios.entries()) {
    const shortfall = BigInt(result.worstShortfall);
    if (paths[i].scenario.mandatory) worst = max(worst, shortfall);
    else optionalWorst = max(optionalWorst, shortfall);
  }
  const principalMark = ceilDiv(principal * spotNumerator, spotDenominator);
  const executionLoss = applied ? principalMark - quoteOutput : 0n;
  const gasCost = applied ? ceilDiv(gas * spotNumerator, spotDenominator) : 0n;
  const yieldCost = applied ? ceilDiv(principalMark * BigInt(p.horizonYieldBps), BPS) : 0n;
  const optionalPenalty = ceilDiv(optionalWorst * BigInt(p.optionalPenaltyBps), BPS);
  const reasons = [...policyReasons];
  if (worst) reasons.push("OBLIGATION_SHORTFALL");
  if (BigInt(input.settlementFree) + received < BigInt(p.minSettlementReserve)) reasons.push("MINIMUM_RESERVE");
  return {
    id: isSwap ? `swap-${principal}` : "noop", kind: isSwap ? "SWAP" : "NOOP",
    inputTinybars: principal.toString(), minOutput: quoteOutput.toString(), cost: (executionLoss + gasCost + yieldCost + optionalPenalty).toString(),
    costs: { executionLoss: executionLoss.toString(), gas: gasCost.toString(), foregoneYield: yieldCost.toString(), optionalPenalty: optionalPenalty.toString() },
    policyReasons, reasons, feasible: !reasons.length, worstShortfall: worst.toString(), scenarios,
  };
}
