import test from "node:test";
import assert from "node:assert/strict";
import { makeDemoInput, planTreasury } from "../packages/optimizer/index.ts";
import { createBundle, hashJSON, verifyBundle } from "../packages/evidence/index.ts";
import { quoteSwap, inputForOutput } from "../packages/simulator/index.ts";

test("the same portfolio can require a swap, no action, or escalation", () => {
  const input = makeDemoInput();
  const result = planTreasury(input);
  assert.equal(result.decision, "SWAP");
  assert.equal(result.selected?.minOutput, "1000000000");
  assert.equal(result.baseline.worstShortfall, "1000000000");
  const due = result.selected!.scenarios.find(s => s.id === "stress")!.deadlines;
  assert.ok(due.every(x => BigInt(x.shortfall) === 0n));
  assert.equal(due.at(-1)?.coverageBps, null);
  input.policy.maxTradeTinybars = "10000";
  assert.equal(planTreasury(input).decision, "ESCALATE");
  input.settlementFree = "6000000000";
  assert.equal(planTreasury(input).decision, "NOOP");
});

test("future reserved cash is only available for its own obligation; arrears carry forward once", () => {
  const input = makeDemoInput();
  input.policy.minSettlementReserve = "0";
  input.settlementFree = "20";
  input.obligations = [
    {id: "a", label: "late", amount: "100", reserved: "10", dueAt:"2026-12-04T00:00:00Z"},
    {id: "b", label: "later", amount: "200", reserved: "190", dueAt:"2026-12-07T00:00:00Z"},
  ];
  const scenario = planTreasury(input).baseline.scenarios[0];
  assert.deepEqual(scenario.deadlines.map(d => [d.due,d.available,d.paid,d.shortfall]), [
    ["100","30","30","70"],["270","190","190","80"],["80","0","0","80"],
  ]);
  assert.equal(scenario.missedObligations, 2);
  assert.equal(scenario.normalizedShortfallBps, "2667");
});

test("zero or canceled obligations and obligations after 72 hours create no current funding gap", () => {
  const input = makeDemoInput();
  input.obligations[0] = {...input.obligations[0], reserved: "0", status: "CANCELLED"};
  input.obligations[1].dueAt = "2026-12-09T00:00:00Z";
  input.scenarios = [input.scenarios[0]];
  const result = planTreasury(input);
  assert.equal(result.decision, "NOOP");
  assert.ok(result.baseline.scenarios[0].deadlines.every(d => d.coverageBps === null));
  assert.equal(result.baseline.scenarios[0].normalizedShortfallBps, null);
});

test("gas, rolling budget, stale quotes, slippage, pause and reserve floor constrain decisions", () => {
  const base = makeDemoInput();
  for (const [patch, reason] of [
    [{paused:true}, "PAUSED"],
    [{minGasTinybars:base.hbarTinybars}, "GAS_RESERVE"],
    [{spentTodayTinybars:base.policy.dailyLimitTinybars}, "DAILY_CAP"],
    [{maxSlippageBps:0}, "SLIPPAGE_LIMIT"],
  ] as const) {
    const input = makeDemoInput();
    Object.assign(input.policy,patch);
    const result = planTreasury(input);
    assert.equal(result.decision,"ESCALATE");
    assert.ok(result.alternatives.some(a => a.policyReasons.includes(reason)));
  }
  base.quote.observedAt = "2026-12-05T07:50:00Z";
  assert.ok(planTreasury(base).alternatives.some(a => a.reasons.includes("QUOTE_EXPIRED")));
  base.settlementFree = "0";
  base.obligations = [];
  base.scenarios = [base.scenarios[0]];
  base.quote.observedAt = base.observedAt;
  assert.equal(planTreasury(base).selected?.minOutput, base.policy.minSettlementReserve);
});

test("the conservative AMM inverse rounds up to the first sufficient tinybar", () => {
  const input = makeDemoInput();
  for (const fee of [0,1,30,9999]) {
    input.quote.feeBps=fee;
    for (const slip of [0,1,200,9999]) {
      input.quote.slippageBps=slip;
      for (const target of [1n,29n,2788n,999_999_999n]) {
        const principal=inputForOutput(input,target);
        if (principal === null) continue;
        assert.ok(principal > 0n);
        assert.ok(quoteSwap(input,principal) >= target);
        assert.ok(quoteSwap(input,principal-1n) < target);
      }
    }
  }
  assert.equal(inputForOutput(input, BigInt(input.quote.reserveSettlement)), null);
});

test("a future HBAR drawdown affects asset mark, while prefunded settlement keeps face units", () => {
  const input = makeDemoInput();
  input.scenarios[1].extraPayment="0";
  const [base, shock] = planTreasury(input).baseline.scenarios;
  assert.equal(shock.worstShortfall,base.worstShortfall);
  assert.equal(BigInt(shock.terminalHbarMark)*5n,BigInt(base.terminalHbarMark)*3n);
});

test("policy price for optional gaps and mandatory status can change the selected size", () => {
  const input = makeDemoInput();
  input.scenarios[1].mandatory=false;
  const cheap = planTreasury(input);
  assert.equal(cheap.selected?.minOutput,"750000000");
  input.policy.optionalPenaltyBps=10000;
  const robust=planTreasury(input);
  assert.equal(robust.selected?.minOutput,"1000000000");
  assert.ok(BigInt(robust.selected!.inputTinybars)>BigInt(cheap.selected!.inputTinybars));
});

test("role proposals deduplicate deterministically and their rejected cases retain reasons", () => {
  const input=makeDemoInput();
  const a=planTreasury(input, ["999999999999999","1","1"]);
  assert.deepEqual(a,planTreasury(input,["1","999999999999999"]));
  const rejected=a.alternatives.find(c=>c.inputTinybars==="999999999999999");
  assert.ok(rejected?.reasons.includes("TRADE_CAP"));
  assert.deepEqual(rejected?.scenarios,a.baseline.scenarios);
});

test("typed inputs reject invalid numbers, timestamps, unexpected fields, duplicate IDs and unsupported modes", () => {
  const patches = [
    (i: ReturnType<typeof makeDemoInput>) => {i.hbarTinybars = "-1"},
    (i: ReturnType<typeof makeDemoInput>) => {i.obligations[0].reserved="99999999999999"},
    (i: ReturnType<typeof makeDemoInput>) => {i.observedAt="2026-02-31T08:00:00Z"},
    (i: ReturnType<typeof makeDemoInput>) => {i.scenarios[1].id=i.scenarios[0].id},
    (i: ReturnType<typeof makeDemoInput>) => {Object.assign(i,{mode:"LIVE_TESTNET"})},
    (i: ReturnType<typeof makeDemoInput>) => {Object.assign(i.quote,{unknown:"opaque"})},
  ];
  for (const patch of patches) {
    const input=makeDemoInput();
    patch(input);
    assert.throws(() => planTreasury(input));
  }
  assert.throws(()=>planTreasury(makeDemoInput(), Array<string>(33).fill("1")));
});

test("evidence replay checks independently supplied digest and recomputes candidate results", () => {
  const input=makeDemoInput();
  const bundle=createBundle(input,["9234","2345"]);
  const parsed=JSON.parse(JSON.stringify(bundle));
  assert.equal(verifyBundle(parsed,bundle.digest),true);
  input.policy.version="v2";
  assert.equal(bundle.input.policy.version,"demo-v1");
  parsed.result.decision="ESCALATE";
  assert.throws(()=>verifyBundle(parsed),/digest mismatch/);
  const {digest: _digest, ...body} = parsed;
  parsed.digest=hashJSON(body);
  assert.throws(()=>verifyBundle(parsed,bundle.digest),/digest mismatch/);
  assert.throws(()=>verifyBundle(parsed),/replay mismatch/);
});

test("binding mandatory gaps survive truncation and the 64 candidate limit", () => {
  const input = makeDemoInput();
  const base = input.scenarios[0];
  input.scenarios = Array.from({length:100},(_,i) => ({
    ...base,id:`scenario-${i}`, mandatory:i === 99, extraPayment:String(1_000_000*i),
  }));
  const plans = planTreasury(input, Array.from({length:32}, (_,i)=>String(1000+i)));
  assert.equal(plans.candidateCount,64);
  assert.ok(plans.truncatedCandidates>0);
  assert.equal(plans.selected?.minOutput, "849000000");
  assert.deepEqual(plans,planTreasury(structuredClone(input),Array.from({length:32}, (_,i)=>String(1031-i))));
});
