import { createHash } from "node:crypto";
import { verifyProof } from "../agents/adversary-protocol.ts";
import { canonicalJSON, hashJSON, verifyBundle, type LocalBundle } from "./index.ts";

export const MAX_HCS_MESSAGE_BYTES = 1024;

export interface DecisionCommitmentPreview {
  status: "LOCAL_ONLY";
  executionStatus: "UNSUPPORTED_SIMULATION";
  decisionId: string;
  artifactSha256: string;
  artifactByteLength: number;
  reference: string;
  proposedMessage: string;
}

/** Exact UTF-8 artifact text, including the bundle's inner replay digest. */
export function canonicalDecisionArtifact(bundle: LocalBundle): string {
  verifyBundle(bundle);
  for (const trace of bundle.roleTraces ?? []) {
    if (!trace.ensProof) continue;
    if (trace.role !== "Adversary" || trace.status !== "OK" || !trace.model || !trace.outputHash) {
      throw new Error("Unexpected signed Adversary trace");
    }
    verifyProof(trace.ensProof, trace.inputHash, trace.model, trace.outputHash);
  }
  return canonicalJSON(bundle);
}

export function previewDecisionCommitment(bundle: LocalBundle): DecisionCommitmentPreview {
  const artifact = canonicalDecisionArtifact(bundle);
  const digest = createHash("sha256").update(artifact, "utf8").digest();
  const artifactSha256 = digest.toString("hex");
  const artifactByteLength = Buffer.byteLength(artifact, "utf8");
  const reference = "ni:///sha-256;" + digest.toString("base64url");
  const decisionId = "decision:" + artifactSha256;
  const proposedMessage = canonicalJSON({
    schema: "runway.hcs.v1",
    type: "DECISION_COMMITTED",
    network: "hedera:testnet",
    mode: bundle.mode,
    decisionId, artifactSha256, artifactByteLength, reference,
    engineVersion: bundle.engineVersion,
    policyHash: hashJSON(bundle.input.policy),
    selectedPlanHash: hashJSON(bundle.result.selected),
  });
  if (Buffer.byteLength(proposedMessage, "utf8") > MAX_HCS_MESSAGE_BYTES) {
    throw new Error("Commitment exceeds the single HCS message limit");
  }
  return {
    status: "LOCAL_ONLY", executionStatus: "UNSUPPORTED_SIMULATION",
    decisionId, artifactSha256, artifactByteLength, reference, proposedMessage,
  };
}

/** Verify the original file bytes before treating a download as a canonical artifact. */
export function verifyDecisionArtifactBytes(bytes: Uint8Array, expectedSha256: string): LocalBundle {
  if (createHash("sha256").update(bytes).digest("hex") !== expectedSha256) {
    throw new Error("Decision artifact SHA-256 mismatch");
  }
  const bundle: LocalBundle = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!Buffer.from(canonicalDecisionArtifact(bundle), "utf8").equals(bytes)) {
    throw new Error("Decision artifact bytes are not canonical");
  }
  return bundle;
}
