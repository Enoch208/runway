import { makeDemoInput, planTreasury, displayUnits, dateLabel, type CandidateResult } from "../lib/treasury.ts";
import { min, max } from "../../../packages/domain/index.ts";
import { evaluateCandidate, timelines } from "../../../packages/simulator/index.ts";

export const STRATEGIES = ["Hold", "Planned", "At cap"] as const;
export type Strategy = typeof STRATEGIES[number];

const input = makeDemoInput();
const result = planTreasury(input);
const cap = BigInt(input.policy.maxTradeTinybars);
const paths = timelines(input);
const atCap = evaluateCandidate(input, paths, cap);
const selected: Record<Strategy, CandidateResult> = {
  Hold: result.baseline, Planned: result.selected ?? result.baseline, "At cap": atCap,
};
const stress = input.scenarios.reduce((a, b) => BigInt(a.extraPayment) >= BigInt(b.extraPayment) ? a : b);
const steps = 32;
const maxExtra = 2n * BigInt(stress.extraPayment);
const sensitivity = {
  ...input,
  scenarios: Array.from({length: steps}, (_, i) => ({
    ...stress, id: `invoice-${i}`, extraPayment: (maxExtra * BigInt(i) / BigInt(steps - 1)).toString(),
  })),
};
const sweep = timelines(sensitivity);
const baseDue = input.obligations.reduce((sum, o) => sum + BigInt(o.amount), 0n);
const earmarked = input.obligations.reduce((sum, o) => sum + BigInt(o.reserved), 0n);
const startingCash = max(0n, BigInt(input.settlementFree) - BigInt(input.policy.minSettlementReserve));
const human = (amount: bigint | string) => Number(amount) / 1_000_000;
const percent = (n: bigint, d: bigint) => d ? Number(n * 10_000n / d) / 100 : 0;

function describe(strategy: Strategy) {
  const candidate = selected[strategy];
  const principal = BigInt(candidate.inputTinybars);
  const stressResult = candidate.scenarios.find(s => s.id === stress.id)!;
  const due = baseDue + BigInt(stress.extraPayment);
  const shortfall = BigInt(stressResult.worstShortfall);
  const available = due - shortfall;
  const cashUsed = min(startingCash, available - earmarked);
  const swapUsed = available - cashUsed - earmarked;
  const split = [
    { name: "Free balance", units: cashUsed },
    { name: "Swap proceeds", units: swapUsed },
    { name: "Earmarked", units: earmarked },
    { name: "Unfunded", units: shortfall },
  ].map(s => ({name:s.name, units:human(s.units), share:percent(s.units, due)}));
  // Whole-percent legend uses largest-remainder rounding.
  const rounded = split.map(s => Math.floor(s.share));
  const order = split.map((s,i) => ({i, remainder:s.share - rounded[i]})).sort((a,b)=>b.remainder-a.remainder);
  const missing = 100 - rounded.reduce((sum,item) => sum+item,0);
  for (const {i} of order.slice(0,missing)) rounded[i]++;
  const series = evaluateCandidate(sensitivity, sweep, principal).scenarios.map((r,i) => {
    const extra = BigInt(sensitivity.scenarios[i].extraPayment);
    const received = baseDue + extra - BigInt(r.worstShortfall);
    return { invoice: human(extra), funded:human(max(0n, received - baseDue)), full: !r.missedObligations };
  });
  const costs = Array.from({length: steps}, (_,i) => {
    const sized = principal * BigInt(i) / BigInt(steps-1);
    return human(evaluateCandidate(input,paths,sized).cost);
  });
  const deadlines = candidate.scenarios.flatMap(path => {
    const scenario = input.scenarios.find(s => s.id === path.id)!;
    return path.deadlines.filter(d => BigInt(d.newlyDue)).map(d => {
      const hours = (Date.parse(d.dueAt)-Date.parse(input.observedAt)) / 3_600_000;
      const labels = input.obligations.filter(o => Date.parse(o.dueAt)===Date.parse(d.dueAt)).map(o=>o.label);
      if (BigInt(scenario.extraPayment) && scenario.extraDueAt === d.dueAt) labels.push("Emergency invoice");
      return {
        id: `${path.id}-${hours}`, scenario: path.id === stress.id ? "Stress case" : "Base case",
        label:labels.join(" + "), amount:displayUnits(d.newlyDue), status:BigInt(d.shortfall) === 0n ? "Funded" : BigInt(d.paid) ? "Partial" : "Unfunded",
        hours,date:dateLabel(d.dueAt,true),
      } as const;
    });
  });
  const capacity = [
    { label: "TX", share:percent(principal,cap) },
    { label: "24H", share:percent(principal+BigInt(input.policy.spentTodayTinybars),BigInt(input.policy.dailyLimitTinybars)) },
    { label: "BAL", share:percent(principal, BigInt(input.hbarTinybars)) },
  ];
  return {
    gap:displayUnits(shortfall), due:displayUnits(due), fundedPct:percent(available,due), capacity, costs,
    maximumCost:human(atCap.cost), cost:displayUnits(candidate.cost), costPct:percent(BigInt(candidate.cost),BigInt(atCap.cost)),
    tradeCap:displayUnits(cap,8,0), input:displayUnits(principal,8,2), series, maxInvoice:human(maxExtra),
    passed:series.filter(p=>p.full).length, split:split.map((s,i)=>({...s,pct:rounded[i]})), deadlines,
  };
}

export const BOARDS = { Hold:describe("Hold"), Planned:describe("Planned"), "At cap":describe("At cap") };
export const SNAPSHOT_LABEL = dateLabel(input.observedAt,true) + " UTC";
