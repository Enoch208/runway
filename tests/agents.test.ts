import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateSimulation } from "../packages/agents/evaluate.ts";
import type { RoleProvider } from "../packages/agents/provider.ts";
import { makeDemoInput } from "../packages/domain/index.ts";
import { createBundle, verifyBundle } from "../packages/evidence/index.ts";
import { readSmallJson } from "../apps/api/request.ts";

test("two distinct roles can change the search and stress result, and the decision replays", async () => {
  const input = makeDemoInput();
  const originalLabels = input.obligations.map(o => o.label);
  const calls: string[] = [];
  const provider: RoleProvider = {
    model: "test-double",
    async ask(role, context) {
      calls.push(role);
      for (const label of originalLabels) assert.ok(!JSON.stringify(context).includes(label));
      if (role === "Adversary") assert.deepEqual((context as { strategistAmounts: string[] }).strategistAmounts, ["999999000000"]);
      return { model: "test-version", value: role === "Strategist"
        ? { amounts: ["999999000000"], reason: "DEADLINE_GAP" }
        : { obligationIndex: 0, extraBps: 4000, reason: "LATE_INVOICE" }
      };
    }
  };
  const analysis = await evaluateSimulation(input, provider);
  assert.deepEqual(calls, ["Strategist", "Adversary"]);
  assert.equal(analysis.status, "AI_EVALUATED");
  assert.deepEqual(analysis.contribution, { additionalCandidates: 1, additionalScenarios: 1 });
  assert.equal(input.scenarios.length, 2);
  assert.equal(analysis.traces[0].model, "test-version");
  const bundle = createBundle(analysis.evaluatedInput, analysis.candidateInputsTinybars, analysis.traces);
  assert.ok(verifyBundle(bundle));
  const edited = structuredClone(bundle);
  edited.roleTraces![0].summary = "Changed after evaluation";
  assert.throws(() => verifyBundle(edited, bundle.digest), /digest mismatch/);
  assert.equal(bundle.result.decision, analysis.result.decision);
  assert.notEqual(bundle.result.baseline.worstShortfall, createBundle(input).result.baseline.worstShortfall);
});

test("absent model and bad role outputs cannot authorize a transaction", async () => {
  const input = makeDemoInput();
  const baseline = await evaluateSimulation(input, null);
  assert.equal(baseline.status, "DEGRADED");
  assert.ok(baseline.traces.every(t => t.status === "UNAVAILABLE"));
  const invalid = await evaluateSimulation(input, { model: "test-double", async ask(role) {
    if (role === "Adversary") throw new SyntaxError("bad JSON");
    return { model: "test-double", value: { amounts: ["999999999999999999"], reason: "COST", execute: true } };
  } });
  assert.equal(invalid.status, "DEGRADED");
  assert.ok(invalid.traces.every(t => t.status === "INVALID"));
  assert.deepEqual(invalid.result, baseline.result);
  assert.equal(invalid.mode, "SIMULATION");
});

test("quantitative role contract rejects an excessive input or an out-of-range stress", async () => {
  const result = await evaluateSimulation(makeDemoInput(), { model: "test-double", async ask(role) {
    return { model: "test-double", value: role === "Strategist"
      ? { amounts: ["99999999999999999"], reason: "HOLD" }
      : { obligationIndex: 0, extraBps: 999999, reason: "LATE_INVOICE" }
    };
  } });
  assert.ok(result.traces.every(t => t.status === "INVALID"));
  assert.deepEqual(result.contribution, { additionalCandidates: 0, additionalScenarios: 0 });
});

test("bounded JSON reader rejects oversized bodies without a length header", async () => {
  const request = new Request("http://localhost/", { method: "POST", body: JSON.stringify({ x: "x".repeat(100) }) });
  await assert.rejects(readSmallJson(request, 50), /too large/);
});
