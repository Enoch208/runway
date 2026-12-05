import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POST } from '../apps/web/app/api/testnet/rehearsal/route.ts';
import { configuredProvider, type RoleProvider } from '../packages/agents/provider.ts';
import { hashJSON } from '../packages/evidence/hash.ts';
import { address, abi, MIRROR, path, ROUTER } from '../packages/hedera/src/quote.ts';
import type { ReadyRehearsal } from '../packages/hedera/src/rehearsal.ts';
import { evaluateTestnetRehearsal } from '../packages/hedera/src/rehearsal-evaluation.ts';
import { readSwapPreflight } from '../packages/hedera/src/rehearsal-preflight.ts';
import type { RehearsalArtifact, RehearsalRequest } from '../packages/hedera/src/rehearsal-protocol.ts';
import { verifyRehearsalArtifact } from '../packages/hedera/src/rehearsal-replay.ts';

const captured: ReadyRehearsal = JSON.parse(readFileSync(new URL('../evidence/testnet-rehearsal.json', import.meta.url), 'utf8'));
const alias = '0x00000000000000112233445566778899aabbccdd';
const request = { accountId: captured.accountId, deadline: 'tomorrow' } as const;
const method = 'swapExactETHForTokens';
const proposal = { amounts: ['4999000'], reason: 'DEADLINE_GAP' };
const mild = { extraBps: 0, obligationIndex: 0, reason: 'BASE_SUFFICIENT' };

function setup(t: TestContext, changes: {
  credit?: boolean; reply?: unknown; wrongSizeQuote?: boolean; malformedReturn?: boolean; belowMinimum?: boolean; reject?: number; slow?: boolean;
  timeOutOnQuote?: boolean; refreshUnavailable?: boolean; oldBlock?: boolean;
} = {}) {
  const initial = structuredClone(captured);
  initial.snapshot.evmAddress = alias;
  const final = structuredClone(initial);
  // A second head becomes available after the model request has outlived the first quote.
  const later = (s: string) => new Date(Date.parse(s) + 60_000).toISOString();
  final.quote.blockNumber++;
  final.quote.blockHash = '0x' + '13'.repeat(48);
  final.quote.observedAt = later(initial.quote.observedAt);
  final.quote.receivedAt = later(initial.quote.receivedAt);
  final.quote.expiresAt = later(initial.quote.expiresAt);
  final.snapshot.blockNumber = final.quote.blockNumber;
  final.snapshot.blockHash = final.quote.blockHash;
  const consensus = final.snapshot.blockSource.consensusTimestamp!;
  for (const source of [final.snapshot.blockSource, final.snapshot.native.source, final.snapshot.settlement.source]) {
    source.observedAt = final.quote.observedAt;
    source.receivedAt = later(source.receivedAt);
    source.consensusTimestamp = (Number(consensus.split('.')[0]) + 60) + '.' + consensus.split('.')[1];
  }
  if (changes.credit) final.snapshot.settlement.balanceUnits = initial.invoice.amountUnits;
  if (changes.oldBlock) final.snapshot.blockNumber = final.quote.blockNumber = initial.quote.blockNumber - 1;
  let now = Date.parse(initial.quote.receivedAt);
  t.mock.method(Date, 'now', () => now);
  const reserve: RoleProvider = configuredProvider({
    RUNWAY_MODEL: 'configured-test', RUNWAY_MODEL_ENDPOINT: 'https://model.example/v1/chat/completions', RUNWAY_MODEL_API_KEY: 'test',
  })!;
  let observed = 0;
  const observe = t.mock.fn(async () => {
    if (++observed === 1) return initial;
    now = Date.parse(final.quote.receivedAt);
    if (changes.refreshUnavailable) return { ...final, status: 'UNAVAILABLE' as const, reasons: ['STALE'] };
    return final;
  });
  const swaps: { body: Record<string, unknown>; size: bigint; floor: bigint; deadline: bigint; recipient: string }[] = [];
  const roles: object[] = [];
  let quotes = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL | string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    if (String(url) === 'https://model.example/v1/chat/completions') {
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test');
      assert.equal(body.model, 'configured-test');
      const context = JSON.parse(body.messages[1].content);
      roles.push(context);
      assert.equal(context.hbarTinybars, initial.snapshot.native.balanceTinybar);
      assert.ok(!body.messages[1].content.includes(initial.accountId));
      const value = roles.length === 1 ? proposal : changes.reply ?? mild;
      return Response.json({ model: 'test-model-revision', choices: [{ message: { content: JSON.stringify(value) } }] });
    }
    assert.equal(url, MIRROR + '/contracts/call');
    const obs = observed === 1 ? initial : final;
    assert.equal(body.to, address(ROUTER));
    assert.equal(body.block, '0x' + obs.quote.blockNumber.toString(16));
    if (body.data.startsWith(abi.getFunction('getAmountsOut')!.selector)) {
      quotes++;
      const [size] = abi.decodeFunctionData('getAmountsOut', body.data);
      assert.equal(String(size), captured.tomorrow.inputTinybars);
      if (changes.timeOutOnQuote) now = Date.parse(obs.quote.expiresAt);
      return Response.json({ result: abi.encodeFunctionResult('getAmountsOut',
        [[size, changes.wrongSizeQuote ? 1n : BigInt(captured.tomorrow.routerExpectedOutputUnits!)]]) });
    }
    const [floor, route, recipient, deadline] = abi.decodeFunctionData(method, body.data);
    assert.deepEqual([...route].map(address => address.toLowerCase()), path);
    assert.deepEqual(Object.keys(body).sort(), ['block', 'data', 'from', 'gas', 'to', 'value']);
    swaps.push({ body, size: BigInt(body.value), floor, deadline, recipient });
    if (changes.slow) now = Date.parse(obs.quote.expiresAt);
    if (changes.reject) return new Response(null, { status: changes.reject });
    const result = changes.malformedReturn ? '0x00' : abi.encodeFunctionResult(method,
      [[body.value, changes.belowMinimum ? floor - 1n : captured.tomorrow.routerExpectedOutputUnits]]);
    return Response.json({ result });
  });
  const run = async (input: RehearsalRequest = request, provider: RoleProvider | null = reserve) => {
    const result = await evaluateTestnetRehearsal(input, () => provider ? { provider, reason: null } :
      { provider: null, reason: 'QUOTA_UNAVAILABLE' }, { observe, preflight: readSwapPreflight });
    return result;
  };
  const artifact = async (input?: RehearsalRequest, provider?: RoleProvider | null) => {
    const res = await run(input, provider);
    assert.equal(res.status, 'READY', JSON.stringify(res.status === 'UNAVAILABLE' && res.reasons));
    return res.artifact;
  };
  return { artifact, run, initial, final, swaps, roles, fetch, observe, quotes: () => quotes };
}

test('configured provider, refreshed observations and exactly one unsigned swap use the same selected size', async t => {
  const f = setup(t);
  const a = await f.artifact();
  assert.equal(f.roles.length, 2);
  assert.equal(f.observe.mock.callCount(), 2);
  assert.deepEqual((f.roles[1] as { strategistAmounts: string[] }).strategistAmounts, proposal.amounts);
  assert.deepEqual(a.roles.traces.map(v => [v.role, v.status, v.model]),
    [['Strategist', 'OK', 'test-model-revision'], ['Adversary', 'OK', 'test-model-revision']]);
  assert.equal(a.roles.additionalCandidates, 1);
  assert.equal(a.roles.applied, true);
  assert.equal(a.baseline.decision, 'SWAP');
  assert.equal(a.augmented.selected?.inputTinybars, a.baseline.selected?.inputTinybars);
  assert.equal(a.augmented.candidateCount, a.baseline.candidateCount + 1);
  assert.deepEqual(a.invoice, captured.invoice);
  assert.equal(a.dueAt, captured.tomorrow.dueAt);
  assert.equal(a.preflight.status, 'PASSED');
  assert.equal(a.executionAuthority, false);
  assert.equal(f.swaps.length, 1);
  const [{ body, size, deadline, floor, recipient }] = f.swaps;
  assert.equal(f.quotes(), 1);
  assert.equal(size.toString(), a.augmented.selected?.inputTinybars);
  assert.equal(body.from, alias);
  assert.equal(recipient.toLowerCase(), alias);
  assert.equal(body.gas, 350_000);
  assert.equal(body.data, a.preflight.call?.data);
  assert.equal(deadline, BigInt(Math.floor(Date.parse(f.final.quote.expiresAt) / 1000)));
  assert.equal(floor.toString(), captured.tomorrow.minOutputUnits);
  f.fetch.mock.mockImplementation(() => { throw new Error('Offline replay attempted network access'); });
  const calls = f.fetch.mock.callCount();
  assert.equal(verifyRehearsalArtifact(JSON.parse(JSON.stringify(a)), a.digest), true);
  assert.equal(f.fetch.mock.callCount(), calls);
});

test('valid adversarial stress changes a baseline swap to escalation without a mirror swap', async t => {
  const f = setup(t, { reply: { ...mild, extraBps: 100, reason: 'LATE_INVOICE' } });
  const a = await f.artifact();
  assert.equal(a.baseline.decision, 'SWAP');
  assert.equal(a.augmented.decision, 'ESCALATE');
  assert.equal(a.roles.additionalScenarios, 1);
  assert.equal(a.preflight.status, 'SKIPPED');
  assert.equal(f.swaps.length + f.quotes(), 0);
  assert.equal(verifyRehearsalArtifact(a), true);
});

test('hold and a binding user cap skip the mirror swap and quota fallback records both missing roles', async t => {
  for (const [deadline, maxTradeTinybars, choice] of [['nextWeek', '0', 'NOOP'], ['tomorrow', '100', 'ESCALATE']] as const) {
    await t.test(choice, async t => {
      const f = setup(t);
      const a = await f.artifact({ ...request, deadline, maxTradeTinybars }, null);
      assert.equal(a.baseline.decision, choice);
      assert.equal(a.policy.maxTradeTinybars, maxTradeTinybars);
      assert.deepEqual(a.augmented, a.baseline);
      assert.equal(a.roles.reason, 'QUOTA_UNAVAILABLE');
      assert.ok(a.roles.traces.every(x => x.status === 'UNAVAILABLE' && x.model === null));
      assert.equal(a.preflight.status, 'SKIPPED');
      assert.equal(f.fetch.mock.callCount(), 0);
      assert.equal(verifyRehearsalArtifact(a), true);
    });
  }
});

test('changed holdings invalidate model contributions and retain the fixed invoice, deadline and cap', async t => {
  const f = setup(t, { credit: true });
  const a = await f.artifact({ ...request, maxTradeTinybars: '9700000' });
  assert.equal(a.invoice.amountUnits, f.initial.invoice.amountUnits);
  assert.equal(a.dueAt, f.initial.tomorrow.dueAt);
  assert.equal(a.policy.maxTradeTinybars, '9700000');
  assert.equal(a.baseline.decision, 'NOOP');
  assert.deepEqual(a.augmented, a.baseline);
  assert.equal(a.roles.reason, 'INPUTS_CHANGED');
  assert.ok(a.roles.traces.every(x => x.status === 'OK'));
  assert.equal(a.roles.applied, false);
  assert.deepEqual(a.roles.candidateInputsTinybars, []);
  assert.equal(a.preflight.status, 'SKIPPED');
  assert.equal(verifyRehearsalArtifact(a), true);
});

test('discarded role replies lead to a deterministic fallback and cannot add a field to the call', async t => {
  const f = setup(t, { reply: { ...mild, calldata: '0x1234' } });
  const a = await f.artifact();
  assert.equal(a.roles.status, 'DEGRADED');
  assert.equal(a.roles.reason, 'ROLE_FAILURE');
  assert.deepEqual(a.roles.traces.map(x => x.status), ['OK', 'INVALID']);
  assert.equal(a.roles.replies.adversary, null);
  assert.deepEqual(a.augmented, a.baseline);
  assert.equal(a.preflight.status, 'PASSED');
  assert.equal(verifyRehearsalArtifact(a), true);
});

test('refresh outages and a regressing head fail closed', async t => {
  for (const changes of [{ refreshUnavailable: true }, { oldBlock: true }]) {
    await t.test(JSON.stringify(changes), async t => {
      const f = setup(t, changes);
      const response = await f.run();
      assert.equal(response.status, 'UNAVAILABLE');
      assert.ok(response.reasons.includes(changes.oldBlock ? 'REFRESH_BLOCK_MISMATCH' : 'REFRESH_UNAVAILABLE'));
      assert.equal(f.swaps.length + f.quotes(), 0);
    });
  }
});

test('records rejected, unavailable and expired dry-runs without claiming a return', async t => {
  const cases = [
    [{ wrongSizeQuote: true }, 'REJECTED', 'PROPOSAL_QUOTE_MISMATCH', 0],
    [{ malformedReturn: true }, 'REJECTED', 'INVALID_SWAP_RETURN', 1],
    [{ reject: 400 }, 'REJECTED', 'MIRROR_HTTP_400', 1],
    [{ reject: 503 }, 'UNAVAILABLE', 'MIRROR_HTTP_503', 1],
    [{ timeOutOnQuote: true }, 'EXPIRED', 'QUOTE_EXPIRED', 0],
    [{ slow: true }, 'EXPIRED', 'QUOTE_EXPIRED', 1],
  ] as const;
  for (const [changes, status, reason, calls] of cases) {
    await t.test(reason + ' ' + calls, async t => {
      const f = setup(t, changes);
      const a = await f.artifact();
      assert.equal(a.preflight.status, status);
      assert.equal(a.preflight.reason, reason);
      assert.equal(a.preflight.outputUnits, null);
      assert.equal(f.swaps.length, calls);
      assert.equal(verifyRehearsalArtifact(a), true);
    });
  }
});

test('a decoded swap below the floor is a rejection even with a successful HTTP response', async t => {
  const a = await setup(t, { belowMinimum: true }).artifact();
  assert.equal(a.preflight.status, 'REJECTED');
  assert.equal(a.preflight.reason, 'SWAP_AMOUNTS_MISMATCH');
  assert.ok(BigInt(a.preflight.outputUnits!) < BigInt(a.preflight.call!.minOutputUnits));
  assert.equal(verifyRehearsalArtifact(a), true);
});

test('offline replay detects payload edits and recomputes the decision, role contributions and swap ABI', async t => {
  const a = await setup(t).artifact();
  const edits: ((a: RehearsalArtifact) => void)[] = [
    a => { a.invoice.amountUnits = '1'; }, a => { a.dueAt = a.final.quote.observedAt; },
    a => { a.augmented.selected!.inputTinybars = '1'; }, a => { a.policy.maxTradeTinybars = '4'; },
    a => { a.roles.replies.adversary = { ...mild, extraBps: 100 }; }, a => { a.roles.additionalCandidates = 3; },
    a => { a.preflight.call!.valueTinybars = '1'; }, a => { a.preflight.call!.data = '0xaa'; },
    a => { a.preflight.call!.recipient = address(request.accountId); }, a => { a.preflight.call!.from = address(request.accountId); },
    a => { a.preflight.call!.gas = 1; }, a => { a.preflight.call!.deadlineSeconds++; },
    a => { a.preflight.call!.minOutputUnits = '1'; }, a => { a.preflight.call!.block = 'latest'; },
    a => { a.preflight.checkedAt = a.final.quote.expiresAt; }, a => { a.preflight.returnData = '0x00'; },
    a => { a.final.snapshot.native.source.url = 'https://example.org'; },
    a => { a.final.snapshot.native.source.observedAt = null; }, a => { a.preflight.status = 'SKIPPED'; }, a => { a.final.quote.poolReserveTinybar = '30'; },
  ];
  for (const edit of edits) {
    const copy = structuredClone(a);
    edit(copy);
    assert.throws(() => verifyRehearsalArtifact(copy), /digest/);
    const { digest, ...payload } = copy;
    copy.digest = hashJSON(payload);
    assert.throws(() => verifyRehearsalArtifact(copy), edit.toString());
  }
  assert.throws(() => verifyRehearsalArtifact(a, 'a'.repeat(64)), /digest/);
});

test('POST rejects malformed, oversized and unrecognized instructions before reads and fails closed on an unavailable account', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const endpoint = 'http://localhost/api/testnet/rehearsal';
  for (const body of [null, [], {}, { ...request, deadline: 'other' }, { ...request, caller: alias }, { ...request, accountId: [request.accountId] },
    { ...request, maxTradeTinybars: 1 }, { ...request, maxTradeTinybars: '-1' }, { ...request, maxTradeTinybars: '10000001' },
    { ...request, maxTradeTinybars: '0'.repeat(1500) }]) {
    const res = await POST(new Request(endpoint, { method: 'POST', body: JSON.stringify(body) }));
    assert.equal(res.status, 400);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
  assert.equal(fetch.mock.callCount(), 0);
  const res = await POST(new Request(endpoint, { method: 'POST', body: JSON.stringify(request) }));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).executionAuthority, false);
});
