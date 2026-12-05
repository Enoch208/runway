import { createHash } from "node:crypto";
import { brotliDecompressSync, constants, zstdDecompressSync } from "node:zlib";
import { base58 } from "@scure/base";
import { previewHcs14Identity } from "./hcs14.ts";

const mirror = "https://testnet.mirrornode.hedera.com/api/v1";
const maxMessages = 16;
const maxProfileBytes = 16_384;
const maxResponseBytes = 96 * 1024;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function record(value: unknown): Record<string, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value), "Expected a JSON object");
  return value as Record<string, unknown>;
}

function onlyFields(object: Record<string, unknown>, allowed: string[]) {
  check(Object.keys(object).every(key => allowed.includes(key)), "Unsupported profile or chunk fields");
}

// JSON.parse keeps only the last of repeated members. Count key tokens in the valid
// source as well as members in the parsed tree, including keys with escaped spellings.
function parseObject(bytes: Uint8Array) {
  const source = utf8.decode(bytes);
  let keys = 0;
  const parsed: unknown = JSON.parse(source, (_name, value: unknown) => {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) keys += Object.keys(value).length;
    return value;
  });
  const strings = source.matchAll(/"(?:[^"\\]|\\.)*"\s*(:)?/g);
  for (const token of strings) if (token[1]) keys--;
  check(keys === 0, "Duplicate JSON members in evidence");
  return record(parsed);
}

async function readMirror(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    method: "GET", credentials: "omit", redirect: "error", cache: "no-store", signal,
    headers: { accept: "application/json" },
  });
  if (response.status !== 200 || !response.body || Number(response.headers.get("content-length")) > maxResponseBytes) {
    await response.body?.cancel();
    throw new Error("Unavailable or oversized testnet mirror response (HTTP " + response.status + ")");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxResponseBytes) {
        await reader.cancel();
        throw new Error("Oversized testnet mirror response");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return parseObject(Buffer.concat(chunks));
}

function timestamp(value: unknown) {
  // Fixed widths also make consensus timestamps lexicographically comparable.
  check(typeof value === "string" && /^[1-9]\d{9}\.\d{9}$/.test(value), "Invalid consensus timestamp");
  return value;
}

function publicKey(value: unknown) {
  const key = record(value);
  check(key._type === "ED25519" && typeof key.key === "string" && /^[0-9a-f]{64}$/.test(key.key),
    "Expected a single Ed25519 public key");
  return key.key;
}

function base64(value: unknown) {
  check(typeof value === "string" && value.length > 0, "Missing base64 data");
  const bytes = Buffer.from(value, "base64");
  check(bytes.toString("base64") === value, "Invalid base64 data");
  return bytes;
}

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function reassemble(response: Record<string, unknown>, topicId: string, from: string, through: string) {
  check(Array.isArray(response.messages) && response.messages.length > 0 &&
    response.messages.length <= maxMessages && record(response.links).next === null,
    "Missing, incomplete or oversized HCS-1 message set");
  const pieces = new Map<number, string>();
  let previousTime = "";
  const messages = response.messages.map((entry: unknown, i) => {
    const row = record(entry);
    const time = timestamp(row.consensus_timestamp);
    check(row.topic_id === topicId && row.sequence_number === i + 1 && time >= from && time <= through &&
      time > previousTime, "Inconsistent topic, sequence or consensus time");
    previousTime = time;
    if (row.chunk_info != null) {
      const chunkInfo = record(row.chunk_info);
      check(chunkInfo.number === 1 && chunkInfo.total === 1, "Unsupported HAPI chunking");
    }
    const bytes = base64(row.message);
    check(bytes.length <= 1024, "HCS message exceeds 1024 bytes");
    const chunk = parseObject(bytes);
    onlyFields(chunk, ["o", "c"]);
    const { o, c } = chunk;
    check(typeof o === "number" && Number.isSafeInteger(o) && o >= 0 && o < maxMessages &&
      typeof c === "string" && c.length > 0, "Malformed HCS-1 chunk");
    check(!pieces.has(o) || pieces.get(o) === c, "Conflicting HCS-1 chunk");
    pieces.set(o, c);
    return { sequence: i + 1, consensusTimestamp: time, chunkIndex: o, chunkSha256: sha256(bytes),
      mirrorUrl: mirror + "/topics/" + topicId + "/messages/" + (i + 1) };
  });
  const prefix = "data:application/json;base64,";
  check(pieces.get(0)?.startsWith(prefix), "Expected an HCS-1 JSON data URI");
  const ordered: string[] = [];
  for (let i = 0; i < pieces.size; i++) {
    const part = pieces.get(i);
    check(part !== undefined, "Missing HCS-1 chunk");
    ordered.push(part);
  }
  return { compressed: base64(ordered.join("").slice(prefix.length)), messages };
}

function checkProfile(bytes: Uint8Array, accountKey: string, { uaid, name }: ReturnType<typeof previewHcs14Identity>) {
  const profile = parseObject(bytes);
  onlyFields(profile, ["version", "type", "display_name", "uaid", "alias", "aiAgent", "bio"]);
  check((profile.version === "1.0" || profile.version === "1.1") && profile.type === 1 &&
    profile.display_name === name && (profile.bio === undefined || typeof profile.bio === "string"),
    "Expected the RUNWAY Adversary HCS-11 AI agent profile");
  const agent = record(profile.aiAgent);
  onlyFields(agent, ["type", "capabilities", "model", "creator"]);
  check((agent.type === 0 || agent.type === 1) && typeof agent.model === "string" && agent.model.trim() &&
    (agent.creator === undefined || typeof agent.creator === "string") &&
    Array.isArray(agent.capabilities) && agent.capabilities.length === 1 && agent.capabilities[0] === 7,
    "Unsupported HCS-11 agent details");
  check(profile.alias === uaid, "HCS-11 alias differs from the local Adversary AID");
  const fingerprint = "z" + base58.encode(Buffer.from("ed01" + accountKey, "hex"));
  const subjectDid = "did:key:" + fingerprint;
  const routing = uaid.slice(uaid.indexOf(";"));
  const subjectUaid = "uaid:did:" + fingerprint + routing;
  check(profile.uaid === subjectUaid, "HCS-11 subject differs from the pinned account or routing");
  return { subjectDid, subjectUaid };
}

export interface Hcs14BindingPin { accountId: string; topicId: string }

/** Read a pinned profile at one mirror block. Any unsupported or inconsistent evidence throws. */
export async function probeHcs14Binding(
  { accountId, topicId }: Hcs14BindingPin,
  { serviceUrl, atBlock }: { serviceUrl?: string; atBlock?: number } = {},
) {
  const entity = /^0\.0\.[1-9]\d{0,9}$/;
  check(typeof accountId === "string" && entity.test(accountId) &&
    typeof topicId === "string" && entity.test(topicId) && accountId !== topicId, "Invalid testnet account or topic pin");
  const subject = previewHcs14Identity(serviceUrl);
  check(atBlock === undefined || (Number.isSafeInteger(atBlock) && atBlock > 0), "Invalid testnet block height");
  const signal = AbortSignal.timeout(12_000);
  let block;
  if (atBlock === undefined) {
    const head = await readMirror(mirror + "/blocks?order=desc&limit=1", signal);
    check(Array.isArray(head.blocks) && head.blocks.length === 1, "Missing testnet mirror block");
    block = record(head.blocks[0]);
  } else {
    block = await readMirror(mirror + "/blocks/" + atBlock, signal);
    check(block.number === atBlock, "Wrong testnet block height");
  }
  const blockNumber = block.number;
  check(typeof blockNumber === "number" && Number.isSafeInteger(blockNumber) && blockNumber > 0 &&
    typeof block.hash === "string" && /^0x[0-9a-f]{96}$/.test(block.hash), "Invalid mirror block");
  const blockTimestamp = timestamp(record(block.timestamp).to);
  const blockUrl = mirror + "/blocks/" + blockNumber;
  const accountUrl = mirror + "/accounts/" + accountId + "?transactions=false&timestamp=" + blockTimestamp;
  const account = await readMirror(accountUrl, signal);
  const accountMemo = "hcs-11:hcs://1/" + topicId;
  check(account.account === accountId && account.deleted === false && account.memo === accountMemo,
    "Pinned account has no matching HCS-11 static profile memo");
  const accountKey = publicKey(account.key);
  const topicUrl = mirror + "/topics/" + topicId;
  const topic = await readMirror(topicUrl, signal);
  const state = record(topic.timestamp);
  const stateFrom = timestamp(state.from);
  check(topic.topic_id === topicId && topic.deleted === false && state.to === null &&
    timestamp(topic.created_timestamp) <= stateFrom && stateFrom <= blockTimestamp && topic.admin_key === null,
    "Topic metadata does not establish an immutable HCS-1 file at the block");
  check(publicKey(topic.submit_key) === accountKey, "Topic submit authority differs from the profile subject");
  const memo = typeof topic.memo === "string" && /^([a-f0-9]{64}):(brotli|zstd):base64$/.exec(topic.memo);
  check(memo, "Unsupported HCS-1 file memo");
  const messagesUrl = topicUrl + "/messages?order=asc&limit=" + (maxMessages + 1) + "&timestamp=lte:" + blockTimestamp;
  const rows = await readMirror(messagesUrl, signal);
  const { compressed, messages } = reassemble(rows, topicId, stateFrom, blockTimestamp);
  // Both Node decoders silently stop after a valid first frame. A second profile or
  // garbage suffix would otherwise be invisible to the digest of the decoded bytes.
  const options = { info: true, maxOutputLength: maxProfileBytes };
  const decoded = record(memo[2] === "brotli" ? brotliDecompressSync(compressed, options) :
    zstdDecompressSync(compressed, { ...options, params: { [constants.ZSTD_d_windowLogMax]: 17 } }));
  const file = decoded.buffer;
  check(Buffer.isBuffer(file) && record(decoded.engine).bytesWritten === compressed.length, "Incomplete compressed file consumption");
  const profileSha256 = sha256(file);
  check(profileSha256 === memo[1], "HCS-1 profile bytes differ from the topic memo digest");
  const { subjectDid, subjectUaid } = checkProfile(file, accountKey, subject);
  return {
    status: "VERIFIED_PROFILE_BINDING" as const, network: "hedera:testnet" as const,
    uaid: subject.uaid, accountId, topicId, registryStatus: "NOT_CHECKED" as const,
    evidence: { blockNumber, blockHash: block.hash, blockTimestamp, blockUrl,
      accountUrl, accountMemo, topicUrl, topicMemo: topic.memo as string, topicStateFrom: stateFrom,
      messagesUrl, messages, profileSha256, profileByteLength: file.byteLength, subjectDid, subjectUaid },
  };
}
