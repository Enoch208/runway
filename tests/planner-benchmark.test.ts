import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { benchmark } from "../benchmarks/run.ts";
import { compareRecordedRoles } from "../benchmarks/agent-comparison.ts";
import { hashJSON } from "../packages/evidence/index.ts";

test("benchmark reproduces identical held-out inputs, budgets, realized paths and outcomes", () => {
  const a=benchmark(333,16);
  assert.equal(hashJSON(a),hashJSON(benchmark(333,16)));
  assert.notEqual(hashJSON(a),hashJSON(benchmark(332,16)));
  for (const c of a.cases) {
    assert.equal(c.policyHash,hashJSON(c.input.policy));
    assert.equal(c.results.length,5);
    assert.equal(c.results[0].trades,0);
    assert.ok(c.results.every(r=>r.policyFailures === 0 && r.trades <= 2));
    assert.equal(c.input.scenarios.length,2);
  }
});

test("paired role replay uses every original case and preserves the deterministic control", async () => {
  const recording = JSON.parse(await readFile(new URL("../benchmarks/agent-role-replies.json", import.meta.url), "utf8"));
  const report = await compareRecordedRoles(recording);
  const published = JSON.parse(await readFile(new URL("../benchmarks/agent-results.json", import.meta.url), "utf8"));
  assert.deepEqual(report, published);
  const control = benchmark();
  assert.equal(report.cases, control.cases.length);
  for (const [i, row] of report.rows.entries()) {
    const expected = control.cases[i].results.find(r => r.strategy === "deterministic_planner")!;
    assert.equal(row.seed, control.cases[i].seed);
    assert.equal(row.planner.missedObligations, expected.missedObligations);
    assert.equal(row.planner.cost, expected.cost);
    assert.equal(row.planner.shortfall, expected.shortfall);
    assert.equal(row.withRoles.policyFailures, 0);
  }
  recording.cases[0].calls[0].contextDigest = "changed";
  await assert.rejects(compareRecordedRoles(recording), /deep-equal/);
});
