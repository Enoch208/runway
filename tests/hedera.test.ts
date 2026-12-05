import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abi, address, checkFresh, MIRROR, path, POOL_ADDRESS, readTestnetQuote, ROUTER, TOKEN, units, type TestnetQuote } from '../packages/hedera/src/quote.ts';
import { buildSwapTransaction, execute, preflight, reconcile, verifyTransfer, type ChainResult } from '../packages/hedera/src/execute.ts';
import { Journal, type Intent } from '../packages/hedera/src/journal.ts';

const requireForHedera = createRequire(new URL('../packages/hedera/package.json', import.meta.url));
const { AccountId, PrivateKey, Transaction, TransactionId, TransactionReceipt } = requireForHedera('@hashgraph/sdk');
const captured = JSON.parse(readFileSync(new URL('../evidence/testnet-quote.json', import.meta.url), 'utf8'));
const quote: TestnetQuote = captured;
const account = '0.0.101';
const recipient = address(account);
const deadline = 2000000000;
const data = abi.encodeFunctionData('swapExactETHForTokens', [quote.minOutputUnits,path,recipient,deadline]);
const intent: Intent = {
  requestId:'fixture-only', account, recipient, transactionId:account + '@1.000000010', mirrorId:account + '-1-000000010',
  data, inputTinybar:quote.inputTinybar, requestedMinOut:'20', minOut:quote.minOutputUnits, quote,
  balanceBeforeTinybar:'1000000000', tokenBalanceBefore:'100',
};
const transfer = abi.encodeEventLog(abi.getEvent('Transfer')!,[POOL_ADDRESS, recipient, quote.expectedOutputUnits]);
const confirmed: ChainResult = {
  contract_id:ROUTER, to:address(ROUTER), from:recipient, amount:Number(quote.inputTinybar),
  function_parameters:data, result:'SUCCESS', call_result:abi.encodeFunctionResult('swapExactETHForTokens',[[quote.inputTinybar,quote.expectedOutputUnits]]),
  timestamp:'2.100000000', block_number:30, logs:[{address:address(TOKEN),...transfer}],
};

test('captured unsigned read includes the same route and amount in both network responses', () => {
  const [amount, route] = abi.decodeFunctionData('getAmountsOut', captured.crossCheck.calldata);
  const [result] = abi.decodeFunctionResult('getAmountsOut', captured.crossCheck.result);
  assert.equal(amount.toString(), quote.inputTinybar);
  assert.deepEqual(route.map((x: string) => x.toLowerCase()),path);
  assert.deepEqual(result.map(String),[quote.inputTinybar,quote.expectedOutputUnits]);
  assert.equal(BigInt(captured.crossCheck.blockTag),BigInt(quote.blockNumber));
  assert.equal(captured.transactionsSubmitted,0);
});

test('SPIKE rejects signed, fractional, zero, leading-zero and over-cap inputs before a network read', async () => {
  for (const invalid of ['0','00','0.1','+2','-1','10000000000000000000000',' 10']) assert.throws(() => units(invalid));
  await assert.rejects(readTestnetQuote('10000001'),/POLICY_LIMIT/);
  assert.throws(() => checkFresh(quote.observedAt,Date.parse(quote.observedAt)+30000),/QUOTE_EXPIRED/);
  assert.throws(() => checkFresh(quote.observedAt,Date.parse(quote.observedAt)-6000),/QUOTE_EXPIRED/);
});

test('account/key, fee reserve and usable association are required before signing', () => {
  const wallet = { account, deleted:false, evm_address:recipient, key:{key:'abcd'}, balance:{balance:311000000} };
  const association = { token_id:TOKEN, balance:0, decimals:6, freeze_status:'NOT_APPLICABLE', kyc_status:'NOT_APPLICABLE' };
  assert.equal(preflight(account,wallet,[association],'ABCD',10000000n).recipient,recipient);
  assert.throws(() => preflight(account,wallet,[],'abcd',10000000n),/Associate/);
  assert.throws(() => preflight(account,wallet,[{...association,freeze_status:'FROZEN'}],'abcd',1n),/Associate/);
  assert.throws(() => preflight(account,wallet,[association],'bad',1n),/key/);
  assert.throws(() => preflight(account,{...wallet,balance:{balance:300000000}},[association],'abcd',1n),/GAS_RESERVE/);
});

test('real SDK serializes, signs and verifies the bounded call offline; decodes a SUCCESS receipt fixture', async () => {
  const key = PrivateKey.generateED25519();
  const txId = TransactionId.generate(AccountId.fromString(account));
  const tx = buildSwapTransaction(intent.inputTinybar,data,txId).setNodeAccountIds([AccountId.fromString('0.0.3')]).freeze();
  const signed = await tx.sign(key);
  const recovered = Transaction.fromBytes(signed.toBytes());
  assert.ok(key.publicKey.verifyTransaction(recovered));
  assert.equal(recovered.contractId.toString(),ROUTER);
  assert.equal(recovered.payableAmount.toTinybars().toString(),quote.inputTinybar);
  assert.equal(recovered.transactionId.toString(),txId.toString());
  assert.equal('0x'+Buffer.from(recovered.functionParameters).toString('hex'),data);
  const receipt = TransactionReceipt.fromBytes(Uint8Array.of(18,2,8,22));
  assert.equal(receipt.status.toString(),'SUCCESS');
});

test('durable journal serializes same-treasury requests and preserves a submitted ID after restart', async () => {
  const dir = mkdtempSync(join(tmpdir(),'runway-hedera-test-'));
  const file = join(dir,'fixture.sqlite');
  const first = new Journal(file);
  const second = new Journal(file);
  try {
    first.reserve(intent);
    assert.throws(() => second.reserve(intent),/already exists/);
    assert.throws(() => second.reserve({...intent,requestId:'second'}),/pending/);
    first.transition(intent,'PREPARED','SUBMITTING');
    assert.equal(second.get(account,intent.requestId)?.transactionId,intent.transactionId);
    await assert.rejects(execute(second,account,intent.requestId,'100','2'),/different swap parameters/);
    assert.equal(second.transition(intent,'PREPARED','SUBMITTING'),false);
  } finally {
    first.db.close(); second.db.close(); rmSync(dir,{recursive:true,force:true});
  }
});

test('unbroadcast expired preparation releases reservation; 24-hour cap counts successful principal', async () => {
  const journal = new Journal(':memory:');
  try {
    journal.reserve(intent);
    assert.equal((await reconcile(journal,journal.get(account,intent.requestId)!)).status,'FAILED');
    for (let i=0;i<10;i++) {
      const a = {...intent,requestId:'request-'+i,transactionId:'fixture-'+i};
      journal.reserve(a);
      journal.transition(a,'PREPARED','RECONCILED');
    }
    assert.throws(() => journal.reserve({...intent,requestId:'next'}),/24-hour/);
  } finally { journal.db.close(); }
});

test('reconciliation binds receipt to exact calldata, sender, value, recipient, token and pool', () => {
  assert.equal(verifyTransfer(intent,confirmed),BigInt(quote.expectedOutputUnits));
  for (const changed of [
    {...confirmed, function_parameters:'0x7ff36ab5'}, {...confirmed, from:address('0.0.202')},
    {...confirmed, amount:23}, {...confirmed, logs:[]},
    {...confirmed, logs:[{...confirmed.logs[0],address:address('0.0.999')}]},
  ]) assert.throws(() => verifyTransfer(intent,changed));
});

test('missing mirror receipt cannot trigger resubmission; indexed receipt reconciles the original ID', async t => {
  const journal = new Journal(':memory:');
  journal.reserve(intent);
  journal.transition(intent,'PREPARED','SUBMITTING');
  let indexed = false;
  const fetch = t.mock.method(globalThis,'fetch',async (url: string, options: RequestInit) => {
    assert.ok(url.startsWith(MIRROR+'/'));
    if (url.endsWith('/transactions/'+intent.mirrorId)) {
      if (!indexed) return new Response(null,{status:404});
      return Response.json({transactions:[{nonce:0,scheduled:false,transaction_id:intent.mirrorId,name:'CONTRACTCALL',entity_id:ROUTER,result:'SUCCESS',charged_tx_fee:45000,consensus_timestamp:confirmed.timestamp}]});
    }
    if (url.endsWith('/results/'+confirmed.timestamp)) return Response.json(confirmed);
    assert.ok(url.endsWith('/contracts/call'));
    assert.equal(JSON.parse(String(options.body)).to,address(TOKEN));
    return Response.json({result:'0x'+(BigInt(quote.expectedOutputUnits)+100n).toString(16).padStart(64,'0')});
  });
  try {
    assert.equal((await execute(journal,account,intent.requestId,intent.inputTinybar,intent.requestedMinOut)).status,'SUBMITTING');
    indexed=true;
    const done = await reconcile(journal,journal.get(account,intent.requestId)!);
    assert.equal(done.status,'RECONCILED');
    assert.equal(done.evidence.outputUnits,quote.expectedOutputUnits);
    assert.equal(done.evidence.balanceChangeSincePreflight,quote.expectedOutputUnits);
    assert.equal(fetch.mock.callCount(),4);
    assert.deepEqual(await reconcile(journal,done),done);
    assert.equal(fetch.mock.callCount(),4);
  } finally { journal.db.close(); }
});

test('execution evidence rechecks a reconciled entry read-only and keeps it unlinked', async t => {
  const { inspectReconciledExecution } = await import('../packages/hedera/src/execution-observation.ts');
  const { hashJSON } = await import('../packages/evidence/index.ts');
  const dir = mkdtempSync(join(tmpdir(), 'runway-hcs-execution-'));
  const file = join(dir, 'testnet.sqlite');
  const journal = new Journal(file);
  t.after(() => { journal.db.close(); rmSync(dir, {recursive: true, force: true}); });
  journal.reserve(intent);
  const balance = (100n + BigInt(quote.expectedOutputUnits)).toString();
  const evidence = { consensusStatus: 'SUCCESS', consensusTimestamp: confirmed.timestamp,
    blockNumber: confirmed.block_number, actualFeeTinybar: '45000', outputUnits: quote.expectedOutputUnits,
    tokenBalanceAtEndOfBlock: balance };
  let liveFee = 45000;
  const reads = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url === MIRROR + '/contracts/call') {
      const call = JSON.parse(String(options.body));
      assert.equal(options.method, 'POST');
      assert.equal(call.to, address(TOKEN));
      assert.equal(call.block, '0x1e');
      assert.equal(call.data, '0x70a08231' + recipient.slice(2).padStart(64, '0'));
      return Response.json({ result: '0x' + BigInt(balance).toString(16).padStart(64, '0') });
    }
    assert.equal(options.method, 'GET');
    if (url === MIRROR + '/accounts/' + account + '?transactions=false')
      return Response.json({ account, evm_address: recipient });
    if (url === MIRROR + '/transactions/' + intent.mirrorId)
      return Response.json({ transactions: [{ nonce:0, scheduled:false, transaction_id:intent.mirrorId,
        name:'CONTRACTCALL', result:'SUCCESS', charged_tx_fee:liveFee, consensus_timestamp:confirmed.timestamp }] });
    assert.equal(url, MIRROR + '/contracts/' + ROUTER + '/results/' + confirmed.timestamp);
    return Response.json(confirmed);
  });
  await assert.rejects(inspectReconciledExecution(file, account, intent.requestId), /reconciled journal/);
  assert.equal(reads.mock.callCount(), 0);
  journal.transition(intent, 'PREPARED', 'RECONCILED', evidence);
  const before = journal.get(account, intent.requestId);
  const found = await inspectReconciledExecution(file, account, intent.requestId);
  assert.equal(found.status, 'UNLINKED_EXECUTION');
  assert.equal(found.decisionCommitment, null);
  assert.equal(found.executionCommitment, null);
  assert.equal(found.poolCreditUnits, quote.expectedOutputUnits);
  assert.equal(found.postStateHash, hashJSON(found.postState));
  liveFee++;
  await assert.rejects(inspectReconciledExecution(file, account, intent.requestId), /disagree on actualFeeTinybar/);
  assert.deepEqual(journal.get(account, intent.requestId), before);
});
