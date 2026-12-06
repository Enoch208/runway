import test from 'node:test';
import assert from 'node:assert/strict';
import { Journal } from '../packages/hedera/src/journal.ts';
import { hashJSON } from '../packages/evidence/hash.ts';
import { initTreasuryLedger, publishMessage } from '../packages/hedera/src/treasury-consensus.ts';

test('a recorded HCS attempt recovers exclusively through its original transaction, exact bytes, position and payer', async t => {
  const journal = new Journal(':memory:');
  t.after(() => journal.db.close());
  initTreasuryLedger(journal);
  const account = '0.0.123', topic = '0.0.456', digest = 'a'.repeat(64), message = '{"test":1}';
  const tx = account + '@12345.000000001', timestamp = '12346.000000001';
  journal.db.prepare('INSERT INTO treasury_messages VALUES(?,?,?,?)').run(digest,'decision',tx,hashJSON(message));
  let payer = account;
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    assert.equal(opts.method, 'GET');
    const path = new URL(url).pathname;
    calls.push(path);
    if (path.endsWith('/transactions/0.0.123-12345-000000001')) return Response.json({ transactions: [{
      transaction_id: '0.0.123-12345-000000001', nonce: 0, scheduled: false, result: 'SUCCESS', entity_id: topic,
      name: 'CONSENSUSSUBMITMESSAGE', charged_tx_fee: 3, consensus_timestamp: timestamp }] });
    if (path.endsWith('/topics/messages/' + timestamp) || path.endsWith('/topics/' + topic + '/messages/1')) return Response.json({
      topic_id: topic, sequence_number: 1, consensus_timestamp: timestamp, payer_account_id: payer, message: Buffer.from(message).toString('base64') });
    throw new Error('Unexpected read');
  });
  const get = (msg: string) => publishMessage(journal,digest,'decision',account,topic,msg,null,() => assert.fail('Recovery should not sign'));
  const result = await get(message);
  assert.equal(result.transactionId,tx);
  assert.equal(result.feeTinybar,'3');
  assert.equal(calls.length,3);
  await assert.rejects(get('other bytes'),/differ/);
  payer = '0.0.9';
  await assert.rejects(get(message),/payer/);
});
