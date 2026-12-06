import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { evaluateSimulation } from "../packages/agents/evaluate.ts";
import { configuredProvider, type ModelReply, type Role } from "../packages/agents/provider.ts";
import { hashJSON } from "../packages/evidence/hash.ts";
import { benchmark } from "./run.ts";

export interface RecordedCall {
  role: Role;
  contextDigest: string;
  reply: ModelReply | null;
}

export interface RecordedCase {
  seed: number;
  inputDigest: string;
  calls: RecordedCall[];
}

const output = process.argv[2];
if (!output) throw new Error("Provide a new JSON file path for the local-model recording");
const model = "google/gemma-3-4b";
const provider = configuredProvider({
  RUNWAY_MODEL: model, RUNWAY_MODEL_ENDPOINT: "http://127.0.0.1:1234/v1/chat/completions",
})!;
const fixture = benchmark();
const cases: RecordedCase[] = [];
// An interrupted collection can reuse a completed prefix in its original order.
if (process.argv[3]) {
  const prior = JSON.parse(await readFile(process.argv[3], "utf8"));
  assert.equal(prior.model, model);
  assert.equal(prior.generator, fixture.generator);
  assert.equal(prior.seed, fixture.seed);
  for (const [i, record] of prior.cases.entries()) {
    assert.equal(record.seed, fixture.cases[i].seed);
    assert.equal(record.inputDigest, hashJSON(fixture.cases[i].input));
    assert.equal(record.calls.length, 2);
    cases.push(record);
  }
}
for (const { seed, input } of fixture.cases.slice(cases.length)) {
  const calls: RecordedCall[] = [];
  const result = await evaluateSimulation(input, {
    model,
    async ask(role, context) {
      const call: RecordedCall = { role, contextDigest: hashJSON(context), reply: null };
      calls.push(call);
      call.reply = await provider.ask(role, context);
      return call.reply;
    },
  });
  cases.push({ seed, inputDigest: hashJSON(input), calls });
  console.log(`${cases.length}/${fixture.cases.length} · seed ${seed} · ${result.status}`);
}
await writeFile(output, JSON.stringify({ generator: fixture.generator, seed: fixture.seed, model, cases }, null, 2) + "\n", { flag: "wx" });
