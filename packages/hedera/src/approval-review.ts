import { hashJSON } from '../../evidence/hash.ts';
import { POOL } from './quote.ts';
import { REHEARSAL_MAX_FEE_TINYBARS } from './rehearsal.ts';
import type { RehearsalArtifact, SwapPreflight } from './rehearsal-protocol.ts';
import { verifyRehearsalArtifact } from './rehearsal-replay.ts';
import { isTestnetAccountId } from './snapshot.ts';

export interface ApprovalReviewOptions {
  /** Independent current state, when the caller knows it. Never take these from a public request. */
  latestReplayDigest?: string;
  currentPolicyDigest?: string;
}

export type ReviewBlocker =
  | 'INVALID_REPLAY' | 'PUBLIC_EXAMPLE_ACCOUNT' | 'OPERATOR_ACCOUNT_REQUIRED' | 'OPERATOR_ACCOUNT_MISMATCH'
  | 'NETWORK_MISMATCH' | 'POLICY_PAUSED' | 'POLICY_CHANGED' | 'SUPERSEDED' | 'ROLES_NOT_VALIDATED'
  | 'NO_SELECTED_SWAP' | 'SIMULATION_NOT_PASSED' | 'QUOTE_EXPIRED' | 'OBSERVATION_IN_FUTURE'
  | 'ALREADY_ACKNOWLEDGED' | 'REVIEW_INVALIDATED' | 'REVIEW_NOT_PREPARED' | 'REVIEW_DIGEST_MISMATCH' | 'REVIEW_NONCE_MISMATCH';

const publicExamples = new Set(['0.0.1390', '0.0.3923', POOL]);

const requiredBeforeSigning = [
  'Supply the dedicated testnet treasury account, a real dated obligation, current balances, reservations and the operator’s spending policy.',
  'Replan for that treasury, verify its replay and obtain an HCS consensus anchor for that decision before trading.',
  'Refresh the account, token association, spend, gas reserve and quote, then pass an exact swap simulation within its fee cap and deadline.',
  'Authorize the fresh treasury-bound terms in an isolated signer with a dedicated testnet credential. Local acknowledgment records review only.',
] as const;

function swapTerms(artifact: RehearsalArtifact) {
  const { augmented, final, preflight, policy } = artifact;
  const { call } = preflight;
  if (augmented.selected?.kind !== 'SWAP' || preflight.status !== 'PASSED' || !call) return null;
  // The router truncates the quote expiry to whole seconds. The earlier cutoff governs review.
  return {
    schema: 'runway.testnet-swap-review.v1' as const,
    network: artifact.network,
    accountId: artifact.request.accountId,
    executionAuthority: false as const,
    invoiceClassification: artifact.invoice.classification,
    planDigest: hashJSON(augmented.selected),
    replayDigest: artifact.digest,
    policyVersion: policy.version,
    policyDigest: hashJSON(policy),
    policy: { ...policy },
    blockNumber: final.quote.blockNumber,
    blockHash: final.quote.blockHash,
    sender: call.from,
    recipient: call.recipient,
    routerId: final.quote.routerId,
    router: call.to,
    routerRuntimeSha256: final.quote.routerRuntimeSha256,
    method: call.method,
    inputAsset: 'HBAR' as const,
    tokenId: final.quote.tokenId,
    whbarId: final.quote.whbarId,
    path: [...call.path],
    inputTinybars: call.valueTinybars,
    minOutputUnits: call.minOutputUnits,
    simulatedOutputUnits: preflight.outputUnits!,
    calldata: call.data,
    gasLimit: call.gas,
    maxFeeTinybars: REHEARSAL_MAX_FEE_TINYBARS,
    deadlineSeconds: call.deadlineSeconds,
    quoteExpiresAt: new Date(final.quote.expiresAt).toISOString(),
    expiresAt: new Date(call.deadlineSeconds * 1000).toISOString(),
  };
}

export type ApprovalTerms = NonNullable<ReturnType<typeof swapTerms>>;

export interface ApprovalReview {
  status: 'BLOCKED' | 'READY_FOR_LOCAL_REVIEW';
  executionAuthority: false;
  blockers: ReviewBlocker[];
  replayDigest: string | null;
  accountId: string | null;
  decision: RehearsalArtifact['augmented']['decision'] | null;
  preflightStatus: SwapPreflight['status'] | null;
  terms: ApprovalTerms | null;
  reviewDigest: string | null;
  requiredBeforeSigning: readonly string[];
}

/** Offline public projection. Only the independently configured public account and policy switches are read. */
export function prepareApprovalReview(value: unknown, options: ApprovalReviewOptions = {}): ApprovalReview {
  const review: ApprovalReview = {
    status: 'BLOCKED', executionAuthority: false, blockers: [], replayDigest: null, accountId: null,
    decision: null, preflightStatus: null, terms: null, reviewDigest: null, requiredBeforeSigning,
  };
  try {
    verifyRehearsalArtifact(value);
  } catch {
    review.blockers.push('INVALID_REPLAY');
    return review;
  }

  const artifact = value as RehearsalArtifact;
  const { augmented, roles, policy, preflight, request, final } = artifact;
  const { blockers } = review;
  const account = process.env.RUNWAY_HEDERA_ACCOUNT_ID;
  if (!isTestnetAccountId(account ?? null)) blockers.push('OPERATOR_ACCOUNT_REQUIRED');
  else if (account !== request.accountId) blockers.push('OPERATOR_ACCOUNT_MISMATCH');
  if (publicExamples.has(request.accountId)) blockers.push('PUBLIC_EXAMPLE_ACCOUNT');
  if (process.env.HEDERA_NETWORK && process.env.HEDERA_NETWORK !== 'testnet') blockers.push('NETWORK_MISMATCH');
  const pause = process.env.RUNWAY_HEDERA_REVIEW_PAUSED;
  if (policy.paused || (pause && pause !== 'false' && pause !== '0')) blockers.push('POLICY_PAUSED');
  if (options.currentPolicyDigest !== undefined && options.currentPolicyDigest !== hashJSON(policy)) blockers.push('POLICY_CHANGED');
  if (options.latestReplayDigest !== undefined && options.latestReplayDigest !== artifact.digest) blockers.push('SUPERSEDED');
  if (roles.status !== 'AI_EVALUATED' || !roles.applied || roles.reason !== 'VALIDATED') blockers.push('ROLES_NOT_VALIDATED');
  if (augmented.decision !== 'SWAP' || augmented.selected?.kind !== 'SWAP' || !augmented.selected.feasible) blockers.push('NO_SELECTED_SWAP');
  if (preflight.status !== 'PASSED' || !preflight.call) blockers.push('SIMULATION_NOT_PASSED');

  const now = Date.now();
  const expiry = Math.floor(Date.parse(final.quote.expiresAt) / 1000) * 1000;
  if (now >= expiry) blockers.push('QUOTE_EXPIRED');
  if (now < Date.parse(preflight.checkedAt) || now < Date.parse(final.quote.observedAt)) blockers.push('OBSERVATION_IN_FUTURE');

  const terms = swapTerms(artifact);
  return {
    ...review, status: blockers.length ? 'BLOCKED' : 'READY_FOR_LOCAL_REVIEW',
    replayDigest: artifact.digest, accountId: request.accountId, decision: augmented.decision, preflightStatus: preflight.status,
    terms, reviewDigest: terms ? hashJSON(terms) : null,
  };
}
