import { AccountId, Client, Hbar, PrivateKey, TopicMessageSubmitTransaction, TransactionId } from '@hashgraph/sdk';
import { setTimeout as delay } from 'node:timers/promises';
import { hashJSON } from '../../evidence/hash.ts';
import { verifyTopicBytes } from './hcs.ts';
import type { Journal } from './journal.ts';
import { mirror, MirrorError } from './quote.ts';
import { HCS_FEE_CAP } from './treasury-mandate.ts';

export function initTreasuryLedger(journal: Journal) {
  journal.db.exec(`CREATE TABLE IF NOT EXISTS treasury_decisions (
    digest TEXT PRIMARY KEY, account TEXT NOT NULL, request TEXT NOT NULL, artifact TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS treasury_heads (account TEXT PRIMARY KEY, digest TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS treasury_messages (
    digest TEXT NOT NULL, kind TEXT NOT NULL, tx TEXT UNIQUE NOT NULL, message_hash TEXT NOT NULL, PRIMARY KEY(digest,kind));`);
}

function mirrorId(tx: string) { return tx.replace('@', '-').replace(/\.(\d+)$/, '-$1'); }

export async function locateMessage(account: string, topic: string, tx: string, message: string) {
  const id = mirrorId(tx);
  const record = await mirror<{ transactions: { transaction_id: string; nonce: number; scheduled: boolean; name: string; result: string;
    consensus_timestamp: string; charged_tx_fee: number; entity_id: string }[] }>('/transactions/' + id);
  const receipts = record.transactions.filter(r => r.transaction_id === id && r.nonce === 0 && r.scheduled === false && r.result !== 'DUPLICATE_TRANSACTION');
  const [r] = receipts;
  if (receipts.length !== 1 || !tx.startsWith(account + '@') || r.name !== 'CONSENSUSSUBMITMESSAGE' || r.result !== 'SUCCESS' ||
      r.entity_id !== topic || !Number.isSafeInteger(r.charged_tx_fee) || r.charged_tx_fee < 0 || BigInt(r.charged_tx_fee) > HCS_FEE_CAP) throw new Error('HCS transaction has no matching successful receipt.');
  const recordAt = await mirror<{ topic_id: string; sequence_number: number; consensus_timestamp: string }>('/topics/messages/' + r.consensus_timestamp);
  if (recordAt.topic_id !== topic || recordAt.consensus_timestamp !== r.consensus_timestamp) throw new Error('HCS transaction position mismatch.');
  const anchor = await verifyTopicBytes(topic, recordAt.sequence_number, message, account);
  if (anchor.consensusTimestamp !== r.consensus_timestamp) throw new Error('HCS consensus timestamp mismatch.');
  return { ...anchor, transactionId: tx, feeTinybar: String(r.charged_tx_fee) };
}

/** Persist the ID before broadcast. After any uncertain send, poll only the same ID. */
export async function publishMessage(journal: Journal, digest: string, kind: 'decision' | 'execution', account: string, topic: string,
  message: string, key: PrivateKey | null, guard: () => void) {
  const db = journal.db;
  let row = db.prepare('SELECT tx,message_hash FROM treasury_messages WHERE digest=? AND kind=?').get(digest,kind);
  const messageHash = hashJSON(message);
  if (!row) {
    if (!key) throw new Error('This evidence message needs explicit operator publication.');
    guard();
    const txId = TransactionId.generate(AccountId.fromString(account));
    const tx = new TopicMessageSubmitTransaction().setTopicId(topic).setMessage(message).setMaxChunks(1)
      .setTransactionId(txId).setRegenerateTransactionId(false).setMaxAttempts(1).setMaxTransactionFee(Hbar.fromTinybars(String(HCS_FEE_CAP)));
    const client = Client.forTestnet();
    try {
      client.setOperator(account,key);
      const frozen = tx.freezeWith(client);
      guard();
      const signed = await frozen.sign(key);
      guard();
      const reserved = db.prepare('INSERT OR IGNORE INTO treasury_messages VALUES(?,?,?,?)').run(digest, kind, txId.toString(), messageHash);
      if (reserved.changes === 1) {
        console.log('HCS ' + kind + ' transaction ' + txId);
        try { await signed.execute(client); } catch { /* Resolve the saved ID even on an ambiguous response. */ }
      }
    } finally { client.close(); }
    row = db.prepare('SELECT tx,message_hash FROM treasury_messages WHERE digest=? AND kind=?').get(digest,kind);
  }
  if (!row || row.message_hash !== messageHash) throw new Error('Saved HCS terms differ.');
  for (let i = 0; i < 12; i++) {
    try { return await locateMessage(account, topic, String(row.tx), message); }
    catch (e) {
      if (!(e instanceof MirrorError && e.status === 404)) throw e;
      if (i < 11) await delay(800);
    }
  }
  throw new Error('HCS evidence pending for ' + row.tx + '. Inspect the recorded transaction before another action.');
}
