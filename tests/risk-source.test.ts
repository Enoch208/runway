import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { makeDemoInput } from "../packages/domain/index.ts";
import { applyRiskSource } from "../packages/agents/risk-source.ts";
import { evaluateSimulation } from "../packages/agents/evaluate.ts";
import { createBundle, verifyBundle } from "../packages/evidence/index.ts";
import { GET as servePack } from "../apps/web/app/api/risk/invoice-stress/route.ts";

const { id } = createRequire(
  new URL("../packages/agents/package.json", import.meta.url),
)("ethers");
const endpoint = "https://risk.example/v1/invoice";
const approval = {
  approved: true,
  chainId: 11155111,
  blockNumber: "321",
  blockHash: "0x" + "a1".repeat(32),
  registry: "0x" + "12".repeat(20),
  account: "0x" + "34".repeat(20),
  sourceId: id(endpoint),
};
const pack = {
  schema: "runway.invoice-stress.v1",
  classification: "SYNTHETIC",
  invoiceStressBps: 4000,
  observedAt: "2026-12-05T08:01:00.000Z",
  expiresAt: "2026-12-05T08:06:00.000Z",
};
const now = () => Date.parse(pack.observedAt) + 1000;
const unreachable = async () => {
  throw new Error("unexpected dependency call");
};

test("a finalized approval admits only the configured source and its stress replays", async () => {
  const input = makeDemoInput();
  const calls: string[] = [];
  const source = await applyRiskSource(
    input,
    endpoint,
    async (url) => {
      calls.push("read " + url);
      return approval;
    },
    async (url) => {
      calls.push("get " + url.href);
      return pack;
    },
    now,
  );
  assert.deepEqual(calls, ["read " + endpoint, "get " + endpoint]);
  assert.equal(source.trace?.status, "APPLIED");
  assert.equal(source.input.scenarios.length, input.scenarios.length + 1);
  const last = source.input.scenarios.at(-1)!;
  assert.equal(last.extraPayment, "1400000000");
  assert.equal(last.extraDueAt, input.obligations[0].dueAt);
  const base = await evaluateSimulation(input, null);
  const evaluated = await evaluateSimulation(source.input, null);
  assert.notEqual(
    base.result.baseline.worstShortfall,
    evaluated.result.baseline.worstShortfall,
  );
  const bundle = createBundle(
    evaluated.evaluatedInput,
    [],
    evaluated.traces,
    source.trace,
  );
  assert.ok(verifyBundle(JSON.parse(JSON.stringify(bundle)), bundle.digest));
  assert.ok(source.trace?.status === "APPLIED");
  const altered = {
    ...source.trace,
    pack: { ...source.trace.pack, invoiceStressBps: 4001 },
  };
  assert.throws(
    () => verifyBundle(createBundle(evaluated.evaluatedInput, [], [], altered)),
    /does not reproduce/,
  );
  const forged = {
    ...source.trace,
    approval: { ...source.trace.approval, approved: false },
  };
  assert.throws(
    () => verifyBundle(createBundle(evaluated.evaluatedInput, [], [], forged)),
    /contradicts/,
  );
});

test("each evaluation checks current governance, and revocation prevents even the HTTP request", async () => {
  const input = makeDemoInput();
  let approved = true;
  let reads = 0;
  let fetches = 0;
  const evaluate = () =>
    applyRiskSource(
      input,
      endpoint,
      async () => {
        reads++;
        return { ...approval, approved };
      },
      async () => {
        fetches++;
        return pack;
      },
      now,
    );
  assert.equal((await evaluate()).trace?.status, "APPLIED");
  approved = false;
  const denied = await evaluate();
  assert.equal(denied.trace?.status, "DENIED");
  assert.equal(denied.input, input);
  assert.equal(reads, 2);
  assert.equal(fetches, 1);
  assert.ok(verifyBundle(createBundle(input, [], [], denied.trace)));
});

test("missing governance, the wrong chain or resource, and invalid source URLs keep the source closed", async () => {
  const input = makeDemoInput();
  let fetches = 0;
  const fetch = async () => {
    fetches++;
    return pack;
  };
  for (const read of [
    unreachable,
    async () => ({ ...approval, chainId: 1 }),
    async () => ({ ...approval, sourceId: id(endpoint + "2") }),
  ]) {
    const result = await applyRiskSource(input, endpoint, read, fetch, now);
    assert.equal(result.trace?.status, "UNAVAILABLE");
    assert.equal(result.input, input);
  }
  let lookups = 0;
  for (const url of [
    "http://risk.example",
    "https://127.0.0.1/pack",
    "https://user@risk.example/",
    "https://risk.example/?secret=1",
    "https://risk.example/#",
  ]) {
    assert.equal(
      (
        await applyRiskSource(
          input,
          url,
          async () => {
            lookups++;
            return approval;
          },
          fetch,
          now,
        )
      ).trace?.status,
      "UNAVAILABLE",
    );
  }
  assert.equal(
    (await applyRiskSource(input, "", unreachable, fetch)).trace,
    undefined,
  );
  assert.equal(lookups, 0);
  assert.equal(fetches, 0);
});

test("expired, future, unbounded, and malformed packs have no effect; the built-in sample is explicit simulation", async () => {
  const input = makeDemoInput();
  for (const value of [
    { ...pack, expiresAt: pack.observedAt },
    { ...pack, observedAt: pack.expiresAt },
    { ...pack, expiresAt: "2026-12-06T08:00:00Z" },
    { ...pack, invoiceStressBps: 5001 },
    { ...pack, classification: "MARKET" },
    { ...pack, extraPayment: "1" },
  ]) {
    const result = await applyRiskSource(
      input,
      endpoint,
      async () => approval,
      async () => value,
      now,
    );
    assert.equal(result.trace?.status, "UNAVAILABLE");
    assert.equal(result.input, input);
  }
  const sample = servePack();
  assert.equal(sample.headers.get("cache-control"), "no-store");
  const source = await applyRiskSource(
    input,
    endpoint,
    async () => approval,
    () => sample.json(),
  );
  assert.equal(source.trace?.status, "APPLIED");
});

test("an input at the specialist scenario limit and a treasury without open obligations skip safely", async () => {
  const input = makeDemoInput();
  const full = {
    ...input,
    scenarios: Array.from({ length: 12 }, (_, i) => ({
      ...input.scenarios[0],
      id: "s" + i,
    })),
  };
  for (const selected of [full, { ...input, obligations: [] }]) {
    let reads = 0;
    const source = await applyRiskSource(
      selected,
      endpoint,
      async () => {
        reads++;
        return approval;
      },
      unreachable,
    );
    assert.equal(source.trace?.status, "SKIPPED");
    assert.equal(source.input, selected);
    assert.equal(reads, 0);
  }
});

test("the public evaluation route uses only the server-configured risk resource", async (t) => {
  const { POST } = await import("../apps/web/app/api/evaluate/route.ts");
  const keys = [
    "RUNWAY_RISK_SOURCE_URL",
    "RUNWAY_GOVERNANCE_ACCOUNT",
    "RUNWAY_MODEL_API_KEY",
    "RUNWAY_ADVERSARY_ENS_NAME",
  ];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const input = makeDemoInput();
  const call = async () => {
    const res = await POST(
      new Request("http://localhost/api/evaluate", {
        method: "POST",
        body: JSON.stringify({
          input,
          riskSourceUrl: "https://unselected.example/pack",
        }),
      }),
    );
    assert.equal(res.status, 200);
    return res.json();
  };
  assert.equal((await call()).bundle.riskSource, undefined);
  process.env.RUNWAY_RISK_SOURCE_URL = endpoint;
  const result = await call();
  assert.equal(result.bundle.riskSource.status, "UNAVAILABLE");
  assert.equal(result.bundle.riskSource.endpoint, endpoint);
  assert.deepEqual(result.evaluatedInput, input);
  assert.ok(verifyBundle(result.bundle));
});
