import type { AdversaryProof } from "../agents/adversary-protocol.ts";
import { hashJSON } from "./hash.ts";
import { verifyRiskSource, type RiskSourceTrace } from "../agents/risk-pack.ts";
import { verifyReadOnlyPayment, type ReadOnlyPaymentTrace } from "../agents/x402-evidence.ts";
import { ENGINE_VERSION } from "../domain/index.ts";
import { normalizeProposals, planTreasury } from "../optimizer/index.ts";
import type { PlannerInput, PlannerResult } from "../domain/index.ts";

export { canonicalJSON, hashJSON } from "./hash.ts";

export interface RoleTrace {
  role: "Strategist" | "Adversary";
  status: "OK" | "INVALID" | "UNAVAILABLE";
  model: string | null;
  version: string;
  inputHash: string;
  outputHash: string | null;
  latencyMs: number;
  summary: string;
  ensProof?: AdversaryProof;
}

export interface LocalBundle {
  schema: "runway.simulation.v1";
  mode: "SIMULATION";
  anchor: "LOCAL_ONLY";
  engineVersion: string;
  input: PlannerInput;
  candidateInputsTinybars: string[];
  roleTraces?: RoleTrace[];
  riskSource?: RiskSourceTrace;
  riskPayment?: ReadOnlyPaymentTrace;
  result: PlannerResult;
  digest: string;
}

export function createBundle(
  input: PlannerInput,
  candidateInputsTinybars: string[] = [],
  roleTraces?: RoleTrace[],
  riskSource?: RiskSourceTrace,
  riskPayment?: ReadOnlyPaymentTrace,
): LocalBundle {
  const proposals = normalizeProposals(candidateInputsTinybars);
  const payload = {
    schema: "runway.simulation.v1" as const, mode: "SIMULATION" as const, anchor: "LOCAL_ONLY" as const,
    engineVersion: ENGINE_VERSION, input: structuredClone(input), candidateInputsTinybars: proposals, result: planTreasury(input, proposals),
    ...(roleTraces ? { roleTraces: structuredClone(roleTraces) } : {}),
    ...(riskSource ? { riskSource: structuredClone(riskSource) } : {}),
    ...(riskPayment ? { riskPayment: structuredClone(riskPayment) } : {}),
  };
  return { ...payload, digest: hashJSON(payload) };
}

export function verifyBundle(bundle: LocalBundle, expectedDigest?: string): true {
  if (bundle.schema !== "runway.simulation.v1" || bundle.mode !== "SIMULATION" || bundle.anchor !== "LOCAL_ONLY" || bundle.engineVersion !== ENGINE_VERSION) {
    throw new Error("Unsupported evidence schema or engine");
  }
  const { digest, ...payload } = bundle;
  if (hashJSON(payload) !== digest || (expectedDigest !== undefined && digest !== expectedDigest)) {
    throw new Error("Evidence digest mismatch");
  }
  if (bundle.riskSource) verifyRiskSource(bundle.input, bundle.riskSource);
  if (bundle.riskPayment) verifyReadOnlyPayment(bundle.riskPayment);
  if (createBundle(bundle.input, bundle.candidateInputsTinybars, bundle.roleTraces, bundle.riskSource, bundle.riskPayment).digest !== digest) throw new Error("Decision replay mismatch");
  return true;
}
