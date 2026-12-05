import { z } from "zod";
import { account, atomic, positiveAtomic } from "../payments/hedera-terms.ts";
import { approvalSchema, canonicalSource, checkApproval } from "./risk-pack.ts";

const policySchema = z.strictObject({
  asset: z.literal("0.0.0").nullable(),
  payTo: account.nullable(),
  maxPriceAtomic: atomic.nullable(),
});
export function snapshotPaymentPolicy(values: {
  asset?: string;
  payTo?: string;
  maxPriceAtomic?: string;
}) {
  return {
    asset: policySchema.shape.asset.safeParse(values.asset).data ?? null,
    payTo: account.safeParse(values.payTo).data ?? null,
    maxPriceAtomic: atomic.safeParse(values.maxPriceAtomic).data ?? null,
  };
}
const recorded = z.strictObject({
  mode: z.literal("READ_ONLY"),
  spentAtomic: z.literal("0"),
  observedAt: z.iso.datetime(),
  endpoint: z.string().max(2048).optional(),
  approval: approvalSchema.optional(),
});
const assessmentSchema = z.strictObject({
  decision: z.enum(["WITHIN_CAP", "DECLINED"]),
  reason: z.string().max(512),
  network: z.string().max(160),
  asset: z.string().max(256),
  amount: z.string().max(160),
  payTo: z.string().max(256),
  feePayer: z.string().max(256),
});
export type PaymentAssessment = z.infer<typeof assessmentSchema>;

const traceSchema = z.discriminatedUnion("status", [
  recorded.extend({
    status: z.literal("QUOTED"),
    endpoint: z.string(),
    assessment: assessmentSchema,
    policy: policySchema,
    paymentRequiredSha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  recorded.extend({ status: z.literal("UNAVAILABLE"), reason: z.string() }),
  recorded.extend({
    status: z.literal("DENIED"),
    reason: z.string(),
    endpoint: z.string(),
    approval: approvalSchema,
  }),
  recorded.extend({ status: z.literal("SKIPPED"), reason: z.string() }),
]);
export type ReadOnlyPaymentTrace = z.infer<typeof traceSchema>;

export function verifyReadOnlyPayment(raw: unknown) {
  const trace = traceSchema.parse(raw);
  if (trace.endpoint && canonicalSource(trace.endpoint).href !== trace.endpoint)
    throw new Error("Invalid x402 resource URL.");
  if (trace.approval) {
    if (
      !trace.endpoint ||
      trace.approval.approved !== (trace.status !== "DENIED")
    )
      throw new Error("Invalid x402 source approval.");
    checkApproval(trace.endpoint, trace.approval);
  }
  if (trace.status === "QUOTED" && trace.assessment.decision === "WITHIN_CAP") {
    const offer = trace.assessment;
    if (
      offer.network !== "hedera:testnet" ||
      !positiveAtomic.safeParse(offer.amount).success ||
      offer.asset !== "0.0.0" ||
      offer.asset !== trace.policy.asset ||
      offer.payTo !== trace.policy.payTo ||
      offer.payTo === "0.0.0" ||
      !account.safeParse(offer.feePayer).success ||
      !trace.policy.maxPriceAtomic ||
      BigInt(offer.amount) > BigInt(trace.policy.maxPriceAtomic)
    )
      throw new Error("x402 quote exceeds its recorded testnet policy.");
  }
  return trace;
}
