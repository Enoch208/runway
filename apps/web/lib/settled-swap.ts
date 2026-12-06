import run from "../../../evidence/settled-treasury-swap.json";
import fundedInvoice from "../../../evidence/post-settlement-rehearsal.json";
import cappedInvoice from "../../../evidence/capped-invoice-rehearsal.json";
import manifest from "../../../evidence/manifest.json";
import evaluation from "../../../benchmarks/agent-results.json";
import { hashJSON } from "../../../packages/evidence/hash.ts";
import { verifyRehearsalArtifact } from "../../../packages/hedera/src/rehearsal-replay.ts";
import { projection } from "../../../packages/hedera/src/rehearsal.ts";
import type { RehearsalArtifact } from "../../../packages/hedera/src/rehearsal-protocol.ts";

/** Replay the settled testnet decision from its original observations. */
export function readSettledSwap() {
  const { artifact, request, approval, proof } = run;
  const { mandate, swap } = request.terms;
  verifyRehearsalArtifact(artifact, swap.replayDigest);
  if (hashJSON(request.terms) !== request.digest || request.digest !== proof.decisionDigest ||
      approval.status !== "APPROVED" || approval.decisionDigest !== request.digest ||
      proof.replayDigest !== artifact.digest || proof.account !== mandate.accountId ||
      proof.spentTinybars !== swap.inputTinybars || proof.minOutputUnits !== swap.minOutputUnits) {
    throw new Error("The recorded approval and swap evidence differ.");
  }

  const followups = [
    { file: "post-settlement-rehearsal.json", record: fundedInvoice, label: "Recheck the funded invoice" },
    { file: "capped-invoice-rehearsal.json", record: cappedInvoice, label: "Try a larger invoice" },
  ].map(({ file, record, label }) => {
    const entry = manifest.readOnlyObservations.find(item => item.artifact === file);
    if (!entry?.replayDigest || record.request.accountId !== proof.account ||
        record.final.quote.blockNumber <= proof.settlement.blockNumber) throw new Error("Invalid follow-up observation");
    verifyRehearsalArtifact(record, entry.replayDigest);
    const permitted = record.augmented.alternatives.filter(plan => plan.policyReasons.length === 0);
    const best = permitted.reduce((a, b) => BigInt(a.worstShortfall) <= BigInt(b.worstShortfall) ? a : b);
    return { label, decision: record.augmented.decision, reason: record.augmented.reason, due: record.invoice.amountUnits,
      cash: record.final.snapshot.settlement.balanceUnits, bestShortfall: best.worstShortfall,
      block: record.final.quote.blockNumber, blockUrl: entry.independentBlockReference,
      rolesApplied: record.roles.applied, traces: record.roles.traces.map(({role, status}) => ({role, status})),
      evidenceUrl: `https://github.com/Enoch208/runway/blob/${entry.commit}/evidence/${file}` };
  });
  const funded = fundedInvoice as unknown as RehearsalArtifact;
  const experiment = projection(funded.final.snapshot, funded.final.quote,
    { ...funded.invoice, classification: "ILLUSTRATIVE" }, funded.dueAt, funded.policy);
  return {
    followups, experiment,
    benchmark: { cases: evaluation.cases, changed: evaluation.changedOpening, summaries: evaluation.summaries },
    account: proof.account, invoice: mandate.invoiceId, dueAt: mandate.dueAt, due: mandate.invoiceUnits,
    nativeBalance: artifact.final.snapshot.native.balanceTinybar,
    tokenBalance: artifact.final.snapshot.settlement.balanceUnits, cap: mandate.maxTradeTinybars,
    baseline: artifact.baseline.selected.inputTinybars, selected: swap.inputTinybars,
    alternatives: artifact.augmented.alternatives
      .map(({ inputTinybars, worstShortfall }) => ({ inputTinybars, worstShortfall }))
      .sort((a, b) => Number(BigInt(a.inputTinybars) - BigInt(b.inputTinybars))),
    minimum: swap.minOutputUnits, simulation: swap.simulatedOutputUnits, outcome: proof.settlement.outputUnits,
    shortfall: artifact.augmented.selected.worstShortfall, rationale: artifact.augmented.reason,
    roles: artifact.roles.traces.map(({ role, summary, model }) => ({ role, summary, model })),
    block: swap.blockNumber, simulationStatus: artifact.preflight.status,
    router: swap.routerId, token: swap.tokenId, topic: proof.topic, decisionId: request.digest,
    feeCap: swap.maxFeeTinybars, messageCap: request.terms.hcsFeeCapTinybarsPerMessage,
    messageCount: request.terms.hcsMessageCount, explorer: proof.settlement.explorer,
    decisionMessageUrl: proof.decisionAnchor.mirrorUrl, executionMessageUrl: proof.executionAnchor.mirrorUrl,
    digest: artifact.digest,
  };
}

export type SettledSwap = ReturnType<typeof readSettledSwap>;
