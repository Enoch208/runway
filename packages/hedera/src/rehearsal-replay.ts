import { hashJSON } from '../../evidence/hash.ts';
import { deriveRehearsalDecision, observedInput, parseRehearsalRequest } from './rehearsal-decision.ts';
import { replaySwapPreflight } from './rehearsal-preflight.ts';
import type { RehearsalArtifact } from './rehearsal-protocol.ts';

/** Verify the recorded observation and mirror response offline, at their original times. */
export function verifyRehearsalArtifact(value: unknown, expectedDigest?: string): true {
  const artifact = value as RehearsalArtifact;
  if (artifact?.schema !== 'runway.testnet-rehearsal.v1' || artifact.network !== 'hedera:testnet' || artifact.executionAuthority !== false) {
    throw new Error('Unsupported testnet rehearsal artifact');
  }
  const { digest, ...payload } = artifact;
  if (digest !== hashJSON(payload) || (expectedDigest !== undefined && digest !== expectedDigest)) throw new Error('Rehearsal digest mismatch');
  const { schema, network, executionAuthority, request, initial, final, preflight, roles } = payload;
  parseRehearsalRequest(request, !!payload.mandate);
  const treasury = payload.mandate ? { mandate: payload.mandate, spentBeforeTinybars: payload.spentBeforeTinybars } : {};
  const unavailable = roles.reason === 'MODEL_UNAVAILABLE' || roles.reason === 'QUOTA_UNAVAILABLE' ? roles.reason : null;
  const decision = deriveRehearsalDecision(request, initial, final, { traces: roles.traces, replies: roles.replies }, unavailable, payload.mandate, payload.spentBeforeTinybars);
  if (hashJSON({ schema, network, executionAuthority, request, initial, final, ...treasury, ...decision, preflight }) !== digest) {
    throw new Error('Rehearsal decision replay mismatch');
  }
  replaySwapPreflight(final, observedInput(request.accountId, final, decision), decision.augmented, preflight);
  return true;
}
