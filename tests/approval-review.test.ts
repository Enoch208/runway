import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hashJSON } from '../packages/evidence/hash.ts';
import { prepareApprovalReview } from '../packages/hedera/src/approval-review.ts';
import { LocalReviewStore, type LocalReview } from '../packages/hedera/src/approval-store.ts';
import { abi, address, MIRROR, POOL, ROUTER, TOKEN, WHBAR } from '../packages/hedera/src/quote.ts';
import { evaluateTestnetRehearsal } from '../packages/hedera/src/rehearsal-evaluation.ts';
import { assessSwapPreflight } from '../packages/hedera/src/rehearsal-preflight.ts';
import type { RehearsalArtifact } from '../packages/hedera/src/rehearsal-protocol.ts';
import { Journal, type Attempt } from '../packages/hedera/src/journal.ts';
import { parseMandate, type TreasuryMandate } from '../packages/hedera/src/treasury-mandate.ts';
import { parseRehearsalRequest } from '../packages/hedera/src/rehearsal-decision.ts';
import { exactRequest, assertAssent, checkedIntent, checkCurrent, decisionMessage, executionMessage } from '../packages/hedera/src/treasury-swap.ts';
import { expectedSwapOutput } from '../packages/simulator/index.ts';

const capture: RehearsalArtifact = JSON.parse(readFileSync(new URL('../evidence/testnet-agent-rehearsal.json', import.meta.url), 'utf8'));
const account = '0.0.888111';
const alias = '0x00000000000000112233445566778899aabbccdd';
const start = Date.parse(capture.preflight.checkedAt);

function setup(t: TestContext) {
  let now = start;
  t.mock.method(Date, 'now', () => now);
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network access'); });
  t.after(() => assert.equal(fetch.mock.callCount(), 0));
  for (const [key, replacement] of Object.entries({
    RUNWAY_HEDERA_ACCOUNT_ID: account, HEDERA_NETWORK: 'testnet', RUNWAY_HEDERA_REVIEW_PAUSED: 'false',
  })) {
    const previous = process.env[key];
    process.env[key] = replacement;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const build = async (options: {
    mandate?: TreasuryMandate; id?: string; cap?: string; nextWeek?: boolean; degraded?: boolean; changed?: boolean; reject?: boolean;
  } = {}) => {
    const id = options.id ?? account;
    const request = { accountId: id, deadline: options.mandate ? 'operator' as const : options.nextWeek ? 'nextWeek' as const : 'tomorrow' as const, maxTradeTinybars: options.cap ?? '10000000' };
    const observations = [capture.initial, capture.final].map(observation => {
      const { snapshot, quote } = structuredClone(observation);
      snapshot.accountId = id;
      snapshot.evmAddress = alias;
      snapshot.accountSource.url = MIRROR + '/accounts/' + id + '?transactions=false';
      snapshot.settlement.associationSource.url = MIRROR + '/accounts/' + id + '/tokens?token.id=' + TOKEN;
      return { status: 'READY' as const, kind: 'READ_ONLY_REHEARSAL' as const, network: 'hedera:testnet' as const,
        executionAuthority: false as const, accountId: id, snapshot, quote };
    });
    if (options.changed) observations[1].snapshot.native.balanceTinybar = (BigInt(observations[1].snapshot.native.balanceTinybar!) + 1n).toString();
    const result = await evaluateTestnetRehearsal(request, () => options.degraded ? { provider: null, reason: 'MODEL_UNAVAILABLE' } : {
      reason: null, provider: { model: 'local-test', ask: async role => ({
        model: 'local-test', value: role === 'Strategist' ? { amounts: [], reason: 'COST' } :
          { obligationIndex: 0, extraBps: 0, reason: 'BASE_SUFFICIENT' },
      }) },
    }, {
      observe: async () => observations.shift()!,
      preflight: async (final, input, plan) => {
        const checkedAt = new Date(now).toISOString();
        const evidence = { checkedAt, callStartedAt: null, routerExpectedOutputUnits: null, returnData: null, mirrorError: null };
        if (plan.selected?.kind !== 'SWAP') return assessSwapPreflight(final, input, plan, evidence);
        const size = plan.selected.inputTinybars;
        const output = expectedSwapOutput(input, BigInt(size)).toString();
        return assessSwapPreflight(final, input, plan, { ...evidence, callStartedAt: checkedAt, routerExpectedOutputUnits: output,
          returnData: options.reject ? '0x00' : abi.encodeFunctionResult('swapExactETHForTokens', [[size, output]]) });
      },
    }, options.mandate ? { mandate: options.mandate, spentBeforeTinybars: '0' } : undefined);
    assert.equal(result.status, 'READY', JSON.stringify(result.status === 'UNAVAILABLE' && result.reasons));
    return result.artifact;
  };
  return { build, setTime: (ms: number) => { now = ms; } };
}

test('public review verifies replay and binds the selected plan, policy and exact simulated terms', async t => {
  const f = setup(t);
  const artifact = await f.build();
  const review = prepareApprovalReview(artifact);
  assert.equal(review.status, 'READY_FOR_LOCAL_REVIEW');
  assert.equal(review.executionAuthority, false);
  const terms = review.terms!;
  const call = artifact.preflight.call!;
  assert.deepEqual(terms, {
    schema: 'runway.testnet-swap-review.v1', network: 'hedera:testnet', executionAuthority: false, accountId: account,
    invoiceClassification: 'ILLUSTRATIVE', replayDigest: artifact.digest, planDigest: hashJSON(artifact.augmented.selected),
    policyVersion: artifact.policy.version, policyDigest: hashJSON(artifact.policy), policy: artifact.policy,
    blockNumber: artifact.final.quote.blockNumber, blockHash: artifact.final.quote.blockHash,
    sender: alias, recipient: alias, routerId: ROUTER, router: address(ROUTER), routerRuntimeSha256: artifact.final.quote.routerRuntimeSha256,
    method: 'swapExactETHForTokens', inputAsset: 'HBAR', whbarId: WHBAR, tokenId: TOKEN, path: [address(WHBAR), address(TOKEN)],
    inputTinybars: artifact.augmented.selected!.inputTinybars, minOutputUnits: call.minOutputUnits, simulatedOutputUnits: artifact.preflight.outputUnits,
    calldata: call.data, gasLimit: 350000, maxFeeTinybars: '200000000', deadlineSeconds: call.deadlineSeconds,
    quoteExpiresAt: artifact.final.quote.expiresAt, expiresAt: new Date(call.deadlineSeconds * 1000).toISOString(),
  });
  assert.equal(review.reviewDigest, hashJSON(terms));
  assert.deepEqual(prepareApprovalReview(JSON.parse(JSON.stringify(artifact))), review);
  assert.ok(review.requiredBeforeSigning.some(text => text.includes('HCS')));
  assert.ok(review.requiredBeforeSigning.some(text => text.includes('obligation')));
  assert.equal('nonce' in review, false);
  assert.equal('roles' in review, false);

  for (const edit of [
    (a: RehearsalArtifact) => { a.preflight.call!.minOutputUnits = '1'; },
    (a: RehearsalArtifact) => { a.preflight.call!.recipient = address(account); },
    (a: RehearsalArtifact) => { a.policy.paused = true; },
    (a: RehearsalArtifact) => { a.roles.applied = false; },
  ]) {
    const changed = structuredClone(artifact);
    edit(changed);
    const { digest, ...payload } = changed;
    changed.digest = hashJSON(payload);
    const bad = prepareApprovalReview(changed);
    assert.equal(bad.status, 'BLOCKED');
    assert.deepEqual(bad.blockers, ['INVALID_REPLAY']);
    assert.equal(bad.terms, null);
    assert.equal(bad.reviewDigest, null);
  }
  assert.deepEqual(prepareApprovalReview(null).blockers, ['INVALID_REPLAY']);
});

test('demonstration accounts, account pin, pause, network, current terms and both deadline boundaries fail closed', async t => {
  const f = setup(t);
  const artifact = await f.build();
  for (const id of [capture.request.accountId, '0.0.3923', POOL]) {
    process.env.RUNWAY_HEDERA_ACCOUNT_ID = id;
    const demo = prepareApprovalReview(id === capture.request.accountId ? capture : await f.build({ id }));
    assert.ok(demo.blockers.includes('PUBLIC_EXAMPLE_ACCOUNT'));
    assert.ok(demo.terms);
    assert.equal(demo.executionAuthority, false);
  }
  assert.ok(prepareApprovalReview(artifact).blockers.includes('OPERATOR_ACCOUNT_MISMATCH'));
  delete process.env.RUNWAY_HEDERA_ACCOUNT_ID;
  assert.ok(prepareApprovalReview(artifact).blockers.includes('OPERATOR_ACCOUNT_REQUIRED'));
  process.env.RUNWAY_HEDERA_ACCOUNT_ID = account;
  process.env.RUNWAY_HEDERA_REVIEW_PAUSED = 'true';
  process.env.HEDERA_NETWORK = 'mainnet';
  const blocked = prepareApprovalReview(artifact, { currentPolicyDigest: 'a'.repeat(64), latestReplayDigest: 'b'.repeat(64) });
  assert.deepEqual(new Set(blocked.blockers), new Set(['POLICY_CHANGED', 'SUPERSEDED', 'POLICY_PAUSED', 'NETWORK_MISMATCH']));
  process.env.RUNWAY_HEDERA_REVIEW_PAUSED = 'false';
  process.env.HEDERA_NETWORK = 'testnet';
  f.setTime(start - 1);
  assert.ok(prepareApprovalReview(artifact).blockers.includes('OBSERVATION_IN_FUTURE'));
  const end = artifact.preflight.call!.deadlineSeconds * 1000;
  f.setTime(end - 1);
  assert.equal(prepareApprovalReview(artifact).status, 'READY_FOR_LOCAL_REVIEW');
  f.setTime(end);
  assert.deepEqual(prepareApprovalReview(artifact).blockers, ['QUOTE_EXPIRED']);
  assert.ok(end < Date.parse(artifact.final.quote.expiresAt));
});

test('degraded and discarded roles, rejected exact calls, holds and escalations are visible', async t => {
  const f = setup(t);
  for (const [options, reason] of [
    [{ degraded: true }, 'ROLES_NOT_VALIDATED'], [{ changed: true }, 'ROLES_NOT_VALIDATED'],
    [{ reject: true }, 'SIMULATION_NOT_PASSED'], [{ nextWeek: true }, 'NO_SELECTED_SWAP'],
    [{ cap: '0' }, 'NO_SELECTED_SWAP'],
  ] as const) {
    const result = prepareApprovalReview(await f.build(options));
    assert.equal(result.status, 'BLOCKED');
    assert.ok(result.blockers.includes(reason));
    assert.equal(result.executionAuthority, false);
    if (reason === 'NO_SELECTED_SWAP') assert.equal(result.decision, 'nextWeek' in options ? 'NOOP' : 'ESCALATE');
  }
});

test('local store permits only the current terms and one matching nonce across independent handles', async t => {
  const f = setup(t);
  const first = await f.build();
  f.setTime(start + 1);
  const second = await f.build({ cap: '9999999' });
  const path = mkdtempSync(join(tmpdir(), 'runway-review-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const store = new LocalReviewStore(join(path, 'state.sqlite'));
  const other = new LocalReviewStore(join(path, 'state.sqlite'));
  try {
    const original = store.prepare(first);
    assert.equal(original.status, 'PENDING_LOCAL_REVIEW');
    assert.ok(original.nonce);
    assert.deepEqual(other.prepare(first), original);
    assert.ok(other.acknowledge(second, original.review.reviewDigest!, original.nonce).review.blockers.includes('REVIEW_NOT_PREPARED'));
    const replacement = other.prepare(second);
    assert.notEqual(replacement.review.reviewDigest, original.review.reviewDigest);
    assert.notEqual(replacement.nonce, original.nonce);
    assert.ok(store.prepare(first).review.blockers.includes('SUPERSEDED'));
    assert.ok(store.acknowledge(first, original.review.reviewDigest!, original.nonce).review.blockers.includes('SUPERSEDED'));
    assert.ok(store.acknowledge(second, first.digest, replacement.nonce!).review.blockers.includes('REVIEW_DIGEST_MISMATCH'));
    assert.ok(store.acknowledge(second, replacement.review.reviewDigest!, original.nonce).review.blockers.includes('REVIEW_NONCE_MISMATCH'));
    const ok = store.acknowledge(second, replacement.review.reviewDigest!, replacement.nonce!);
    assert.equal(ok.status, 'ACKNOWLEDGED_LOCALLY');
    assert.equal(ok.executionAuthority, false);
    assert.equal(ok.acknowledgedAt, new Date(start + 1).toISOString());
    assert.deepEqual(other.acknowledge(second, replacement.review.reviewDigest!, replacement.nonce!).review.blockers, ['ALREADY_ACKNOWLEDGED']);
    assert.equal(other.prepare(second).nonce, null);
  } finally {
    store.close();
    other.close();
  }
});

test('a newer hold supersedes pending swaps and an observed pause invalidates the nonce', async t => {
  const f = setup(t);
  const swap = await f.build();
  f.setTime(start + 1);
  const hold = await f.build({ nextWeek: true });
  const store = new LocalReviewStore(':memory:');
  try {
    const pending = store.prepare(swap);
    assert.ok(pending.nonce);
    process.env.RUNWAY_HEDERA_REVIEW_PAUSED = 'true';
    assert.ok(store.acknowledge(swap, pending.review.reviewDigest!, pending.nonce).review.blockers.includes('POLICY_PAUSED'));
    process.env.RUNWAY_HEDERA_REVIEW_PAUSED = 'false';
    assert.ok(store.acknowledge(swap, pending.review.reviewDigest!, pending.nonce).review.blockers.includes('REVIEW_INVALIDATED'));
    const rejected = store.prepare(hold);
    assert.equal(rejected.status, 'BLOCKED');
    assert.equal(rejected.nonce, null);
    assert.ok(store.prepare(swap).review.blockers.includes('SUPERSEDED'));
  } finally { store.close(); }
});

test('local acknowledgment rechecks expiry and the independent account pin', async t => {
  const f = setup(t);
  const swap = await f.build();
  const store = new LocalReviewStore(':memory:');
  try {
    const pending = store.prepare(swap);
    process.env.RUNWAY_HEDERA_ACCOUNT_ID = capture.request.accountId;
    assert.ok(store.acknowledge(swap, pending.review.reviewDigest!, pending.nonce!).review.blockers.includes('OPERATOR_ACCOUNT_MISMATCH'));
    process.env.RUNWAY_HEDERA_ACCOUNT_ID = account;
    f.setTime(swap.preflight.call!.deadlineSeconds * 1000);
    assert.ok(store.acknowledge(swap, pending.review.reviewDigest!, pending.nonce!).review.blockers.includes('QUOTE_EXPIRED'));
  } finally { store.close(); }
});

test('operator CLI accepts exactly one of two concurrent acknowledgments across processes without credentials', async t => {
  const f = setup(t);
  const artifact = await f.build();
  const dir = mkdtempSync(join(tmpdir(), 'runway-review-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filename = join(dir, 'replay.json');
  writeFileSync(filename, JSON.stringify(artifact));
  const entrypoint = fileURLToPath(new URL('../packages/hedera/src/approval-cli.ts', import.meta.url));
  const run = (command: string, ...args: string[]) => new Promise<{ code: number; result: LocalReview }>((resolve, reject) => {
    execFile(process.execPath, ['--import=data:text/javascript,Date.now%3D()%3D%3E' + start,
      entrypoint, command, filename, ...args], {
      encoding: 'utf8', env: { RUNWAY_HEDERA_STATE_DIR: dir, RUNWAY_HEDERA_ACCOUNT_ID: account },
    }, (error, stdout) => {
      if (error && error.code !== 2) return reject(error);
      try { resolve({ code: error ? 2 : 0, result: JSON.parse(stdout) }); }
      catch (parseError) { reject(parseError); }
    });
  });
  const { code, result } = await run('prepare');
  assert.equal(code, 0);
  assert.equal(result.status, 'PENDING_LOCAL_REVIEW');
  assert.ok(result.nonce && result.review.reviewDigest);
  assert.equal((await run('acknowledge', artifact.digest, result.nonce)).code, 2);
  const attempts = await Promise.all([
    run('acknowledge', result.review.reviewDigest, result.nonce),
    run('acknowledge', result.review.reviewDigest, result.nonce),
  ]);
  assert.deepEqual(attempts.map(a => a.code).sort(), [0, 2]);
  assert.ok(attempts.some(a => a.result.status === 'ACKNOWLEDGED_LOCALLY'));
  assert.ok(attempts.some(a => a.result.review.blockers.includes('ALREADY_ACKNOWLEDGED')));
  assert.ok(attempts.every(a => a.result.executionAuthority === false));
});

test('only a treasury mandate can reach exact approval and current policy is rechecked through the reservation', async t => {
  const f = setup(t);
  const m: TreasuryMandate = { accountId: account, invoiceId: 'demo-invoice', topicId: '0.0.900001', invoiceUnits: capture.invoice.amountUnits,
    dueAt: capture.dueAt, maxTradeTinybars: '10000000', reservedTinybars: '0', reservedUsdcUnits: '0', paused: false };
  assert.throws(() => parseMandate({ ...m, accountId: '0.0.1390' }));
  assert.throws(() => parseRehearsalRequest({ accountId: account, deadline: 'operator' }));
  assert.throws(() => parseMandate({ ...m, maxTradeTinybars: '10000001' }));
  const old = await f.build();
  assert.throws(() => exactRequest(old,m), /MANDATE/);
  const artifact = await f.build({ mandate: m });
  assert.equal(artifact.invoice.classification, 'OPERATOR_SUPPLIED');
  const request = exactRequest(artifact,m);
  const typed = 'APPROVE ' + request.digest;
  assertAssent(request, typed);
  assert.throws(() => assertAssent(request, 'yes'));
  assert.throws(() => assertAssent(request, 'APPROVE ' + artifact.digest));
  assert.throws(() => assertAssent({ ...request, terms: { ...request.terms, decisionTopic: '0.0.2' } }, typed));
  assert.equal(JSON.parse(decisionMessage(request)).replay, artifact.digest);
  const journal = new Journal(':memory:');
  t.after(() => journal.db.close());
  checkCurrent(request, artifact, m, journal);
  assert.throws(() => checkCurrent(request, artifact, { ...m, invoiceUnits: '1' }, journal));
  assert.throws(() => checkCurrent(request, artifact, { ...m, paused: true }, journal));
  const swap = request.terms.swap;
  const intent = { account, approvalDigest: request.digest, recipient: alias, requestId: request.digest, invoiceId: m.invoiceId, inputTinybar: swap.inputTinybars,
    requestedMinOut: swap.minOutputUnits, minOut: swap.minOutputUnits, transactionId: account + '@100.123456789', mirrorId: account + '-100-123456789',
    data: swap.calldata, quote: artifact.final.quote, balanceBeforeTinybar: '500000000', tokenBalanceBefore: '0' };
  journal.reserve(intent);
  checkCurrent(request, artifact, m, journal);
  const retry = { ...intent, requestId: 'another-decision', transactionId: account + '@101.123456789' };
  assert.throws(() => journal.reserve(retry), /Invoice already/);
  assert.equal(journal.invoiceAttempt(account,m.invoiceId)?.requestId, request.digest);
  const anchor = { topicId: m.topicId, sequenceNumber: 8, consensusTimestamp: '100.000000005', mirrorUrl: 'fixture' };
  const attempt: Attempt = { ...intent, status: 'RECONCILED', evidence: { consensusTimestamp: '101.000000002', outputUnits: swap.simulatedOutputUnits,
    actualFeeTinybar: '10', blockNumber: 5, tokenBalanceAtEndOfBlock: swap.simulatedOutputUnits } };
  assert.equal(JSON.parse(executionMessage(request, anchor, attempt)).decision, request.digest);
  assert.throws(() => executionMessage(request,{ ...anchor, consensusTimestamp: '101.000000003' }, attempt));
  assert.throws(() => executionMessage(request,anchor,{ ...attempt, data: '0x00' }));
  journal.transition(intent,'PREPARED','FAILED',{ reason: 'Local preparation failed before submission' });
  journal.reserve(retry);
  assert.equal(journal.invoiceAttempt(account,m.invoiceId)?.requestId, retry.requestId);
  f.setTime(Date.parse(swap.expiresAt));
  assert.throws(() => assertAssent(request, typed), /QUOTE_EXPIRED/);
  assert.throws(() => checkCurrent(request,artifact,m,journal), /QUOTE_EXPIRED/);
});

test('signer preflight uses the approved calldata and deadline even when the refreshed quote has a later expiry', async t => {
  const f = setup(t);
  const mandate = parseMandate({ accountId: account, invoiceId: 'test-invoice', topicId: '0.0.900001', invoiceUnits: capture.invoice.amountUnits,
    dueAt: capture.dueAt, maxTradeTinybars: '10000000', reservedTinybars: '10000000', reservedUsdcUnits: '0', paused: false });
  const artifact = await f.build({ mandate });
  const request = exactRequest(artifact,mandate);
  const tx = request.terms.swap;
  let balance = Number(artifact.final.snapshot.native.balanceTinybar) - 5;
  let floor = tx.minOutputUnits;
  const read = {
    quote: async () => ({ ...artifact.final.quote, inputTinybar: tx.inputTinybars, minOutputUnits: floor, expectedOutputUnits: tx.simulatedOutputUnits,
      expiresAt: new Date(Date.parse(tx.expiresAt) + 10_000).toISOString() }),
    mirror: async <T>(url: string): Promise<T> => {
      if (url === '/accounts/' + account) return { account, deleted: false, evm_address: alias, key: {key: 'abc'}, balance: { balance } } as T;
      if (url.includes('/tokens?')) return { tokens: [{ token_id: TOKEN, balance: 0, decimals: 6, freeze_status: 'NOT_APPLICABLE', kyc_status: 'NOT_APPLICABLE' }] } as T;
      if (url === '/network/fees') return { fees: [{ transaction_type: 'ContractCall', gas: 1 }] } as T;
      throw new Error('Unexpected mirror read');
    },
    call: async (to: string, data: string, block: string) => {
      assert.equal(to,tx.router); assert.equal(data,tx.calldata); assert.equal(block,'latest');
      return abi.encodeFunctionResult('swapExactETHForTokens',[[tx.inputTinybars, tx.simulatedOutputUnits]]);
    },
  };
  const intent = await checkedIntent(request,artifact,'abc',5n,read);
  assert.equal(intent.data,tx.calldata); assert.equal(intent.minOut,tx.minOutputUnits);
  assert.equal(intent.approvalDigest,request.digest); assert.equal(intent.requestId,request.digest);
  assert.match(intent.mirrorId,/^0\.0\.888111-\d+-\d{9}$/);
  balance--;
  await assert.rejects(checkedIntent(request,artifact,'abc',5n,read),/changed/);
  balance++;
  floor = '1';
  await assert.rejects(checkedIntent(request,artifact,'abc',5n,read),/changed/);
});
