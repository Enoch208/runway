import { parseChallenge, parseProposal, applyContributions, roleContext } from '../../agents/evaluate.ts';
import { verifyProof } from '../../agents/adversary-protocol.ts';
import { units } from '../../domain/index.ts';
import { hashJSON } from '../../evidence/hash.ts';
import { planObservedRehearsal } from '../../optimizer/index.ts';
import { expectedSwapOutput } from '../../simulator/index.ts';
import { isoTime } from './block.ts';
import {
  checkFresh, FACTORY, MAX_INPUT, minimumTestnetOutput, MIRROR, POOL, POOL_ADDRESS,
  QUOTE_TTL, ROUTER, ROUTER_CODE_HASH, TOKEN, WHBAR,
} from './quote.ts';
import { HCS_FEE_CAP, parseMandate, type TreasuryMandate } from './treasury-mandate.ts';
import { illustrativeInvoice, projection, rehearsalPolicy, snapshotIssues } from './rehearsal.ts';
import type { RehearsalArtifact, RehearsalObservation, RehearsalRequest } from './rehearsal-protocol.ts';
import { isTestnetAccountId, RELAY } from './snapshot.ts';

export function parseRehearsalRequest(value: unknown, operator = false): RehearsalRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !['accountId', 'deadline', 'maxTradeTinybars'].includes(key))) throw new Error('INVALID_REQUEST');
  const req = value as RehearsalRequest;
  if (typeof req.accountId !== 'string' || !isTestnetAccountId(req.accountId) ||
      !(operator ? req.deadline === 'operator' : ['tomorrow', 'nextWeek'].includes(req.deadline))) throw new Error('INVALID_REQUEST');
  if ('maxTradeTinybars' in req && units(req.maxTradeTinybars, 'trade cap') > MAX_INPUT) throw new Error('INVALID_TRADE_LIMIT');
  return req;
}

export function rehearsalTerms(request: RehearsalRequest, { snapshot, quote }: RehearsalObservation, mandate?: TreasuryMandate, spentBeforeTinybars?: string) {
  if (mandate) {
    parseMandate(mandate);
    if (request.accountId !== mandate.accountId || request.maxTradeTinybars !== mandate.maxTradeTinybars || spentBeforeTinybars === undefined) throw new Error('MANDATE_MISMATCH');
    const spent = units(spentBeforeTinybars, 'rolling spend');
    const policy = { ...rehearsalPolicy, version: 'testnet-treasury-v1', paused: mandate.paused, maxTradeTinybars: mandate.maxTradeTinybars,
      minGasTinybars: String(BigInt(rehearsalPolicy.minGasTinybars) + BigInt(mandate.reservedTinybars) + 2n * HCS_FEE_CAP),
      minSettlementReserve: mandate.reservedUsdcUnits, spentTodayTinybars: String(spent) };
    const invoice = { classification: 'OPERATOR_SUPPLIED' as const, label: mandate.invoiceId, amountUnits: mandate.invoiceUnits, sizing: 'Dated test USDC obligation supplied by the treasury operator.' };
    return { invoice, dueAt: mandate.dueAt, policy };
  }
  if (spentBeforeTinybars !== undefined) throw new Error('MANDATE_MISMATCH');
  const days = request.deadline === 'tomorrow' ? 1 : 7;
  const dueAt = new Date(Date.parse(quote.observedAt) + days * 86_400_000).toISOString();
  const policy = { ...rehearsalPolicy, maxTradeTinybars: request.maxTradeTinybars ?? rehearsalPolicy.maxTradeTinybars };
  return { invoice: illustrativeInvoice(snapshot, quote), dueAt, policy };
}

export function observedInput(
  accountId: string, { snapshot, quote }: RehearsalObservation, terms: ReturnType<typeof rehearsalTerms>,
) {
  if (snapshotIssues(snapshot).size || snapshot.kind !== 'READ_ONLY_SNAPSHOT' || snapshot.network !== 'hedera:testnet' ||
      snapshot.accountId !== accountId || !/^0x[\da-f]{40}$/i.test(snapshot.evmAddress) ||
      snapshot.native.decimals !== 8 || snapshot.settlement.tokenId !== TOKEN || snapshot.settlement.decimals !== 6 ||
      quote.kind !== 'READ_ONLY_QUOTE' || quote.network !== 'hedera:testnet' || quote.tokenId !== TOKEN || quote.tokenDecimals !== 6 ||
      quote.routerId !== ROUTER || quote.routerRuntimeSha256 !== ROUTER_CODE_HASH || quote.factoryId !== FACTORY ||
      quote.whbarId !== WHBAR || quote.poolId !== POOL || quote.poolEvmAddress !== POOL_ADDRESS ||
      quote.tokenSymbol !== 'USDC' || quote.protocol !== 'SaucerSwap V1' || quote.sourceUrl !== MIRROR + '/contracts/call' ||
      !Number.isSafeInteger(quote.blockNumber) || quote.blockNumber < 0 || quote.blockNumber !== snapshot.blockNumber ||
      !/^0x[\da-f]{96}$/i.test(quote.blockHash) || quote.blockHash !== snapshot.blockHash ||
      quote.observedAt !== isoTime(snapshot.blockSource.consensusTimestamp) || quote.observedAt !== snapshot.blockSource.observedAt ||
      Date.parse(quote.expiresAt) !== Date.parse(quote.observedAt) + QUOTE_TTL) throw new Error('OBSERVATION_MISMATCH');
  const accountUrl = MIRROR + '/accounts/' + accountId;
  const associationTime = Date.parse(snapshot.settlement.associationCreatedAt ?? '');
  if (snapshot.accountSource.url !== accountUrl + '?transactions=false' || snapshot.accountSource.reason !== null ||
      snapshot.settlement.associationSource.url !== accountUrl + '/tokens?token.id=' + TOKEN || snapshot.settlement.associationSource.reason !== null ||
      !Number.isFinite(associationTime) || associationTime > Date.parse(quote.observedAt) ||
      snapshot.native.source.url !== RELAY || snapshot.settlement.source.url !== quote.sourceUrl ||
      snapshot.blockSource.url !== MIRROR + '/blocks?limit=1&order=desc') throw new Error('OBSERVATION_MISMATCH');
  for (const source of [snapshot.blockSource, snapshot.native.source, snapshot.settlement.source]) {
    if (source.reason !== null || source.network !== 'hedera:testnet' || source.freshness !== 'FRESH' ||
        source.consensusTimestamp !== snapshot.blockSource.consensusTimestamp || source.observedAt !== quote.observedAt) {
      throw new Error('OBSERVATION_MISMATCH');
    }
    checkFresh(quote.observedAt, Date.parse(source.receivedAt));
  }
  checkFresh(quote.observedAt, Date.parse(quote.receivedAt));
  const input = projection(snapshot, quote, terms.invoice, terms.dueAt, terms.policy);
  const expected = expectedSwapOutput(input, MAX_INPUT);
  if (quote.inputTinybar !== String(MAX_INPUT) || expected <= 0n || String(expected) !== quote.expectedOutputUnits ||
      String(minimumTestnetOutput(expected)) !== quote.minOutputUnits) throw new Error('POOL_MODEL_MISMATCH');
  return input;
}

type RoleEvidence = Pick<RehearsalArtifact['roles'], 'traces' | 'replies'>;
export type NoProvider = 'MODEL_UNAVAILABLE' | 'QUOTA_UNAVAILABLE';

// Observation time and the timestamp of a zero payment do not affect the economics.
// Open obligations in the horizon, reserves, balances, limits and the baseline still must agree.
function economics(context: ReturnType<typeof roleContext>) {
  const { observedAt, stresses, ...rest } = context;
  return hashJSON({ ...rest, stresses: stresses.map(s => s.extraPayment === '0' ? { ...s, extraDueAt: null } : s) });
}

export function deriveRehearsalDecision(
  request: RehearsalRequest, initial: RehearsalObservation, final: RehearsalObservation,
  evidence: RoleEvidence, noProvider: NoProvider | null, mandate?: TreasuryMandate, spentBeforeTinybars?: string,
) {
  const terms = rehearsalTerms(request, initial, mandate, spentBeforeTinybars);
  const original = observedInput(request.accountId, initial, terms);
  const current = observedInput(request.accountId, final, terms);
  if (final.quote.blockNumber < initial.quote.blockNumber || Date.parse(final.quote.observedAt) < Date.parse(initial.quote.observedAt) ||
      (final.quote.blockNumber === initial.quote.blockNumber && (final.quote.blockHash !== initial.quote.blockHash ||
        hashJSON(original) !== hashJSON(current) || final.snapshot.evmAddress !== initial.snapshot.evmAddress))) {
    throw new Error('REFRESH_BLOCK_MISMATCH');
  }
  const baseline = planObservedRehearsal(current);
  const initialContext = roleContext(original, planObservedRehearsal(original));
  const finalContext = roleContext(current, baseline);
  const { traces, replies } = evidence;
  if (traces.length !== 2 || traces[0].role !== 'Strategist' || traces[1].role !== 'Adversary') throw new Error('ROLE_TRACE_MISMATCH');

  const proposal = traces[0].status === 'OK' ? parseProposal(original, replies.strategist) : null;
  const challenge = traces[1].status === 'OK' ? parseChallenge(original, initialContext.obligations, replies.adversary) : null;
  const contexts = [initialContext, { ...initialContext, strategistAmounts: proposal?.value ?? [] }];
  for (const [index, trace] of traces.entries()) {
    const reply = index === 0 ? replies.strategist : replies.adversary;
    if (!['OK', 'INVALID', 'UNAVAILABLE'].includes(trace.status) || trace.version !== 'roles-v1' ||
        !Number.isSafeInteger(trace.latencyMs) || trace.latencyMs < 0 || trace.inputHash !== hashJSON(contexts[index]) ||
        (trace.status === 'OK' ? trace.outputHash !== hashJSON(reply) || !trace.model ||
        trace.summary !== (index === 0 ? proposal : challenge)?.summary : reply !== null) ||
        (trace.status === 'UNAVAILABLE' && trace.outputHash !== null) ||
        (noProvider && (trace.status !== 'UNAVAILABLE' || trace.model !== null))) throw new Error('ROLE_TRACE_MISMATCH');
    if (trace.ensProof) {
      if (index !== 1 || trace.status !== 'OK') throw new Error('ROLE_PROOF_MISMATCH');
      verifyProof(trace.ensProof, trace.inputHash, trace.model!, trace.outputHash!);
    }
  }
  const valid = proposal !== null && challenge !== null;
  const changed = initial.snapshot.evmAddress !== final.snapshot.evmAddress || economics(initialContext) !== economics(finalContext);
  const applied = valid && !changed;
  const reason = noProvider ?? (!valid ? 'ROLE_FAILURE' : changed ? 'INPUTS_CHANGED' : 'VALIDATED');
  const analysis = applyContributions(current, baseline, applied ? proposal.value : [],
    applied ? parseChallenge(current, finalContext.obligations, replies.adversary).value : null, planObservedRehearsal);
  const roles: RehearsalArtifact['roles'] = {
    ...evidence, status: applied ? 'AI_EVALUATED' : 'DEGRADED', applied, reason,
    candidateInputsTinybars: analysis.candidateInputsTinybars, ...analysis.contribution,
  };
  return { ...terms, baseline, augmented: analysis.result, roles };
}
