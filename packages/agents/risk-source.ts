import type { PlannerInput } from "../domain/index.ts";
import { hashJSON } from "../evidence/hash.ts";
import { getFromEndpoint } from "./https-endpoint.ts";
import {
  approvalSchema,
  canonicalSource,
  checkApproval,
  parseRiskPack,
  sourceObligation,
  sourceScenario,
  type RiskSourceTrace,
} from "./risk-pack.ts";

export const readFinalizedApproval = async (endpoint: string) => {
  const { readSourceApproval } = await import("../governance/index.ts");
  return readSourceApproval(endpoint);
};

export async function applyRiskSource(
  input: PlannerInput,
  configuredEndpoint: string | undefined,
  readApproval: (endpoint: string) => Promise<unknown> = readFinalizedApproval,
  fetchPack = getFromEndpoint,
  now = Date.now,
): Promise<{ input: PlannerInput; trace?: RiskSourceTrace }> {
  if (!configuredEndpoint) return { input };
  if (input.scenarios.length >= 12 || !sourceObligation(input))
    return {
      input,
      trace: {
        status: "SKIPPED",
        reason:
          "A supplemental stress needs an open obligation and a free scenario slot.",
      },
    };

  let url: URL;
  try {
    url = canonicalSource(configuredEndpoint);
  } catch {
    return {
      input,
      trace: {
        status: "UNAVAILABLE",
        reason: "The configured risk-source URL is invalid.",
      },
    };
  }

  const endpoint = url.href;
  let approval;
  try {
    approval = approvalSchema.parse(await readApproval(endpoint));
    checkApproval(endpoint, approval);
  } catch {
    return {
      input,
      trace: {
        status: "UNAVAILABLE",
        endpoint,
        reason:
          "The worker could not verify finalized Sepolia approval for this source.",
      },
    };
  }
  if (!approval.approved)
    return { input, trace: { status: "DENIED", endpoint, approval } };

  try {
    const raw = await fetchPack(url);
    const consumed = now();
    const pack = parseRiskPack(raw, consumed);
    const scenario = sourceScenario(input, approval.sourceId, pack);
    if (input.scenarios.some((s) => s.id === scenario.id))
      return {
        input,
        trace: {
          status: "SKIPPED",
          reason: "This source already has a scenario in the input.",
        },
      };
    return {
      input: { ...input, scenarios: [...input.scenarios, scenario] },
      trace: {
        status: "APPLIED",
        endpoint,
        approval,
        pack,
        packHash: hashJSON(pack),
        consumedAt: new Date(consumed).toISOString(),
        scenarioId: scenario.id,
      },
    };
  } catch {
    return {
      input,
      trace: {
        status: "UNAVAILABLE",
        endpoint,
        reason:
          "The risk source did not return a fresh, valid simulation pack.",
      },
    };
  }
}
