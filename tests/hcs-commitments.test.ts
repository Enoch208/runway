import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { makeDemoInput } from "../packages/domain/index.ts";
import { canonicalJSON, createBundle, hashJSON, type LocalBundle } from "../packages/evidence/index.ts";
import {
  canonicalDecisionArtifact, MAX_HCS_MESSAGE_BYTES, previewDecisionCommitment, verifyDecisionArtifactBytes,
} from "../packages/evidence/hcs.ts";
import { deduplicateDecisionMessages, verifyDecisionTopicMessage } from "../packages/hedera/src/hcs.ts";

// Invented positions used only by the in-process fetch fixture.
const topic = "0.0.27";
const sequence = 7;
const bundle = createBundle(makeDemoInput(), ["125000"]);
const preview = previewDecisionCommitment(bundle);
const encoded = (s: string) => Buffer.from(s, "utf8").toString("base64");
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const record = {
  topic_id: topic, sequence_number: sequence, consensus_timestamp: "1700000000.000000012",
  chunk_info: null, message: encoded(preview.proposedMessage),
};

test("canonical decision bytes bind a full replayable bundle and keep its contents off the topic", () => {
  const input = makeDemoInput();
  input.obligations[0].label = "Synthetic Åjọ payroll";
  const unicode = createBundle(input);
  const proposal = previewDecisionCommitment(unicode);
  const text = canonicalDecisionArtifact(unicode);
  const bytes = Buffer.from(text);
  assert.ok(bytes.length > text.length);
  assert.equal(bytes.length, proposal.artifactByteLength);
  assert.equal(proposal.artifactSha256, sha256(bytes));
  assert.notEqual(proposal.artifactSha256, unicode.digest);
  assert.equal(proposal.reference, "ni:///sha-256;" + Buffer.from(proposal.artifactSha256, "hex").toString("base64url"));
  const reordered = Object.fromEntries(Object.entries(unicode).reverse()) as LocalBundle;
  assert.deepEqual(previewDecisionCommitment(reordered), proposal);
  assert.deepEqual(verifyDecisionArtifactBytes(bytes, proposal.artifactSha256), unicode);
  assert.equal(proposal.decisionId, "decision:" + proposal.artifactSha256);
  assert.equal(proposal.status, "LOCAL_ONLY");
  assert.equal(proposal.executionStatus, "UNSUPPORTED_SIMULATION");
  const message = JSON.parse(proposal.proposedMessage);
  assert.equal(message.artifactByteLength, bytes.length);
  assert.equal(message.artifactSha256, proposal.artifactSha256);
  assert.equal(message.reference, proposal.reference);
  assert.equal(message.mode, "SIMULATION");
  assert.equal(message.selectedPlanHash, hashJSON(unicode.result.selected));
  assert.equal(message.policyHash, hashJSON(input.policy));
  assert.equal(proposal.proposedMessage, canonicalJSON(message));
  assert.ok(Buffer.byteLength(proposal.proposedMessage) <= MAX_HCS_MESSAGE_BYTES);
  assert.doesNotMatch(proposal.proposedMessage, /payroll|obligations|roleTraces|transactionId|sequenceNumber/);
});

test("changed candidates, policy and scenarios cannot reuse an earlier artifact or decision ID", () => {
  const changes: ((b: LocalBundle) => void)[] = [
    b => { b.input.scenarios[1].extraPayment = "5"; },
    b => { b.candidateInputsTinybars[0] = "125001"; },
    b => { b.input.policy.maxTradeTinybars = "12"; },
  ];
  for (const change of changes) {
    const altered = structuredClone(bundle);
    change(altered);
    assert.throws(() => previewDecisionCommitment(altered), /digest mismatch/);
    const rebuilt = createBundle(altered.input, altered.candidateInputsTinybars);
    assert.notEqual(previewDecisionCommitment(rebuilt).decisionId, preview.decisionId);
    const bytes = Buffer.from(canonicalDecisionArtifact(rebuilt));
    assert.throws(() => verifyDecisionArtifactBytes(bytes, preview.artifactSha256), /SHA-256 mismatch/);
  }
  const altered = structuredClone(bundle);
  altered.result.reason = "forged selection";
  const { digest, ...payload } = altered;
  assert.notEqual(digest, hashJSON(payload));
  altered.digest = hashJSON(payload);
  assert.throws(() => previewDecisionCommitment(altered), /replay mismatch/);
});

test("rehashing pretty-printed JSON, duplicate keys or a BOM does not make a canonical artifact", () => {
  const text = canonicalDecisionArtifact(bundle);
  for (const changed of [text + "\n", "\uFEFF" + text, '{"mode":"LIVE_TESTNET",' + text.slice(1)]) {
    const bytes = Buffer.from(changed);
    assert.throws(() => verifyDecisionArtifactBytes(bytes, sha256(bytes)), /not canonical/);
  }
});

test("all planner outcomes are supported and a synthetic decision cannot acquire a live execution claim", () => {
  const hold = makeDemoInput();
  hold.settlementFree = "99999999999";
  const escalate = makeDemoInput();
  escalate.policy.paused = true;
  const decisions = [bundle, createBundle(hold), createBundle(escalate)];
  assert.deepEqual(decisions.map(b => b.result.decision), ["SWAP", "NOOP", "ESCALATE"]);
  for (const decision of decisions) {
    const local = previewDecisionCommitment(decision);
    assert.equal(local.executionStatus, "UNSUPPORTED_SIMULATION");
    assert.equal(JSON.parse(local.proposedMessage).selectedPlanHash, hashJSON(decision.result.selected));
  }
  const { digest: _digest, ...payload } = bundle;
  const injected = { ...payload, execution: { status: "RECONCILED", transactionId: "fixture-only" } };
  assert.throws(() => previewDecisionCommitment({ ...injected, digest: hashJSON(injected) }), /replay mismatch/);
});

test("exact mirror bytes at the requested position verify the simulated decision", async t => {
  let chunk: { number: number; total: number } | null = null;
  const fetch = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://testnet.mirrornode.hedera.com/api/v1/topics/" + topic + "/messages/" + sequence);
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.body, undefined);
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json({ ...record, chunk_info: chunk });
  });
  const result = await verifyDecisionTopicMessage(bundle, topic, sequence);
  assert.equal(result.status, "MIRROR_VERIFIED_DECISION");
  assert.equal(result.consensusTimestamp, record.consensus_timestamp);
  assert.equal(result.decisionId, preview.decisionId);
  assert.equal(result.transactionVerified, false);
  assert.equal(result.executionStatus, "UNSUPPORTED_SIMULATION");
  chunk = { number: 1, total: 1 };
  assert.deepEqual(await verifyDecisionTopicMessage(bundle, topic, sequence), result);
  assert.equal(fetch.mock.callCount(), 2);
});

test("untrusted paths, lossy coordinates and failed replay never reach fetch", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected fetch"); });
  for (const value of ["", "0.0.0", "0.0.01", "https://localhost", topic + "?limit=1", topic + "/../x",
    "0.0.9223372036854775808", topic + "\n"]) {
    await assert.rejects(verifyDecisionTopicMessage(bundle, value, sequence), /numeric Hedera/);
  }
  for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(verifyDecisionTopicMessage(bundle, topic, value), /positive safe/);
  }
  await assert.rejects(verifyDecisionTopicMessage({ ...bundle, digest: "wrong" }, topic, sequence), /digest mismatch/);
  assert.equal(fetch.mock.callCount(), 0);
});

test("wrong mirror coordinates, bytes, timestamps, chunks and execution claims fail closed", async t => {
  let patch: object = {};
  t.mock.method(globalThis, "fetch", () => Response.json({ ...record, ...patch }));
  const proposed = JSON.parse(preview.proposedMessage);
  for (const changed of [
    { topic_id: "0.0.28" }, { sequence_number: sequence + 1 }, { sequence_number: String(sequence) },
    { consensus_timestamp: null }, { consensus_timestamp: "1.9999999999" },
    { chunk_info: { number: 1, total: 2 } }, { chunk_info: { number: 2, total: 2 } },
    { message: preview.proposedMessage }, { message: record.message + "!" },
    { message: encoded(preview.proposedMessage + "\n") },
    { message: encoded(canonicalJSON({ ...proposed, reference: "https://example.invalid/artifact" })) },
    { message: encoded(canonicalJSON({ ...proposed, artifactByteLength: proposed.artifactByteLength - 1 })) },
    { message: encoded(canonicalJSON({ ...proposed, type: "EXECUTION_COMMITTED", status: "RECONCILED" })) },
  ]) {
    patch = changed;
    await assert.rejects(verifyDecisionTopicMessage(bundle, topic, sequence));
  }
});

test("HTTP failure, malformed JSON and oversized streamed responses yield no evidence", async t => {
  let response = new Response(null, { status: 404 });
  t.mock.method(globalThis, "fetch", () => response);
  for (const status of [404, 429, 503, 302]) {
    response = new Response(null, { status });
    await assert.rejects(verifyDecisionTopicMessage(bundle, topic, sequence), /unavailable/);
  }
  response = new Response("{");
  await assert.rejects(verifyDecisionTopicMessage(bundle, topic, sequence), SyntaxError);
  response = new Response(" ".repeat(16_385));
  await assert.rejects(verifyDecisionTopicMessage(bundle, topic, sequence), /Oversized/);
});

test("topic replay keeps the lowest supplied sequence per decision and rejects conflicting positions", async t => {
  let row = { ...record };
  t.mock.method(globalThis, "fetch", () => Response.json(row));
  const first = await verifyDecisionTopicMessage(bundle, topic, sequence);
  row = { ...record, sequence_number: sequence + 3, consensus_timestamp: "1700000000.000000022" };
  const duplicate = await verifyDecisionTopicMessage(bundle, topic, sequence + 3);
  const other = createBundle(makeDemoInput(), ["9"]);
  row = { ...record, sequence_number: sequence + 1, consensus_timestamp: "1700000000.000000014",
    message: encoded(previewDecisionCommitment(other).proposedMessage) };
  const next = await verifyDecisionTopicMessage(other, topic, sequence + 1);
  assert.deepEqual(deduplicateDecisionMessages([duplicate, next, first, first]), [first, next]);
  assert.deepEqual(deduplicateDecisionMessages([]), []);
  assert.throws(() => deduplicateDecisionMessages([first, { ...next, sequenceNumber: sequence }]), /Conflicting/);
  assert.throws(() => deduplicateDecisionMessages([first, { ...duplicate, topicId: "0.0.28" }]), /one topic/);
});
