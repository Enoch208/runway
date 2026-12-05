import { id as sourceHash } from "ethers";
import { z } from "zod";
import {
  HORIZON_MS,
  ceilDiv,
  type PlannerInput,
  type Scenario,
} from "../domain/index.ts";
import { hashJSON } from "../evidence/hash.ts";

const date = z.iso.datetime();
const packSchema = z.strictObject({
  schema: z.literal("runway.invoice-stress.v1"),
  classification: z.literal("SYNTHETIC"),
  observedAt: date,
  expiresAt: date,
  invoiceStressBps: z.int().min(1).max(5000),
});
export type RiskPack = z.infer<typeof packSchema>;

const bytes32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .refine((s) => !/^0x0{40}$/.test(s));
export const approvalSchema = z.object({
  approved: z.boolean(),
  chainId: z.literal(11155111),
  blockNumber: z.string().regex(/^[1-9][0-9]*$/),
  blockHash: bytes32,
  registry: address,
  account: address,
  sourceId: bytes32,
});
type SourceApproval = z.infer<typeof approvalSchema>;
const traceSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("APPLIED"),
    endpoint: z.url(),
    approval: approvalSchema,
    consumedAt: date,
    pack: packSchema,
    packHash: z.string().regex(/^[0-9a-f]{64}$/),
    scenarioId: z.string(),
  }),
  z.strictObject({
    status: z.literal("DENIED"),
    endpoint: z.url(),
    approval: approvalSchema,
  }),
  z.strictObject({
    status: z.literal("UNAVAILABLE"),
    reason: z.string(),
    endpoint: z.url().optional(),
  }),
  z.strictObject({ status: z.literal("SKIPPED"), reason: z.string() }),
]);
export type RiskSourceTrace = z.infer<typeof traceSchema>;

export function parseRiskPack(raw: unknown, now: number) {
  const pack = packSchema.parse(raw);
  const observed = Date.parse(pack.observedAt);
  const expiry = Date.parse(pack.expiresAt);
  if (observed > now || expiry <= now || expiry - observed > 15 * 60_000)
    throw new Error("Risk pack is stale or has an invalid validity interval.");
  return pack;
}

export function canonicalSource(raw: string) {
  // The full path identifies the approved resource. Reject URL userinfo, even when empty.
  if (
    raw.length > 2048 ||
    !/^https:\/\/[^/@?#\\]+(?:\/[^?#\\]*)?$/i.test(raw) ||
    /[\s\u0000-\u001f\u007f]/u.test(raw)
  )
    throw new Error("Expected a public HTTPS risk-source URL.");
  const url = new URL(raw);
  if (
    url.port ||
    !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(url.hostname) ||
    /\.(?:local|internal|localhost|arpa)$/i.test(url.hostname)
  )
    throw new Error("Expected a public HTTPS risk-source URL.");
  return url;
}

export function checkApproval(endpoint: string, approval: SourceApproval) {
  if (
    canonicalSource(endpoint).href !== endpoint ||
    sourceHash(endpoint) !== approval.sourceId.toLowerCase()
  )
    throw new Error("Approval does not identify this source.");
}

export function sourceObligation(input: PlannerInput) {
  const horizon = Date.parse(input.observedAt) + HORIZON_MS;
  return input.obligations
    .filter(
      (o) =>
        o.status !== "SETTLED" &&
        o.status !== "CANCELLED" &&
        Date.parse(o.dueAt) <= horizon,
    )
    .reduce<PlannerInput["obligations"][number] | undefined>(
      (largest, bill) =>
        !largest || BigInt(bill.amount) > BigInt(largest.amount)
          ? bill
          : largest,
      undefined,
    );
}

export function sourceScenario(
  input: PlannerInput,
  sourceId: string,
  pack: RiskPack,
): Scenario {
  const bill = sourceObligation(input);
  if (!bill) throw new Error("No eligible obligation.");
  return {
    id: "risk-source-" + sourceId.slice(2, 18),
    label: "Supplemental invoice stress",
    mandatory: true,
    extraPayment: ceilDiv(
      BigInt(bill.amount) * BigInt(pack.invoiceStressBps),
      10_000n,
    ).toString(),
    extraDueAt: new Date(
      Math.max(Date.parse(input.observedAt), Date.parse(bill.dueAt)),
    ).toISOString(),
  };
}

/** Offline replay verifies the recorded source decision and its effect at the original consumption time. */
export function verifyRiskSource(input: PlannerInput, raw: unknown) {
  const trace = traceSchema.parse(raw);
  if (trace.status === "UNAVAILABLE" || trace.status === "SKIPPED") return;
  checkApproval(trace.endpoint, trace.approval);
  if (trace.approval.approved !== (trace.status === "APPLIED"))
    throw new Error("Source approval contradicts its trace.");
  if (trace.status === "DENIED") return;
  parseRiskPack(trace.pack, Date.parse(trace.consumedAt));
  const expected = sourceScenario(input, trace.approval.sourceId, trace.pack);
  const actual = input.scenarios.find((s) => s.id === trace.scenarioId);
  if (
    hashJSON(trace.pack) !== trace.packHash ||
    !actual ||
    hashJSON(actual) !== hashJSON(expected)
  )
    throw new Error("Risk pack does not reproduce the recorded scenario.");
}
