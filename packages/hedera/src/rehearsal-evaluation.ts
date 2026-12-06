import { evaluateObservedRoles } from '../../agents/evaluate.ts';
import type { RoleProvider } from '../../agents/provider.ts';
import { hashJSON } from '../../evidence/hash.ts';
import { checkFresh } from './quote.ts';
import { readRehearsalObservations } from './rehearsal.ts';
import { deriveRehearsalDecision, observedInput, parseRehearsalRequest, rehearsalTerms, type NoProvider } from './rehearsal-decision.ts';
import { readSwapPreflight } from './rehearsal-preflight.ts';
import type { TreasuryMandate } from './treasury-mandate.ts';
import type { RehearsalArtifact, RehearsalObservation, RehearsalRequest, RehearsalResponse } from './rehearsal-protocol.ts';

type Reservation = { provider: RoleProvider; reason: null } | { provider: null; reason: NoProvider };
const readers = { observe: readRehearsalObservations, preflight: readSwapPreflight };

export async function evaluateTestnetRehearsal(
  request: RehearsalRequest, reserve: () => Reservation, read = readers, treasury?: { mandate: TreasuryMandate; spentBeforeTinybars: string },
): Promise<RehearsalResponse> {
  parseRehearsalRequest(request, !!treasury);
  const unavailable = (reasons: string[]) => ({ status: 'UNAVAILABLE', executionAuthority: false, reasons }) as const;
  try {
    const first = await read.observe(request.accountId);
    if (first.status === 'UNAVAILABLE') return unavailable(first.reasons);
    const initial: RehearsalObservation = { snapshot: first.snapshot, quote: first.quote };
    const terms = rehearsalTerms(request, initial, treasury?.mandate, treasury?.spentBeforeTinybars);
    const roleInput = observedInput(request.accountId, initial, terms);
    checkFresh(initial.quote.observedAt);
    const { provider, reason } = reserve();
    const { traces, replies } = await evaluateObservedRoles(roleInput, provider);

    // A role call may outlive the quote. Keep the original invoice, absolute deadline and policy.
    let final = initial;
    if (provider) {
      const refresh = await read.observe(request.accountId);
      if (refresh.status === 'UNAVAILABLE') return unavailable(['REFRESH_UNAVAILABLE', ...refresh.reasons]);
      final = { snapshot: refresh.snapshot, quote: refresh.quote };
    }
    checkFresh(final.quote.observedAt);
    const decision = deriveRehearsalDecision(request, initial, final, { traces, replies }, reason, treasury?.mandate, treasury?.spentBeforeTinybars);
    const input = observedInput(request.accountId, final, terms);
    const preflight = await read.preflight(final, input, decision.augmented);
    const payload: Omit<RehearsalArtifact, 'digest'> = {
      schema: 'runway.testnet-rehearsal.v1', network: 'hedera:testnet', executionAuthority: false,
      request, initial, final, ...treasury, ...decision, preflight,
    };
    return { status: 'READY', artifact: { ...payload, digest: hashJSON(payload) } };
  } catch (error) {
    const code = error instanceof Error && ['QUOTE_EXPIRED', 'POOL_MODEL_MISMATCH', 'REFRESH_BLOCK_MISMATCH',
      'OBSERVATION_MISMATCH', 'INVALID_PREFLIGHT_TIME'].includes(error.message) ? error.message : 'REHEARSAL_UNAVAILABLE';
    return unavailable([code]);
  }
}
