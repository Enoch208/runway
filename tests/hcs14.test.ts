import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { type TestContext } from "node:test";
import { brotliCompressSync, zstdCompressSync } from "node:zlib";
import { readAdversaryIdentity, verifyAdversaryIdentityReport } from "../packages/identity/report.ts";
import { previewHcs14Identity } from "../packages/identity/hcs14.ts";
import { probeHcs14Binding } from "../packages/identity/hcs14-probe.ts";

const root = "https://testnet.mirrornode.hedera.com/api/v1";
const pins = { accountId: "0.0.301", topicId: "0.0.302" };
const time = "1796475263.885070422";
const older = "1796475200.000000000";
const accountUrl = root + "/accounts/0.0.301?transactions=false&timestamp=" + time;
const topicUrl = root + "/topics/0.0.302";
const messagesUrl = topicUrl + "/messages?order=asc&limit=17&timestamp=lte:" + time;
const urls = [root + "/blocks?order=desc&limit=1", accountUrl, topicUrl, messagesUrl];
const blockHash = "0x" + "ba".repeat(48);
// The public Ed25519 example from the did:key method. No signing material is used.
const key = { _type: "ED25519", key: "2e6fcce36701dc791488e0d0b1745cc1e33a4c1c9fcc41c63bd343dbbe0970e6" };
const fingerprint = "z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK";
const { uaid } = previewHcs14Identity();
const subjectUaid = "uaid:did:" + fingerprint + uaid.slice(uaid.indexOf(";"));
const profile = {
  type: 1, version: "1.0", display_name: "RUNWAY Adversary", alias: uaid, uaid: subjectUaid,
  aiAgent: { type: 0, capabilities: [7], model: "controlled-test" },
};
const encode = (text: string) => Buffer.from(text, "utf8").toString("base64");
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function fixture(source = JSON.stringify(profile), codec: "brotli" | "zstd" = "brotli", suffix = Buffer.alloc(0)) {
  const file = Buffer.from(source);
  const compressed = codec === "brotli" ? brotliCompressSync(file) : zstdCompressSync(file);
  const content = "data:application/json;base64," + Buffer.concat([compressed, suffix]).toString("base64");
  const part = Math.ceil(content.length / 2);
  const pieces = [content.slice(0, part), content.slice(part)];
  // File order differs from consensus order. The third submission repeats a chunk.
  const messages = [1, 0, 1].map((o, i) => ({
    topic_id: pins.topicId, sequence_number: i + 1, consensus_timestamp: "1796475230.00000000" + i,
    chunk_info: { number: 1, total: 1 }, payer_account_id: "0.0.777",
    message: encode(JSON.stringify({ o, c: pieces[o] })),
  }));
  return {
    head: { blocks: [{ number: 100, hash: blockHash, timestamp: { to: time } }] },
    account: { account: pins.accountId, key, memo: "hcs-11:hcs://1/" + pins.topicId, deleted: false },
    topic: { topic_id: pins.topicId, admin_key: null as unknown, submit_key: key as unknown, deleted: false,
      created_timestamp: older, timestamp: { from: older, to: null },
      memo: hash(file) + ":" + codec + ":base64" },
    page: { messages, links: { next: null as string | null } },
  };
}

function mockMirror(t: TestContext, data: ReturnType<typeof fixture>) {
  const responses = new Map<string, unknown>([
    [urls[0], data.head], [root + "/blocks/100", data.head.blocks[0]], [accountUrl, data.account], [topicUrl, data.topic], [messagesUrl, data.page],
  ]);
  return t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.ok(responses.has(url), "unexpected GET " + url);
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json(responses.get(url));
  });
}

test("the offline fixture commits to the six canonical fields and the local REST service", (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected network read"); });
  const preview = previewHcs14Identity();
  assert.equal(preview.status, "LOCAL_ONLY");
  assert.equal(preview.registryStatus, "NOT_CHECKED");
  assert.equal(preview.canonicalJson, '{"name":"RUNWAY Adversary","nativeId":"http://localhost:3000/api/agents/adversary/challenge","protocol":"rest","registry":"runway","skills":[7],"version":"1.0.0"}');
  const [first, ...routing] = preview.uaid.split(";");
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const digest = [...first.slice("uaid:aid:".length)].reduce((n, c) => n * 58n + BigInt(alphabet.indexOf(c)), 0n);
  assert.equal(digest.toString(16).padStart(96, "0"), createHash("sha384").update(preview.canonicalJson).digest("hex"));
  assert.deepEqual(routing, ["uid=adversary", "registry=runway", "proto=rest",
    "nativeId=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fagents%2Fadversary%2Fchallenge"]);
  assert.deepEqual(previewHcs14Identity(), preview);
  assert.equal(fetch.mock.callCount(), 0);
});

for (const codec of ["brotli", "zstd"] as const) {
  test("pinned account, DID subject and ordered " + codec + " file at a mirror block", async (t) => {
    const data = fixture(JSON.stringify(profile, null, 2), codec);
    const fetch = mockMirror(t, data);
    const result = await probeHcs14Binding(pins);
    assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), urls);
    assert.equal(result.status, "VERIFIED_PROFILE_BINDING");
    assert.equal(result.registryStatus, "NOT_CHECKED");
    assert.equal(result.uaid, uaid);
    assert.equal(result.network, "hedera:testnet");
    assert.equal(result.evidence.subjectDid, "did:key:" + fingerprint);
    assert.equal(result.evidence.subjectUaid, subjectUaid);
    assert.equal(result.evidence.accountUrl, accountUrl);
    assert.equal(result.evidence.topicUrl, topicUrl);
    assert.equal(result.evidence.messagesUrl, messagesUrl);
    assert.equal(result.evidence.blockUrl, root + "/blocks/100");
    assert.equal(result.evidence.blockHash, blockHash);
    assert.equal(result.evidence.profileSha256, hash(Buffer.from(JSON.stringify(profile, null, 2))));
    assert.deepEqual(result.evidence.messages.map(m => m.chunkIndex), [1, 0, 1]);
    assert.equal(result.evidence.messages[1].mirrorUrl, topicUrl + "/messages/2");
    assert.equal(result.evidence.messages[1].chunkSha256, hash(Buffer.from(data.page.messages[1].message, "base64")));
  });
  test("rejects trailing " + codec + " bytes even when the first frame matches the digest", async (t) => {
    mockMirror(t, fixture(JSON.stringify(profile), codec, Buffer.from("extra")));
    await assert.rejects(probeHcs14Binding(pins), /compressed file consumption/);
  });
}

test("invalid entity pins fail before the first read", async (t) => {
  const fetch = mockMirror(t, fixture());
  for (const bad of ["", "0.0.0", "0.0.01", "0.1.123", "../x", "https://example.com", "0.0.3?foo=1"]) {
    await assert.rejects(probeHcs14Binding({ ...pins, accountId: bad }), /pin/);
    await assert.rejects(probeHcs14Binding({ ...pins, topicId: bad }), /pin/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

const invalidEvidence: [string, (data: ReturnType<typeof fixture>) => void][] = [
  ["missing block", d => { d.head.blocks = []; }],
  ["malformed block", d => { d.head.blocks[0].hash = "0x"; }],
  ["wrong account", d => { d.account.account = "0.0.91"; }],
  ["deleted account", d => { d.account.deleted = true; }],
  ["wrong memo pin", d => { d.account.memo = "hcs-11:hcs://1/0.0.303"; }],
  ["registry memo", d => { d.account.memo = "hcs-11:hcs://2/" + pins.topicId; }],
  ["external reference", d => { d.account.memo = "hcs-11:https://example.com/profile"; }],
  ["wrong topic", d => { d.topic.topic_id = "0.0.91"; }],
  ["deleted topic", d => { d.topic.deleted = true; }],
  ["mutable topic", d => { d.topic.admin_key = key; }],
  ["public topic", d => { d.topic.submit_key = null; }],
  ["other submit authority", d => { d.topic.submit_key = { ...key, key: "ab".repeat(32) }; }],
  ["unsupported account key", d => { d.account.key = { ...key, _type: "ProtobufEncoded" }; }],
  ["topic state newer than messages", d => { d.topic.timestamp.from = time; }],
  ["topic state newer than block", d => { d.topic.timestamp.from = "1796475300.000000001"; }],
  ["unsupported compression", d => { d.topic.memo = d.topic.memo.replace("brotli", "gzip"); }],
  ["wrong file digest", d => { d.topic.memo = "0".repeat(64) + ":brotli:base64"; }],
  ["other topic message", d => { d.page.messages[0].topic_id = "0.0.91"; }],
  ["future message", d => { d.page.messages[2].consensus_timestamp = "1796490000.000000000"; }],
  ["sequence gap", d => { d.page.messages[1].sequence_number = 3; }],
  ["ambiguous order", d => { d.page.messages[1].consensus_timestamp = d.page.messages[0].consensus_timestamp; }],
  ["HAPI chunking", d => { d.page.messages[0].chunk_info.total = 2; }],
  ["malformed base64", d => { d.page.messages[0].message += "!"; }],
  ["missing file chunk", d => { d.page.messages.length = 1; }],
  ["missing message set", d => { d.page.messages = []; }],
  ["conflicting file chunk", d => { d.page.messages[2].message = encode('{"o":1,"c":"abc"}'); }],
  ["ambiguous chunk members", d => { d.page.messages[2].message = encode('{"o":0,"o":1,"c":"abc"}'); }],
  ["oversized HCS message", d => { d.page.messages[0].message = encode("x".repeat(1025)); }],
  ["untrusted pagination", d => { d.page.links.next = "https://example.com/next"; }],
];
for (const [name, mutate] of invalidEvidence) {
  test("rejects " + name, async (t) => {
    const data = fixture();
    mutate(data);
    const fetch = mockMirror(t, data);
    await assert.rejects(probeHcs14Binding(pins));
    // No URLs from memo fields, registry observations or next-page links are visited.
    assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), urls.slice(0, fetch.mock.callCount()));
  });
}

const invalidProfiles: [string, string][] = [
  ["different agent", JSON.stringify({ ...profile, display_name: "HCS-10 Demo Agent" })],
  ["wrong schema version", JSON.stringify({ ...profile, version: "2.0" })],
  ["personal record", JSON.stringify({ ...profile, type: 0 })],
  ["missing AI agent details", JSON.stringify({ ...profile, aiAgent: undefined })],
  ["incorrect capability", JSON.stringify({ ...profile, aiAgent: { ...profile.aiAgent, capabilities: [17] } })],
  ["missing alias", JSON.stringify({ ...profile, alias: undefined })],
  ["other local identifier", JSON.stringify({ ...profile, alias: uaid + "2" })],
  ["bare AID as subject", JSON.stringify({ ...profile, uaid })],
  ["different DID subject", JSON.stringify({ ...profile, uaid: subjectUaid.replace(fingerprint, "zAnother") })],
  ["conflicting routing", JSON.stringify({ ...profile, uaid: subjectUaid + ";uid=someone-else" })],
  ["other controlling account", JSON.stringify({ ...profile, base_account: "0.0.3" })],
  ["conflicting escaped alias", '{"al\\u0069as":"other",' + JSON.stringify(profile).slice(1)],
  ["excessive decompressed bytes", JSON.stringify({ ...profile, bio: "x".repeat(16_384) })],
];
for (const [name, source] of invalidProfiles) {
  test("rejects hash-checked profile with " + name, async (t) => {
    mockMirror(t, fixture(source));
    await assert.rejects(probeHcs14Binding(pins));
  });
}

test("read failures do not produce a binding", async (t) => {
  const failures = [
    async () => { throw new Error("offline"); },
    async () => new Response(null, { status: 302, headers: { location: "https://example.com" } }),
    async () => new Response(null, { status: 404 }),
    async () => new Response("{"),
    async () => new Response("x".repeat(100_000)),
  ];
  for (const fail of failures) {
    const fetch = t.mock.method(globalThis, "fetch", fail);
    await assert.rejects(probeHcs14Binding(pins));
    assert.equal(fetch.mock.callCount(), 1);
    fetch.mock.restore();
  }
});

test("a downloaded verified report replays at its recorded height and rejects edited evidence", async t => {
  const env = { RUNWAY_HCS14_PROFILE_ACCOUNT_ID: pins.accountId, RUNWAY_HCS14_PROFILE_TOPIC_ID: pins.topicId,
    HEDERA_NETWORK: "testnet", RUNWAY_ADVERSARY_SERVICE_URL: "" };
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const data = fixture();
  const mock = mockMirror(t, data);
  const report = await readAdversaryIdentity();
  assert.equal(report.binding.status, "VERIFIED_PROFILE_BINDING");
  const saved = JSON.parse(JSON.stringify(report));
  const replay = await verifyAdversaryIdentityReport(saved);
  assert.deepEqual(replay.binding, report.binding);
  assert.equal(mock.mock.calls[4].arguments[0], root + "/blocks/100");
  saved.binding.evidence.subjectDid = "did:key:wrong";
  await assert.rejects(verifyAdversaryIdentityReport(saved), /did not reproduce/);
  data.head.blocks[0].number = 101;
  await assert.rejects(verifyAdversaryIdentityReport(report), /did not reproduce/);
});
