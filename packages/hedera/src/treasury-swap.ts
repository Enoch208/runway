import { randomUUID } from 'node:crypto';
import { AccountId, TransactionId } from '@hashgraph/sdk';
import { hashJSON } from '../../evidence/hash.ts';
import { prepareApprovalReview } from './approval-review.ts';
import { dedicatedAccount, preflight, MAX_FEE } from './execute.ts';
import { Journal, type Intent, type Attempt } from './journal.ts';
import { abi, address, contractCall, mirror, readTestnetQuote, ROUTER, SWAP_METHOD, SWAP_GAS, TOKEN } from './quote.ts';
import type { RehearsalArtifact } from './rehearsal-protocol.ts';
import { HCS_FEE_CAP, type TreasuryMandate } from './treasury-mandate.ts';

export function exactRequest(artifact: RehearsalArtifact, mandate: TreasuryMandate, nonce = randomUUID()) {
  if (artifact.invoice.classification !== 'OPERATOR_SUPPLIED' || !artifact.mandate ||
      hashJSON(artifact.mandate) !== hashJSON(mandate) || mandate.paused || mandate.accountId !== dedicatedAccount()) throw new Error('MANDATE_MISMATCH');
  const review = prepareApprovalReview(artifact);
  if (review.status !== 'READY_FOR_LOCAL_REVIEW' || !review.terms || !review.reviewDigest) {
    throw new Error('SWAP_BLOCKED: ' + review.blockers.join(', '));
  }
  if (Date.now() >= Date.parse(mandate.dueAt)) throw new Error('Invoice deadline has passed. Review the current obligation.');
  const terms = { schema: 'runway.operator-swap.v1', network: artifact.network, nonce, mandate, reviewDigest: review.reviewDigest,
    swap: review.terms, decisionTopic: mandate.topicId, hcsFeeCapTinybarsPerMessage: String(HCS_FEE_CAP), hcsMessageCount: 2 };
  return { terms, digest: hashJSON(terms) };
}

export type ExactRequest = ReturnType<typeof exactRequest>;

export function assertAssent(request: ExactRequest, typed: string) {
  if (typed !== 'APPROVE ' + request.digest || hashJSON(request.terms) !== request.digest) throw new Error('Exact swap approval was not given.');
  if (Date.now() >= Date.parse(request.terms.swap.expiresAt)) throw new Error('QUOTE_EXPIRED');
}

export function decisionMessage(request: ExactRequest) {
  return JSON.stringify({ v: 1, type: 'RUNWAY_TREASURY_DECISION', network: 'hedera:testnet', treasury: request.terms.mandate.accountId,
    decision: request.digest, replay: request.terms.swap.replayDigest, plan: request.terms.swap.planDigest, policy: request.terms.swap.policyDigest });
}

export type TopicAnchor = { topicId: string; sequenceNumber: number; consensusTimestamp: string; mirrorUrl: string };
export function executionMessage(request: ExactRequest, anchor: TopicAnchor, swap: Attempt) {
  const terms = request.terms.swap;
  const receipt = swap.evidence;
  if (swap.status !== 'RECONCILED' || swap.approvalDigest !== request.digest || swap.account !== terms.accountId ||
      swap.requestId !== request.digest || swap.invoiceId !== request.terms.mandate.invoiceId || swap.data !== terms.calldata ||
      swap.recipient.toLowerCase() !== terms.recipient.toLowerCase() || swap.minOut !== terms.minOutputUnits ||
      swap.inputTinybar !== terms.inputTinybars || anchor.topicId !== request.terms.decisionTopic ||
      !/^\d+\.\d{9}$/.test(anchor.consensusTimestamp) || typeof receipt.consensusTimestamp !== 'string' ||
      !/^\d+\.\d{9}$/.test(receipt.consensusTimestamp) ||
      BigInt(anchor.consensusTimestamp.replace('.', '')) >= BigInt(receipt.consensusTimestamp.replace('.', ''))) throw new Error('Execution does not match the anchored decision.');
  return JSON.stringify({ v: 1, type: 'RUNWAY_TREASURY_EXECUTION', decision: request.digest, decisionSequence: anchor.sequenceNumber,
    tx: swap.mirrorId, outputUnits: receipt.outputUnits, actualFeeTinybar: receipt.actualFeeTinybar, receiptHash: hashJSON(receipt),
    postStateHash: hashJSON({ treasury: swap.account, token: TOKEN, block: receipt.blockNumber, balanceUnits: receipt.tokenBalanceAtEndOfBlock }) });
}

export async function validateTopic(topicId: string, publicKey: string) {
  const t = await mirror<{ topic_id: string; deleted: boolean; custom_fees: { fixed_fees: unknown[] }; fee_schedule_key: unknown; submit_key: { key?: string } | null }>('/topics/' + topicId);
  if (t.topic_id !== topicId || t.deleted !== false || !Array.isArray(t.custom_fees?.fixed_fees) || t.custom_fees.fixed_fees.length ||
      t.fee_schedule_key !== null || (t.submit_key !== null && t.submit_key?.key?.toLowerCase() !== publicKey.toLowerCase())) {
    throw new Error('Use an active testnet topic with no custom fees, no fee schedule key, and a compatible submit key.');
  }
}

/** Read the current deployment and balances, and simulate the already approved bytes at latest. */
export async function checkedIntent(request: ExactRequest, artifact: RehearsalArtifact, publicKey: string, anchorFee: bigint,
  read = { quote: readTestnetQuote, mirror, call: contractCall }) {
  const { swap: t, mandate } = request.terms;
  if (anchorFee < 0n || anchorFee > HCS_FEE_CAP || t.gasLimit !== SWAP_GAS || BigInt(t.maxFeeTinybars) !== MAX_FEE) throw new Error('Execution limits differ from the approved request.');
  const [quote, wallet, tokens, fees] = await Promise.all([
    read.quote(t.inputTinybars), read.mirror<Parameters<typeof preflight>[1]>('/accounts/' + t.accountId),
    read.mirror<{ tokens: Parameters<typeof preflight>[2] }>('/accounts/' + t.accountId + '/tokens?token.id=' + TOKEN),
    read.mirror<{ fees: { transaction_type: string; gas: number }[] }>('/network/fees'),
  ]);
  const treasury = preflight(t.accountId, wallet, tokens.tokens, publicKey, BigInt(t.inputTinybars));
  const gasPrice = fees.fees.find(f => f.transaction_type === 'ContractCall')?.gas;
  const currentBalance = BigInt(treasury.balanceBeforeTinybar);
  if (!Number.isSafeInteger(gasPrice) || !gasPrice || gasPrice < 0 || BigInt(gasPrice) * BigInt(t.gasLimit) > BigInt(t.maxFeeTinybars) ||
      treasury.recipient.toLowerCase() !== t.recipient.toLowerCase() || treasury.tokenBalanceBefore !== artifact.final.snapshot.settlement.balanceUnits ||
      currentBalance !== BigInt(artifact.final.snapshot.native.balanceTinybar!) - anchorFee ||
      currentBalance < BigInt(t.inputTinybars) + BigInt(t.maxFeeTinybars) + BigInt(artifact.policy.minGasTinybars) - anchorFee ||
      quote.poolReserveTinybar !== artifact.final.quote.poolReserveTinybar || quote.poolReserveTokenUnits !== artifact.final.quote.poolReserveTokenUnits ||
      quote.minOutputUnits !== t.minOutputUnits || quote.expectedOutputUnits !== t.simulatedOutputUnits) throw new Error('Live treasury or pool changed. Replan before signing.');
  const raw = await read.call(address(ROUTER), t.calldata, 'latest', { from: t.sender, value: Number(t.inputTinybars), gas: t.gasLimit });
  const [amounts] = abi.decodeFunctionResult(SWAP_METHOD, raw);
  if (amounts.length !== 2 || String(amounts[0]) !== t.inputTinybars || String(amounts[1]) !== t.simulatedOutputUnits) throw new Error('Exact call no longer matches its approved simulation.');
  const tx = TransactionId.generate(AccountId.fromString(t.accountId));
  return { ...treasury, approvalDigest: request.digest, invoiceId: mandate.invoiceId, requestId: request.digest, account: t.accountId, data: t.calldata, inputTinybar: t.inputTinybars,
    requestedMinOut: t.minOutputUnits, minOut: t.minOutputUnits, transactionId: tx.toString(),
    mirrorId: tx.toString().replace('@','-').replace(/\.(\d+)$/, '-$1'), quote: { ...artifact.final.quote, inputTinybar: t.inputTinybars, expectedOutputUnits: t.simulatedOutputUnits, minOutputUnits: t.minOutputUnits } } satisfies Intent;
}

export function checkCurrent(request: ExactRequest, artifact: RehearsalArtifact, mandate: TreasuryMandate, journal: Journal) {
  const own = journal.get(mandate.accountId, request.digest);
  const ownReservation = own?.status === 'PREPARED' && own.approvalDigest === request.digest ? Number(own.inputTinybar) : 0;
  if (exactRequest(artifact, mandate, request.terms.nonce).digest !== request.digest ||
      String(journal.rollingSpend(mandate.accountId) - ownReservation) !== artifact.spentBeforeTinybars) throw new Error('Treasury terms changed. Replan before signing.');
}
