import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { BPS, SETTLEMENT_UNITS, TINYBARS, makeDemoInput, max, min } from "../packages/domain/index.ts";
import type { PlannerInput } from "../packages/domain/index.ts";
import { hashJSON } from "../packages/evidence/index.ts";
import { planTreasury } from "../packages/optimizer/index.ts";
import { evaluateCandidate, inputForOutput, timelines } from "../packages/simulator/index.ts";

const strategies = ["hold", "fixed_50_percent", "reactive_at_deadline", "cash_first", "deterministic_planner"] as const;
type Strategy = typeof strategies[number];
const families = ["benign", "drawdown", "new_invoice", "correlated"] as const;
type Family = typeof families[number];
interface MarketEvent { family: Family; priceBps: number; extraPayment: string; poolDepthBps: number }
const POLICY_WINDOW_MS = 12 * 60 * 60 * 1000;

function seeded(seed: number) {
  let state = seed >>> 0;
  return (lo: number, hi: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return lo + Math.floor((state / 2**32) * (hi - lo + 1));
  };
}

function makeCase(seed: number, family: Family) {
  const pick = seeded(seed);
  const input = makeDemoInput();
  input.provenance.seed = seed;
  input.provenance.source = "RUNWAY benchmark v1 synthetic pool and liabilities";
  const dueAt = new Date(Date.parse(input.observedAt) + POLICY_WINDOW_MS).toISOString();
  input.hbarTinybars = (BigInt(pick(1500, 14000)) * TINYBARS).toString();
  input.settlementFree = (BigInt(pick(200, 2400)) * SETTLEMENT_UNITS).toString();
  input.policy.maxTradeTinybars = (BigInt(pick(1000, 6000)) * TINYBARS).toString();
  input.policy.dailyLimitTinybars = (BigInt(pick(2500, 9000)) * TINYBARS).toString();
  input.obligations = [{
    id:"scheduled", label:"Scheduled payment", amount: (BigInt(pick(550, 2600))*SETTLEMENT_UNITS).toString(),
    reserved:(BigInt(pick(0,150))*SETTLEMENT_UNITS).toString(), dueAt,
  }];
  for (const scenario of input.scenarios) scenario.extraDueAt = dueAt;
  const drops = family === "correlated" || family === "drawdown";
  const bill = family === "correlated" || family === "new_invoice";
  const event: MarketEvent = {
    family, priceBps: drops ? pick(4300, 8500) : 10_000,
    poolDepthBps: drops ? pick(1000,4500) : 10_000,
    extraPayment: (BigInt(bill ? pick(100,500) : 0) * SETTLEMENT_UNITS).toString(),
  };
  return {seed, input, event, policyHash:hashJSON(input.policy)};
}

function tradeSize(strategy: Strategy, input: PlannerInput, dueNow: boolean): bigint {
  const p = input.policy;
  const q = input.quote;
  const native = BigInt(input.hbarTinybars);
  const room = max(0n, min(
    BigInt(p.maxTradeTinybars),
    min(BigInt(p.dailyLimitTinybars) - BigInt(p.spentTodayTinybars), native - BigInt(p.minGasTinybars) - BigInt(q.gasTinybars)),
  ));
  if (strategy === "hold") return 0n;
  if (strategy === "deterministic_planner") return BigInt(planTreasury(input).selected?.inputTinybars ?? "0");
  if (strategy === "cash_first") return room;
  const cash = BigInt(input.settlementFree);
  let target: bigint;
  if (strategy === "fixed_50_percent") {
    const nativeMark = native * BigInt(q.reserveSettlement) / BigInt(q.reserveTinybars);
    const reserved = input.obligations.reduce((n,o) => n + BigInt(o.reserved), 0n);
    target = max(0n, (nativeMark + cash + reserved) / 2n - cash - reserved);
  } else {
    if (!dueNow) return 0n;
    const gap = input.obligations.reduce((n,o) => n + BigInt(o.amount) - BigInt(o.reserved), 0n);
    target = max(0n, gap + BigInt(p.minSettlementReserve) - cash);
  }
  return min(room, inputForOutput(input,target) ?? room);
}

export function simulate(strategy: Strategy, initial: PlannerInput, event: MarketEvent, openingSize?: bigint) {
  const input = structuredClone(initial);
  let trades = 0;
  let policyFailures = 0;
  let cost = 0n;
  function act(dueNow: boolean) {
    const principal = !dueNow && openingSize !== undefined ? openingSize : tradeSize(strategy,input,dueNow);
    if (!principal) return;
    const outcome = evaluateCandidate(input, timelines(input), principal);
    if (outcome.policyReasons.length) { policyFailures++; return; }
    trades++;
    cost += BigInt(outcome.costs.executionLoss) + BigInt(outcome.costs.gas) + BigInt(outcome.costs.foregoneYield);
    const gas = BigInt(input.quote.gasTinybars);
    input.hbarTinybars = (BigInt(input.hbarTinybars) - principal - gas).toString();
    input.settlementFree = (BigInt(input.settlementFree) + BigInt(outcome.minOutput)).toString();
    input.policy.spentTodayTinybars = (BigInt(input.policy.spentTodayTinybars) + principal).toString();
    input.quote.reserveTinybars = (BigInt(input.quote.reserveTinybars) + principal).toString();
    input.quote.reserveSettlement = (BigInt(input.quote.reserveSettlement) - BigInt(outcome.minOutput)).toString();
  }
  act(false);
  // Nothing from the realized path is passed to a strategy until this step.
  input.observedAt = input.obligations[0].dueAt;
  input.quote.observedAt = input.observedAt;
  input.quote.reserveTinybars = (BigInt(input.quote.reserveTinybars) * BigInt(event.poolDepthBps) / BPS).toString();
  input.quote.reserveSettlement = (BigInt(input.quote.reserveSettlement) * BigInt(event.poolDepthBps) * BigInt(event.priceBps) / (BPS*BPS)).toString();
  if (BigInt(event.extraPayment)) {
    input.obligations.push({id:"realized-invoice",label:"Realized extra invoice",amount:event.extraPayment,reserved:"0",dueAt:input.observedAt});
  }
  input.scenarios = [input.scenarios[0]];
  act(true);
  const path = evaluateCandidate(input,timelines(input),0n).scenarios[0];
  return {
    strategy, trades, policyFailures, cost:cost.toString(), missedObligations:path.missedObligations,
    shortfall:path.worstShortfall, coverageAtDeadlineBps:path.deadlines[0].coverageBps,
  };
}

export function benchmark(seed = 12062026, count = 128) {
  const pick = seeded(seed);
  const cases = Array.from({length: count}, (_,idx) => {
    const fixture = makeCase(pick(1,0xffffffff), families[idx % families.length]);
    const results = strategies.map(strategy => simulate(strategy,fixture.input,fixture.event));
    return {...fixture,results};
  });
  function summarize(family: Family | "all", strategy: Strategy) {
    const sample = cases.filter(c => family === "all" || c.event.family === family);
    const rows = sample.map(c => c.results.find(row => row.strategy === strategy)!);
    const gaps = rows.map(row => BigInt(row.shortfall)).sort((a,b)=> a < b ? -1 : a > b ? 1 : 0);
    return {
      family, strategy, cases:rows.length, missed:rows.reduce((s,r)=>s+r.missedObligations,0),
      totalShortfall:gaps.reduce((s,gap)=>s+gap,0n).toString(), worst:gaps.at(-1)?.toString() ?? "0",
      medianLowerShortfall:(gaps[Math.floor((gaps.length-1)/2)] ?? 0n).toString(),
      meanCost:(rows.reduce((s,r)=>s+BigInt(r.cost),0n)/BigInt(Math.max(1,rows.length))).toString(),
      trades:rows.reduce((s,r)=>s+r.trades,0), policyFailures:rows.reduce((s,r)=>s+r.policyFailures,0),
      unnecessaryBenignTrades:sample.reduce((n,c) => {
        const noNeed = c.event.family === "benign" && c.results[0].missedObligations === 0;
        return n + (noNeed ? c.results.find(r=>r.strategy===strategy)!.trades : 0);
      },0),
    };
  }
  return { generator:"runway-held-out-v1",seed, summary:(["all", ...families] as const).flatMap(f=>strategies.map(s=>summarize(f,s))), cases };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const start = performance.now();
  const report = benchmark();
  if (process.argv.includes("--json")) console.log(JSON.stringify(report));
  else {
    console.table(report.summary.filter(row=>row.family==="all"));
    console.log(`SIMULATION · ${report.generator} · seed ${report.seed} · ${(performance.now() - start).toFixed(0)} ms`);
  }
}
