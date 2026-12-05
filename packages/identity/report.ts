import { canonicalJSON } from "../evidence/canonical.ts";
import { previewHcs14Identity } from "./hcs14.ts";
import { probeHcs14Binding } from "./hcs14-probe.ts";

export function localAdversaryIdentity() {
  return {
    schema: "runway.agent-identity.v1" as const,
    network: "hedera:testnet" as const,
    service: "/api/agents/adversary/challenge" as const,
    subject: previewHcs14Identity(process.env.RUNWAY_ADVERSARY_SERVICE_URL || undefined),
  };
}

type Binding =
  | { status: "NOT_CONFIGURED" }
  | { status: "UNAVAILABLE"; reason: string }
  | Awaited<ReturnType<typeof probeHcs14Binding>>;

export async function readAdversaryIdentity(atBlock?: number) {
  const local = localAdversaryIdentity();
  const accountId = process.env.RUNWAY_HCS14_PROFILE_ACCOUNT_ID;
  const topicId = process.env.RUNWAY_HCS14_PROFILE_TOPIC_ID;
  let binding: Binding;
  if (!accountId && !topicId) {
    binding = { status: "NOT_CONFIGURED" };
  } else if (!accountId || !topicId) {
    binding = { status: "UNAVAILABLE", reason: "Both the profile account and topic must be configured." };
  } else if (process.env.HEDERA_NETWORK && process.env.HEDERA_NETWORK !== "testnet") {
    binding = { status: "UNAVAILABLE", reason: "Profile verification requires Hedera testnet." };
  } else {
    try {
      binding = await probeHcs14Binding({ accountId, topicId }, { atBlock, serviceUrl: process.env.RUNWAY_ADVERSARY_SERVICE_URL || undefined });
    } catch {
      binding = { status: "UNAVAILABLE", reason: "The testnet mirror could not verify the configured profile against this UAID." };
    }
  }
  return { ...local, binding, checkedAt: new Date().toISOString() };
}

export type AdversaryIdentityReport = Awaited<ReturnType<typeof readAdversaryIdentity>>;

/** Replay only against independently configured pins. Never fetch URLs from the saved report. */
export async function verifyAdversaryIdentityReport(saved: unknown) {
  if (!saved || typeof saved !== "object" || !("binding" in saved) || !("subject" in saved) ||
      !("schema" in saved) || !("network" in saved) || !("service" in saved))
    throw new Error("Expected a RUNWAY identity report.");
  const local = localAdversaryIdentity();
  if (saved.schema !== local.schema || saved.network !== local.network || saved.service !== local.service ||
      canonicalJSON(saved.subject) !== canonicalJSON(local.subject))
    throw new Error("Saved report differs from the configured Adversary identity.");
  const binding = saved.binding;
  if (!binding || typeof binding !== "object" || !("status" in binding) || binding.status !== "VERIFIED_PROFILE_BINDING" ||
      !("evidence" in binding) || !binding.evidence || typeof binding.evidence !== "object" || !("blockNumber" in binding.evidence))
    throw new Error("A saved verified profile binding is required for mirror replay.");
  const height = binding.evidence.blockNumber;
  if (typeof height !== "number" || !Number.isSafeInteger(height) || height < 1)
    throw new Error("Invalid saved block number.");
  if (!("accountId" in binding) || binding.accountId !== process.env.RUNWAY_HCS14_PROFILE_ACCOUNT_ID ||
      !("topicId" in binding) || binding.topicId !== process.env.RUNWAY_HCS14_PROFILE_TOPIC_ID)
    throw new Error("Saved profile does not match the configured account and topic.");
  const fresh = await readAdversaryIdentity(height);
  if (fresh.binding.status !== "VERIFIED_PROFILE_BINDING" || canonicalJSON(fresh.binding) !== canonicalJSON(binding))
    throw new Error("Mirror replay did not reproduce the saved profile binding.");
  return fresh;
}
