import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readTestnetSnapshot } from '../packages/hedera/src/snapshot.ts';
import { address, TOKEN } from '../packages/hedera/src/quote.ts';

const accountId = '0.0.101';
const fn = '0x70a08231';
const large = 24_000_000_000_012_345n;

function ledger(t: TestContext, options: {
  missing?:boolean; associated?:boolean; associationDown?:boolean; tokenDown?:boolean; stale?:boolean; balance?:bigint;
} = {}) {
  const timestamp = Math.floor((Date.now()-(options.stale ? 60_000 : 1000))/1000) + '.123456789';
  const calls: string[] = [];
  t.mock.method(globalThis,'fetch',async (url: string, req: RequestInit) => {
    calls.push(url);
    if (url.includes('/blocks?')) return Response.json({blocks:[{number:321,timestamp:{to:timestamp}}]});
    if (url.endsWith('?transactions=false')) {
      if (options.missing) return new Response(null,{status:404});
      return Response.json({account:accountId,deleted:false,evm_address:address(accountId),created_timestamp:'12345.000000000'});
    }
    if (url.includes('/tokens?token.id=')) {
      if (options.associationDown) return new Response(null,{status:503});
      const tokens = options.associated === false ? [] : [{token_id:TOKEN,decimals:6,created_timestamp:'12346.000000000'}];
      return Response.json({tokens,links:{next:null}});
    }
    const body = JSON.parse(String(req.body));
    if (url === 'https://testnet.hashio.io/api') {
      assert.equal(body.method,'eth_getBalance');
      assert.deepEqual(body.params,[address(accountId),'0x141']);
      return Response.json({jsonrpc:'2.0',id:1,result:'0x'+(large*10000000000n).toString(16)});
    }
    assert.ok(url.endsWith('/contracts/call'));
    assert.equal(body.to,address(TOKEN));
    assert.equal(body.data,fn+address(accountId).slice(2).padStart(64,'0'));
    assert.equal(body.block,'0x141');
    return options.tokenDown ? new Response(null,{status:503}) : Response.json({result:'0x'+(options.balance ?? large).toString(16).padStart(64,'0')});
  });
  return calls;
}

test('balances preserve exact large units and use a common consensus point', async t => {
  ledger(t);
  const snapshot = await readTestnetSnapshot(accountId);
  assert.equal(snapshot.native.balanceTinybar,large.toString());
  assert.equal(snapshot.settlement.balanceUnits,large.toString());
  assert.equal(snapshot.settlement.association,'ASSOCIATED');
  assert.equal(snapshot.native.source.consensusTimestamp,snapshot.settlement.source.consensusTimestamp);
  assert.equal(snapshot.network,'hedera:testnet');
  assert.equal(snapshot.native.source.freshness,'FRESH');
  assert.equal(snapshot.settlement.associationSource.freshness,'UNKNOWN');
});

test('an associated account with an observed zero and an old block preserves both facts', async t => {
  ledger(t,{balance:0n,stale:true});
  const snapshot = await readTestnetSnapshot(accountId);
  assert.equal(snapshot.settlement.balanceUnits,'0');
  assert.equal(snapshot.settlement.source.freshness,'STALE');
});

test('missing account yields no financial observations', async t => {
  const calls=ledger(t,{missing:true});
  const snapshot = await readTestnetSnapshot(accountId);
  assert.equal(snapshot.accountStatus,'NOT_FOUND');
  assert.equal(snapshot.native.balanceTinybar,null);
  assert.equal(snapshot.settlement.balanceUnits,null);
  assert.equal(calls.length,3);
});

test('unassociated account returns an explicit reason with no synthetic zero', async t => {
  ledger(t,{associated:false});
  const snapshot = await readTestnetSnapshot(accountId);
  assert.equal(snapshot.settlement.association,'NOT_ASSOCIATED');
  assert.equal(snapshot.settlement.source.reason,'TOKEN_NOT_ASSOCIATED');
  assert.equal(snapshot.settlement.balanceUnits,null);
  assert.equal(snapshot.native.balanceTinybar,large.toString());
});

test('failed token read preserves available HBAR and independent association', async t => {
  ledger(t,{tokenDown:true});
  const snapshot = await readTestnetSnapshot(accountId);
  assert.equal(snapshot.settlement.balanceUnits,null);
  assert.equal(snapshot.settlement.association,'ASSOCIATED');
  assert.equal(snapshot.settlement.source.reason,'MIRROR_HTTP_503');
  assert.equal(snapshot.native.balanceTinybar,large.toString());
});

test('missing relationship observation stays unknown', async t => {
  ledger(t,{associationDown:true});
  const snapshot = await readTestnetSnapshot(accountId);
  assert.equal(snapshot.settlement.association,'UNAVAILABLE');
  assert.equal(snapshot.settlement.balanceUnits,null);
});

test('rejects invalid account IDs before any network reads', async t => {
  const calls=ledger(t);
  await assert.rejects(readTestnetSnapshot('0.0.4?token=abc'),/numeric/);
  assert.equal(calls.length,0);
});
