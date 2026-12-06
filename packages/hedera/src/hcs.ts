import type { LocalBundle } from "../../evidence/index.ts";
import { previewDecisionCommitment } from "../../evidence/hcs.ts";
import { MIRROR } from "./quote.ts";

export interface VerifiedDecisionTopicMessage {
  status: "MIRROR_VERIFIED_DECISION";
  network: "hedera:testnet";
  topicId: string;
  sequenceNumber: number;
  consensusTimestamp: string;
  mirrorUrl: string;
  decisionId: string;
  artifactSha256: string;
  transactionVerified: false;
  executionStatus: "UNSUPPORTED_SIMULATION";
}

// The REST API encodes sequence_number as a JSON number. Refuse lossy comparisons.
function topicMessagePath(topicId: string, sequenceNumber: number) {
  if (typeof topicId !== "string" || !/^0\.0\.[1-9][0-9]{0,18}$/.test(topicId) ||
      BigInt(topicId.slice(4)) > (1n << 63n) - 1n) {
    throw new Error("Expected a numeric Hedera testnet topic ID");
  }
  if (!Number.isSafeInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new Error("Expected a positive safe integer topic sequence number");
  }
  return MIRROR + "/topics/" + topicId + "/messages/" + sequenceNumber;
}

async function readTopicRecord(mirrorUrl: string) {
  const response = await fetch(mirrorUrl, {
    method: "GET", headers: { accept: "application/json" }, credentials: "omit",
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new Error("Testnet topic message unavailable (HTTP " + response.status + ")");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 16_384) {
        await reader.cancel();
        throw new Error("Oversized testnet topic response");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
}

/** Replay first, then match exact single-message bytes at a caller-supplied position. */
export async function verifyDecisionTopicMessage(
  bundle: LocalBundle, topicId: string, sequenceNumber: number,
): Promise<VerifiedDecisionTopicMessage> {
  const preview = previewDecisionCommitment(bundle);
  const { mirrorUrl, consensusTimestamp } = await verifyTopicBytes(topicId, sequenceNumber, preview.proposedMessage);
  return {
    status: "MIRROR_VERIFIED_DECISION", network: "hedera:testnet",
    topicId, sequenceNumber, consensusTimestamp, mirrorUrl,
    decisionId: preview.decisionId, artifactSha256: preview.artifactSha256,
    transactionVerified: false, executionStatus: preview.executionStatus,
  };
}

export async function verifyTopicBytes(topicId: string, sequenceNumber: number, message: string, payer?: string) {
  const mirrorUrl = topicMessagePath(topicId, sequenceNumber);
  const record = await readTopicRecord(mirrorUrl);
  if (record?.topic_id !== topicId || record.sequence_number !== sequenceNumber) {
    throw new Error("Testnet topic or sequence mismatch");
  }
  if (typeof record.consensus_timestamp !== "string" ||
      !/^(0|[1-9][0-9]{0,9})(\.[0-9]{1,9})?$/.test(record.consensus_timestamp)) {
    throw new Error("Invalid topic consensus timestamp");
  }
  const chunk = record.chunk_info;
  if (chunk != null && (chunk.number !== 1 || chunk.total !== 1)) {
    throw new Error("Expected a single HCS message");
  }
  // Comparing the strict base64 encoding also rejects malformed input silently accepted by Buffer.from.
  if (record.message !== Buffer.from(message, "utf8").toString("base64")) {
    throw new Error("HCS message bytes differ from the expected decision commitment");
  }
  if (payer && record.payer_account_id !== payer) throw new Error("HCS payer differs from the dedicated treasury");
  return { topicId, sequenceNumber, mirrorUrl, consensusTimestamp: String(record.consensus_timestamp) };
}

/** Per-topic replay. Keep the earliest observed occurrence of each logical decision. */
export function deduplicateDecisionMessages(records: readonly VerifiedDecisionTopicMessage[]): VerifiedDecisionTopicMessage[] {
  const decisions = new Map<string, VerifiedDecisionTopicMessage>();
  let previous: VerifiedDecisionTopicMessage | undefined;
  for (const record of [...records].sort((a, b) => a.sequenceNumber - b.sequenceNumber)) {
    if (previous && record.topicId !== previous.topicId) throw new Error("Expected messages from one topic");
    if (previous?.sequenceNumber === record.sequenceNumber &&
        (previous.decisionId !== record.decisionId || previous.consensusTimestamp !== record.consensusTimestamp)) {
      throw new Error("Conflicting observations at the same HCS position");
    }
    previous = record;
    if (!decisions.has(record.decisionId)) decisions.set(record.decisionId, record);
  }
  return [...decisions.values()];
}
