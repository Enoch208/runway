import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GET } from '../apps/web/app/api/testnet/rehearsal/route.ts';
import { makeDemoInput } from '../packages/domain/index.ts';
import { planTreasury } from '../packages/optimizer/index.ts';
import { readTestnetRehearsal, type ReadyRehearsal } from '../packages/hedera/src/rehearsal.ts';
import type { MirrorBlock } from '../packages/hedera/src/block.ts';
import { abi, address, MIRROR, path, ROUTER, routerOutputAtBlock } from '../packages/hedera/src/quote.ts';

const captured: ReadyRehearsal = JSON.parse(readFileSync(new URL('../evidence/testnet-rehearsal.json', import.meta.url), 'utf8'));

function recordedRead(t: TestContext) {
  const { snapshot, quote } = structuredClone(captured);
  t.mock.method(Date, 'now', () => Date.parse(quote.receivedAt));
  const readers = {
    snapshot: t.mock.fn(async (accountId: string) => {
      assert.equal(accountId, captured.accountId);
      return snapshot;
    }),
    quote: t.mock.fn(async (amount?: string, pin?: MirrorBlock) => {
      assert.equal(amount, captured.quote.inputTinybar);
      assert.deepEqual(pin, {
        number: snapshot.blockNumber, hash: snapshot.blockHash, timestamp: { to: snapshot.blockSource.consensusTimestamp },
      });
      return quote;
    }),
    output: t.mock.fn(async (amount: bigint, block: number) => {
      assert.equal(block, snapshot.blockNumber);
      assert.equal(String(amount), captured.tomorrow.inputTinybars);
      return BigInt(captured.tomorrow.routerExpectedOutputUnits!);
    }),
  };
  return { snapshot, quote, readers, run: () => readTestnetRehearsal(captured.accountId, readers) };
}

test('replays the captured router quotes and compares only the illustrative invoice deadline', async t => {
  const { readers, run } = recordedRead(t);
  const result = await run();
  assert.deepEqual(result, captured);
  assert.equal(result.status, 'READY');
  assert.equal(result.executionAuthority, false);
  assert.equal(result.invoice.classification, 'ILLUSTRATIVE');
  assert.equal(result.nextWeek.decision, 'NOOP');
  assert.deepEqual(result.nextWeek.reasonCodes, ['OUTSIDE_HORIZON']);
  assert.equal(result.tomorrow.decision, 'SWAP');
  const gap = (BigInt(result.quote.minOutputUnits) + 1n) / 2n;
  assert.equal(BigInt(result.invoice.amountUnits), BigInt(result.snapshot.settlement.balanceUnits!) + gap);
  assert.equal(BigInt(result.tomorrow.baselineShortfallUnits), gap);
  assert.ok(BigInt(result.tomorrow.minOutputUnits!) >= gap);
  const expected = BigInt(result.tomorrow.routerExpectedOutputUnits!);
  assert.equal(BigInt(result.tomorrow.minOutputUnits!), expected - expected / 100n);
  assert.equal(BigInt(result.tomorrow.modeledMinOutputUnits!), expected * 99n / 100n);
  assert.equal(Date.parse(result.nextWeek.dueAt) - Date.parse(result.tomorrow.dueAt), 6 * 86_400_000);
  assert.equal(readers.output.mock.callCount(), 1);
});

test('checks the selected size with one read-only getAmountsOut call at the balance block', async t => {
  const { quote, tomorrow } = captured;
  const amount = BigInt(tomorrow.inputTinybars!);
  const output = BigInt(tomorrow.routerExpectedOutputUnits!);
  const network = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, MIRROR + '/contracts/call');
    const call = JSON.parse(String(init.body));
    assert.equal(call.to, address(ROUTER));
    assert.equal(call.block, '0x' + quote.blockNumber.toString(16));
    assert.equal(call.data, abi.encodeFunctionData('getAmountsOut', [amount, path]));
    assert.equal(call.value, undefined);
    return Response.json({ result: abi.encodeFunctionResult('getAmountsOut', [[amount, output]]) });
  });
  assert.equal(await routerOutputAtBlock(amount, quote.blockNumber), output);
  assert.equal(network.mock.callCount(), 1);
});

test('atomic balances beyond number precision and an observed zero stay exact', async t => {
  const { snapshot, quote, run } = recordedRead(t);
  for (const free of [9_007_199_254_740_993n, 0n]) {
    snapshot.settlement.balanceUnits = free.toString();
    const result = await run();
    assert.equal(result.status, 'READY');
    assert.equal(BigInt(result.invoice.amountUnits), free + (BigInt(quote.minOutputUnits) + 1n) / 2n);
  }
});

test('a treasury at the modeled fee and gas floor escalates tomorrow without quoting an unsafe proposal', async t => {
  const { snapshot, readers, run } = recordedRead(t);
  snapshot.native.balanceTinybar = (
    BigInt(captured.assumptions.gasTinybars) + BigInt(captured.assumptions.policy.minGasTinybars)
  ).toString();
  const result = await run();
  assert.equal(result.status, 'READY');
  assert.equal(result.nextWeek.decision, 'NOOP');
  assert.equal(result.tomorrow.decision, 'ESCALATE');
  assert.deepEqual(result.tomorrow.reasonCodes, ['OBLIGATION_SHORTFALL', 'GAS_RESERVE']);
  assert.equal(result.tomorrow.inputTinybars, null);
  assert.equal(result.tomorrow.minOutputUnits, null);
  assert.equal(readers.output.mock.callCount(), 0);
});

test('missing or restricted settlement holdings preserve available public observations and suppress decisions', async t => {
  const { snapshot, readers, run } = recordedRead(t);
  snapshot.settlement.freezeStatus = 'FROZEN';
  const frozen = await run();
  assert.equal(frozen.status, 'UNAVAILABLE');
  assert.ok(frozen.reasons.includes('TOKEN_USE_RESTRICTED_OR_UNKNOWN'));
  assert.equal(frozen.snapshot?.settlement.balanceUnits, captured.snapshot.settlement.balanceUnits);
  snapshot.settlement.balanceUnits = null;
  snapshot.settlement.association = 'NOT_ASSOCIATED';
  snapshot.settlement.source.reason = 'TOKEN_NOT_ASSOCIATED';
  const missing = await run();
  assert.equal(missing.status, 'UNAVAILABLE');
  assert.ok(missing.reasons.includes('TOKEN_NOT_ASSOCIATED'));
  assert.equal(missing.snapshot?.native.balanceTinybar, captured.snapshot.native.balanceTinybar);
  assert.ok(missing.quote);
  assert.ok(!('tomorrow' in missing));
  assert.equal(readers.output.mock.callCount(), 0);
});

test('refuses a mixed block, stale balances, model divergence, or disagreement on the exact proposed size', async t => {
  const { quote, snapshot, readers, run } = recordedRead(t);
  quote.blockNumber++;
  const mixed = await run();
  assert.equal(mixed.status, 'UNAVAILABLE');
  assert.ok(mixed.reasons.includes('BLOCK_MISMATCH'));
  quote.blockNumber--;
  snapshot.native.source.freshness = 'STALE';
  const stale = await run();
  assert.equal(stale.status, 'UNAVAILABLE');
  assert.ok(stale.reasons.includes('STALE'));
  snapshot.native.source.freshness = 'FRESH';
  quote.expectedOutputUnits = '1';
  const divergent = await run();
  assert.equal(divergent.status, 'UNAVAILABLE');
  assert.deepEqual(divergent.reasons, ['POOL_MODEL_MISMATCH']);
  quote.expectedOutputUnits = captured.quote.expectedOutputUnits;
  readers.output.mock.mockImplementation(async () => 1n);
  const size = await run();
  assert.equal(size.status, 'UNAVAILABLE');
  assert.deepEqual(size.reasons, ['PROPOSAL_QUOTE_MISMATCH']);
});

test('expires at the exact TTL even when the initial quote succeeded', async t => {
  const { quote, readers, run } = recordedRead(t);
  readers.output.mock.mockImplementation(async () => {
    t.mock.method(Date, 'now', () => Date.parse(quote.expiresAt));
    return BigInt(captured.tomorrow.routerExpectedOutputUnits!);
  });
  const expired = await run();
  assert.equal(expired.status, 'UNAVAILABLE');
  assert.deepEqual(expired.reasons, ['QUOTE_EXPIRED']);
});

test('ordinary synthetic planner inputs cannot claim the testnet observation provenance', () => {
  const demo = makeDemoInput();
  demo.provenance.classification = 'TESTNET_REHEARSAL';
  assert.throws(() => planTreasury(demo), /provenance/);
});

test('GET rejects malformed or ambiguous account IDs before network work and returns a non-cacheable 503 on a mirror outage', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const endpoint = 'http://localhost/api/testnet/rehearsal';
  for (const query of ['', '?accountId=', '?accountId=0.0.42&accountId=0.0.24', '?accountId=0xabc', '?accountId=0.0.1293&sign=true']) {
    const response = await GET(new Request(endpoint + query));
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  assert.equal(fetch.mock.callCount(), 0);
  const response = await GET(new Request(endpoint + '?accountId=0.0.1293'));
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const report = await response.json();
  assert.equal(report.status, 'UNAVAILABLE');
  assert.ok(report.reasons.includes('MIRROR_HTTP_503'));
  assert.equal(report.snapshot.native.balanceTinybar, null);
  assert.equal(report.quote, null);
  assert.equal(report.executionAuthority, false);
});
