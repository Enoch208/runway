import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { type TestnetQuote } from './quote.ts';

export type State = 'PREPARED' | 'SUBMITTING' | 'SDK_CONFIRMED' | 'RECONCILED' | 'FAILED';
export interface Intent {
  account: string; recipient: string; requestId: string; inputTinybar: string; requestedMinOut: string;
  minOut: string; transactionId: string; mirrorId: string; data: string; quote: TestnetQuote;
  approvalDigest?: string;
  invoiceId?: string;
  balanceBeforeTinybar: string; tokenBalanceBefore: string;
}
export type Attempt = Intent & { status: State; evidence: Record<string, unknown> };
export const DAY_CAP = 100_000_000; // 1 test HBAR in principal per rolling 24 hours

export class Journal {
  db: DatabaseSync;
  constructor(file?: string) {
    if (!file) {
      const dir = process.env.RUNWAY_HEDERA_STATE_DIR || join(homedir(), '.local', 'state', 'runway');
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      file = join(dir, 'hedera-testnet.sqlite');
    }
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS attempts (
        account TEXT NOT NULL, request_id TEXT NOT NULL, transaction_id TEXT UNIQUE NOT NULL,
        input INTEGER NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL, intent TEXT NOT NULL,
        evidence TEXT NOT NULL DEFAULT '{}', PRIMARY KEY(account, request_id)
      );`);
  }
  get(account: string, id: string): Attempt | undefined {
    const row = this.db.prepare('SELECT intent,status,evidence FROM attempts WHERE account=? AND request_id=?').get(account,id);
    return row && { ...JSON.parse(String(row.intent)), status: row.status, evidence: JSON.parse(String(row.evidence)) };
  }
  invoiceAttempt(account: string, invoiceId: string): Attempt | undefined {
    const row = this.db.prepare("SELECT request_id FROM attempts WHERE account=? AND json_extract(intent,'$.invoiceId')=? ORDER BY created DESC,rowid DESC LIMIT 1")
      .get(account, invoiceId);
    return row ? this.get(account,String(row.request_id)) : undefined;
  }
  rollingSpend(account: string, now = Date.now()) {
    const row = this.db.prepare("SELECT COALESCE(SUM(input),0) AS total FROM attempts WHERE account=? AND created>=? AND status!='FAILED'")
      .get(account, now - 86_400_000);
    return Number(row?.total);
  }
  reserve(intent: Intent, now = Date.now()) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (this.get(intent.account, intent.requestId)) throw new Error('Request already exists. Use reconcile.');
      const previous = intent.invoiceId && this.invoiceAttempt(intent.account,intent.invoiceId);
      if (previous && previous.status !== 'FAILED') throw new Error('Invoice already has a pending or settled swap.');
      const pending = this.db.prepare("SELECT request_id FROM attempts WHERE account=? AND status NOT IN ('RECONCILED','FAILED')").get(intent.account);
      if (pending) throw new Error('Reconcile pending request ' + pending.request_id + ' before starting another swap');
      if (this.rollingSpend(intent.account, now) + Number(intent.inputTinybar) > DAY_CAP) throw new Error('POLICY_LIMIT: rolling 24-hour principal cap');
      this.db.prepare("INSERT INTO attempts(account,request_id,transaction_id,input,created,status,intent) VALUES(?,?,?,?,?,'PREPARED',?)")
        .run(intent.account,intent.requestId,intent.transactionId,Number(intent.inputTinybar),now,JSON.stringify(intent));
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  transition(a: Intent, from: State, to: State, evidence: Record<string, unknown> = {}) {
    const update = this.db.prepare('UPDATE attempts SET status=?, evidence=? WHERE account=? AND request_id=? AND status=?')
      .run(to,JSON.stringify(evidence),a.account,a.requestId,from);
    return update.changes === 1;
  }
}
