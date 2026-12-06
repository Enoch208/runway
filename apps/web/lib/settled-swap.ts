import run from "../../../evidence/settled-treasury-swap.json";
import { hashJSON } from "../../../packages/evidence/hash.ts";
import { verifyRehearsalArtifact } from "../../../packages/hedera/src/rehearsal-replay.ts";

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

  return {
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
