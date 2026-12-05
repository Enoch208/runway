import test from "node:test";
import assert from "node:assert/strict";
import { benchmark } from "../benchmarks/run.ts";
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
