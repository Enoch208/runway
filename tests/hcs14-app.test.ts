import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test, type TestContext } from "node:test";
import { GET } from "../apps/web/app/api/agents/adversary/identity/route.ts";
import { previewHcs14Identity } from "../packages/identity/hcs14.ts";

function config(t: TestContext, account = "", topic = "", network = "testnet") {
  const values = { RUNWAY_HCS14_PROFILE_ACCOUNT_ID: account, RUNWAY_HCS14_PROFILE_TOPIC_ID: topic,
    RUNWAY_ADVERSARY_SERVICE_URL: "", HEDERA_NETWORK: network };
  for (const [key, value] of Object.entries(values)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
}

test("the public read and CLI preview present the same local UAID without using a wallet or mirror", async t => {
  config(t);
  const outbound = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected network call"); });
  const res = await GET();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const report = await res.json();
  assert.deepEqual(report.binding, { status: "NOT_CONFIGURED" });
  assert.deepEqual(report.subject, previewHcs14Identity());
  assert.equal(report.service, "/api/agents/adversary/challenge");
  for (const command of ["preview", "check"]) {
    const cli = spawnSync(process.execPath, ["packages/identity/cli.ts", command], { encoding: "utf8" });
    assert.equal(cli.status, command === "preview" ? 0 : 1, cli.stderr);
    const saved = JSON.parse(cli.stdout);
    assert.equal(saved.subject.uaid, report.subject.uaid);
    if (command === "preview") assert.equal(saved.binding, undefined);
    else assert.equal(saved.binding.status, "NOT_CONFIGURED");
  }
  assert.equal(outbound.mock.callCount(), 0);
});

test("partial pins, mainnet and an unavailable mirror keep a local identity visible and unverified", async t => {
  config(t, "0.0.40");
  const outbound = t.mock.method(globalThis, "fetch", () => Response.json({}, { status: 503 }));
  for (const [topic, network, calls] of [["", "testnet", 0], ["0.0.41", "mainnet", 0], ["0.0.41", "testnet", 1]] as const) {
    process.env.RUNWAY_HCS14_PROFILE_TOPIC_ID = topic;
    process.env.HEDERA_NETWORK = network;
    const res = await GET();
    const report = await res.json();
    assert.equal(res.status, 503);
    assert.equal(report.binding.status, "UNAVAILABLE");
    assert.equal(report.subject.uaid, previewHcs14Identity().uaid);
    assert.equal(outbound.mock.callCount(), calls);
  }
});

test("deployment identity matches the official Go reference and rejects credential-bearing service URLs", async t => {
  config(t);
  const target = "https://runway.example/api/agents/adversary/challenge";
  process.env.RUNWAY_ADVERSARY_SERVICE_URL = target;
  // Produced independently by standards-sdk-go v0.1.20 with reference/hcs14.go.
  const expected = "uaid:aid:2Xq8Tc4KgpaJWzzBtv6CVXvgQJnVMn8QnqppbUREKpvuMvZy41yptEacgo46WGxnJB" +
    ";uid=adversary;registry=runway;proto=rest;nativeId=https%3A%2F%2Frunway.example%2Fapi%2Fagents%2Fadversary%2Fchallenge";
  assert.equal((await (await GET()).json()).subject.uaid, expected);
  for (const invalid of ["https://user:secret@runway.example/role", target + "?key=secret", target + "#secret", "https://127.0.0.1/internal"]) {
    process.env.RUNWAY_ADVERSARY_SERVICE_URL = invalid;
    const res = await GET();
    assert.equal(res.status, 503);
    assert.doesNotMatch(await res.text(), /secret/);
  }
});

test("an unbound report cannot pass identity replay, and an untrusted saved URL never triggers a request", async t => {
  config(t);
  const { verifyAdversaryIdentityReport } = await import("../packages/identity/report.ts");
  const outbound = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected network call"); });
  const report = await (await GET()).json();
  await assert.rejects(verifyAdversaryIdentityReport(report), /verified profile binding/i);
  const forged = { ...report, binding: { status: "VERIFIED_PROFILE_BINDING", accountId: "0.0.300", topicId: "0.0.301",
    evidence: { blockNumber: 100, accountUrl: "https://unselected.example/account" } } };
  await assert.rejects(verifyAdversaryIdentityReport(forged), /configured account and topic/);
  assert.equal(outbound.mock.callCount(), 0);
});
