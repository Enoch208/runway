import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { evaluateSimulation } from "../packages/agents/evaluate.ts";
import { hashJSON } from "../packages/evidence/hash.ts";
import { planTreasury } from "../packages/optimizer/index.ts";
import type { RecordedCase } from "./record-agent-roles.ts";
import { benchmark, simulate } from "./run.ts";

interface Recording {
  generator: string;
  seed: number;
  model: string;
  cases: RecordedCase[];
}

export async function compareRecordedRoles(recording: Recording) {
  const fixture = benchmark();
  assert.equal(recording.generator, fixture.generator);
  assert.equal(recording.seed, fixture.seed);
  assert.equal(recording.cases.length, fixture.cases.length);
  const rows = await Promise.all(fixture.cases.map(async ({ seed, input, event }, i) => {
    const record = recording.cases[i];
    assert.equal(record.seed, seed);
    assert.equal(record.inputDigest, hashJSON(input));
    assert.equal(record.calls.length, 2);
    const observedContexts: { role: string; contextDigest: string }[] = [];
    const evaluated = await evaluateSimulation(input, {
      model: recording.model,
      async ask(role, context) {
        const call = record.calls[observedContexts.length];
        observedContexts.push({ role, contextDigest: hashJSON(context) });
        if (!call.reply) throw new Error("Recorded provider call was unavailable");
        return call.reply;
      },
    });
    assert.deepEqual(observedContexts, record.calls.map(({ role, contextDigest }) => ({ role, contextDigest })));
    const baseline = planTreasury(input);
    const policies = [baseline, evaluated.result].map(plan => {
      const opening = plan.selected?.inputTinybars ?? "0";
      // Both arms use the same deterministic policy at the deadline after the event is revealed.
      const { strategy, ...outcome } = simulate("deterministic_planner", input, event, BigInt(opening));
      return { decision: plan.decision, opening, ...outcome };
    });
    const [planner, withRoles] = policies;
    return { seed, family: event.family, roleStatus: evaluated.status,
      roles: evaluated.traces.map(({ role, status }) => ({ role, status })), planner, withRoles };
  }));
  const summaries = (["planner", "withRoles"] as const).map(arm => ({
    arm, missedObligations: rows.reduce((n, r) => n + r[arm].missedObligations, 0),
    trades: rows.reduce((n, r) => n + r[arm].trades, 0),
    costUnits: rows.reduce((n, r) => n + BigInt(r[arm].cost), 0n).toString(),
    shortfallUnits: rows.reduce((n, r) => n + BigInt(r[arm].shortfall), 0n).toString(),
  }));
  return { cases: rows.length, fullyValidated: rows.filter(r => r.roleStatus === "AI_EVALUATED").length,
    changedOpening: rows.filter(r => r.planner.decision !== r.withRoles.decision || r.planner.opening !== r.withRoles.opening).length,
    summaries, rows };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const recording = JSON.parse(await readFile(new URL("./agent-role-replies.json", import.meta.url), "utf8"));
  const report = await compareRecordedRoles(recording);
  if (process.argv.includes("--json")) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`${report.cases} paired cases · ${report.fullyValidated} with both roles valid · ${report.changedOpening} changed opening decisions`);
    console.table(report.summaries);
  }
}
