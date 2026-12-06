import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { hashJSON } from '../packages/evidence/hash.ts';
import { prepareApprovalReview } from '../packages/hedera/src/approval-review.ts';
import { readSwapOutcome } from '../packages/hedera/src/swap-receipt.ts';
import { verifyRehearsalArtifact } from '../packages/hedera/src/rehearsal-replay.ts';
import { mirror, routerOutputAtBlock } from '../packages/hedera/src/quote.ts';
import { settlementBalanceAtBlock } from '../packages/hedera/src/snapshot.ts';
import { locateMessage } from '../packages/hedera/src/treasury-consensus.ts';
import { decisionMessage, executionMessage } from '../packages/hedera/src/treasury-swap.ts';

const file = name => readFile(new URL(name, import.meta.url));
const archiveName = 'settled-treasury-swap.json';
const [bytes, index] = await Promise.all([file(archiveName), file('manifest.json')]);
const manifest = JSON.parse(index);
const { request, approval, proof, artifact } = JSON.parse(bytes);
const entry = manifest.confirmedDefiTransactions.find(item => item.artifact === archiveName);
assert.ok(entry, 'Missing manifest entry for the recorded swap');
assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.artifactSha256, 'Archive checksum mismatch');

// Reconstruct the choice and calldata using the observations recorded with the original quote.
const review = prepareApprovalReview(artifact);
const { swap, mandate, decisionTopic } = request.terms;
assert.deepEqual(review.terms, swap, 'Replayed swap differs from the approved terms');
assert.equal(review.reviewDigest, request.terms.reviewDigest);
assert.deepEqual(artifact.mandate, mandate);
assert.equal(hashJSON(request.terms), request.digest);
assert.deepEqual(approval, { status: 'APPROVED', decisionDigest: request.digest });
assert.equal(request.digest, entry.decisionDigest);
assert.equal(artifact.digest, entry.replayDigest);
assert.equal(proof.transactionId, entry.transactionId);
assert.ok(entry.transactionId.startsWith(swap.accountId + '@'), 'Swap payer differs from the approved treasury');
console.log('Replayed the agent decision and matched the recorded operator approval.');

const intent = {
  account: swap.accountId, recipient: swap.recipient, data: swap.calldata,
  inputTinybar: swap.inputTinybars, minOut: swap.minOutputUnits,
  tokenBalanceBefore: artifact.final.snapshot.settlement.balanceUnits,
  mirrorId: entry.transactionId.replace('@', '-').replace(/\.(\d+)$/, '-$1'),
};

async function verifyAnchor(entries, archived, message) {
  const entry = entries.find(item => item.decisionDigest === request.digest);
  assert.ok(entry, 'Missing HCS commitment in the manifest');
  const { decisionDigest, ...position } = entry;
  const observed = await locateMessage(swap.accountId, decisionTopic, position.transactionId, message);
  assert.deepEqual(observed, position, 'Public HCS position differs from the manifest');
  assert.deepEqual(observed, archived, 'Public HCS position differs from the archive');
  return observed;
}

const [decision, outcome] = await Promise.all([
  verifyAnchor(manifest.decisionCommitments, proof.decisionAnchor, decisionMessage(request)),
  readSwapOutcome(intent),
]);
assert.equal(outcome?.status, 'RECONCILED', 'Could not confirm the swap on Hedera testnet');
assert.deepEqual(outcome.evidence, proof.settlement, 'Public settlement differs from the archive');
assert.equal(outcome.evidence.blockNumber, entry.block);
assert.ok(BigInt(outcome.evidence.actualFeeTinybar) <= BigInt(swap.maxFeeTinybars), 'Swap fee exceeds the approved cap');

const message = executionMessage(request, decision, {
  ...intent, ...outcome, requestId: request.digest, approvalDigest: request.digest, invoiceId: mandate.invoiceId,
});
const execution = await verifyAnchor(manifest.executionCommitments, proof.executionAnchor, message);
const nanos = timestamp => BigInt(timestamp.replace('.', ''));
assert.ok(nanos(outcome.evidence.consensusTimestamp) < nanos(execution.consensusTimestamp), 'Execution commitment preceded settlement');
console.log(`HCS #${decision.sequenceNumber} → swap at block ${entry.block} → HCS #${execution.sequenceNumber} on topic ${decisionTopic}.`);
console.log(`Verified ${swap.inputTinybars} tinybars in and ${outcome.evidence.outputUnits} test USDC atomic units credited to ${swap.accountId}.`);
console.log(outcome.evidence.explorer);

for (const filename of ['post-settlement-rehearsal.json', 'capped-invoice-rehearsal.json']) {
  const raw = await file(filename);
  const observation = manifest.readOnlyObservations.find(item => item.artifact === filename);
  assert.ok(observation, 'Missing rehearsal in manifest');
  assert.equal(createHash('sha256').update(raw).digest('hex'), observation.artifactSha256);
  const rehearsal = JSON.parse(raw);
  verifyRehearsalArtifact(rehearsal, observation.replayDigest);
  const { quote, snapshot } = rehearsal.final;
  assert.equal(rehearsal.request.accountId, swap.accountId);
  assert.equal(snapshot.evmAddress.toLowerCase(), swap.recipient.toLowerCase());
  assert.ok(quote.blockNumber > outcome.evidence.blockNumber);
  if (filename === 'post-settlement-rehearsal.json') assert.deepEqual(rehearsal.mandate, mandate);
  const [block, balance, quoted] = await Promise.all([
    mirror('/blocks/' + quote.blockNumber),
    settlementBalanceAtBlock(snapshot.evmAddress, '0x' + quote.blockNumber.toString(16)),
    routerOutputAtBlock(BigInt(quote.inputTinybar), quote.blockNumber),
  ]);
  assert.equal(block.hash, quote.blockHash);
  assert.equal(balance, snapshot.settlement.balanceUnits);
  assert.equal(quoted.toString(), quote.expectedOutputUnits);
  console.log(`Replayed ${rehearsal.augmented.decision} at block ${block.number} · ${rehearsal.roles.status} · verified balance and router quote.`);
}
