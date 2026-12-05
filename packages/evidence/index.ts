import type { AdversaryProof } from "../agents/adversary-protocol.ts";
import { createHash } from "node:crypto";
import { ENGINE_VERSION } from "../domain/index.ts";
import { normalizeProposals, planTreasury } from "../optimizer/index.ts";
import type { PlannerInput, PlannerResult } from "../domain/index.ts";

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
  result: PlannerResult;
  digest: string;
}

/** JSON primitives, safe integer numbers, arrays in order, and objects sorted by UTF-16 key. */
export function canonicalJSON(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isSafeInteger(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]";
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map(k => JSON.stringify(k) + ":" + canonicalJSON(record[k])).join(",") + "}";
  }
  throw new Error("Unsupported evidence value");
}

export const hashJSON = (value: unknown) => createHash("sha256").update(canonicalJSON(value), "utf8").digest("hex");

export function createBundle(input: PlannerInput, candidateInputsTinybars: string[] = [], roleTraces?: RoleTrace[]): LocalBundle {
  const proposals = normalizeProposals(candidateInputsTinybars);
  const payload = {
    schema: "runway.simulation.v1" as const, mode: "SIMULATION" as const, anchor: "LOCAL_ONLY" as const,
    engineVersion: ENGINE_VERSION, input: structuredClone(input), candidateInputsTinybars: proposals, result: planTreasury(input, proposals),
    ...(roleTraces ? { roleTraces: structuredClone(roleTraces) } : {}),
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
  if (createBundle(bundle.input, bundle.candidateInputsTinybars, bundle.roleTraces).digest !== digest) throw new Error("Decision replay mismatch");
  return true;
}
