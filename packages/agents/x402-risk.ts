import { createHash } from "node:crypto";
import type { PlannerInput } from "../domain/index.ts";
import { getPaymentRequired } from "./https-endpoint.ts";
import {
  approvalSchema,
  canonicalSource,
  checkApproval,
  sourceObligation,
} from "./risk-pack.ts";
import { readFinalizedApproval } from "./risk-source.ts";
import {
  snapshotPaymentPolicy,
  verifyReadOnlyPayment,
  type ReadOnlyPaymentTrace,
  type PaymentAssessment,
} from "./x402-evidence.ts";

const assess = async (
  url: string,
  header: string,
): Promise<PaymentAssessment> => {
  const { assessRiskPaymentRequired } = await import("../payments/index.ts");
  return assessRiskPaymentRequired(url, header);
};

export async function inspectRiskPayment(
  input: PlannerInput,
  config: {
    endpoint?: string;
    governance: boolean;
    asset?: string;
    payTo?: string;
    maxPriceAtomic?: string;
  },
  options: {
    readApproval?: (url: string) => Promise<unknown>;
    getHeader?: typeof getPaymentRequired;
    assess?: typeof assess;
  } = {},
): Promise<ReadOnlyPaymentTrace | undefined> {
  if (!config.endpoint) return undefined;
  const record = {
    mode: "READ_ONLY" as const,
    spentAtomic: "0" as const,
    observedAt: new Date().toISOString(),
  };
  if (input.scenarios.length >= 12 || !sourceObligation(input))
    return {
      ...record,
      status: "SKIPPED",
      reason: "No eligible obligation or free scenario slot.",
    };
  let url: URL;
  try {
    url = canonicalSource(config.endpoint);
  } catch {
    return {
      ...record,
      status: "UNAVAILABLE",
      reason: "The configured x402 resource URL is invalid.",
    };
  }
  const endpoint = url.href;
  let approval;
  if (config.governance) {
    try {
      approval = approvalSchema.parse(
        await (options.readApproval ?? readFinalizedApproval)(endpoint),
      );
      checkApproval(endpoint, approval);
    } catch {
      return {
        ...record,
        endpoint,
        status: "UNAVAILABLE",
        reason: "Finalized approval for the x402 source could not be verified.",
      };
    }
    if (!approval.approved)
      return {
        ...record,
        endpoint,
        approval,
        status: "DENIED",
        reason: "The governed registry denied this x402 source.",
      };
  }

  const observation = {
    ...record,
    endpoint,
    ...(approval ? { approval } : {}),
  };
  try {
    const header = await (options.getHeader ?? getPaymentRequired)(url);
    const assessment = await (options.assess ?? assess)(endpoint, header);
    return verifyReadOnlyPayment({
      ...observation,
      status: "QUOTED",
      assessment,
      policy: snapshotPaymentPolicy(config),
      paymentRequiredSha256: createHash("sha256")
        .update(header, "ascii")
        .digest("hex"),
    });
  } catch {
    return {
      ...observation,
      status: "UNAVAILABLE",
      reason:
        "A valid HTTP 402 offer and its testnet payment terms could not be verified.",
    };
  }
}

/** A URL designated for payment never enters the free-data ingestion path. */
export function sameRiskResource(free?: string, paid?: string) {
  if (!free || !paid) return false;
  try {
    return canonicalSource(free).href === canonicalSource(paid).href;
  } catch {
    return free === paid;
  }
}
