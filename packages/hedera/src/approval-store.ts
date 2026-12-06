import { randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { prepareApprovalReview, type ApprovalReview, type ReviewBlocker } from './approval-review.ts';
import type { RehearsalArtifact } from './rehearsal-protocol.ts';

export interface LocalReview {
  status: 'PENDING_LOCAL_REVIEW' | 'ACKNOWLEDGED_LOCALLY' | 'BLOCKED';
  executionAuthority: false;
  review: ApprovalReview;
  nonce: string | null;
  acknowledgedAt: string | null;
}

function blocked(review: ApprovalReview, reason?: ReviewBlocker): LocalReview {
  const blockers = reason ? [...new Set([...review.blockers, reason])] : review.blockers;
  return { status: 'BLOCKED', executionAuthority: false, review: { ...review, status: 'BLOCKED', blockers }, nonce: null, acknowledgedAt: null };
}

function storagePath() {
  const dir = process.env.RUNWAY_HEDERA_STATE_DIR || join(homedir(), '.local', 'state', 'runway');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'local-swap-reviews.sqlite');
  closeSync(openSync(file, 'a', 0o600));
  return file;
}

interface Entry {
  replay_digest: string;
  block_number: number;
  checked_at: string;
  review_digest: string | null;
  nonce: string | null;
  invalidated: number;
  acknowledged_at: string | null;
}

/** A local review log only. Its nonces and acknowledgments have no transaction consumer. */
export class LocalReviewStore {
  private readonly db: DatabaseSync;

  constructor(file = storagePath()) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY,
        account TEXT NOT NULL,
        replay_digest TEXT UNIQUE NOT NULL,
        block_number INTEGER NOT NULL,
        checked_at TEXT NOT NULL,
        review_digest TEXT,
        terms TEXT,
        nonce TEXT UNIQUE,
        invalidated INTEGER NOT NULL,
        acknowledged_at TEXT,
        local_actor TEXT
      );
      CREATE INDEX IF NOT EXISTS reviews_by_account ON reviews(account, id);`);
  }

  close() { this.db.close(); }

  prepare(value: unknown): LocalReview {
    return this.record(value);
  }

  acknowledge(value: unknown, reviewDigest: string, nonce: string): LocalReview {
    return this.record(value, { reviewDigest, nonce });
  }

  private record(value: unknown, assent?: { reviewDigest: string; nonce: string }): LocalReview {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      // Acquire the write lock first, then replay and recheck current time, account and pause.
      const review = prepareApprovalReview(value);
      const result = this.update(value as RehearsalArtifact, review, assent);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private update(artifact: RehearsalArtifact, review: ApprovalReview, assent?: { reviewDigest: string; nonce: string }): LocalReview {
    if (!review.accountId || review.blockers.some(reason => [
      'PUBLIC_EXAMPLE_ACCOUNT', 'OPERATOR_ACCOUNT_REQUIRED', 'OPERATOR_ACCOUNT_MISMATCH', 'NETWORK_MISMATCH', 'OBSERVATION_IN_FUTURE',
    ].includes(reason))) return blocked(review);
    const head = this.db.prepare('SELECT * FROM reviews WHERE account = ? ORDER BY id DESC LIMIT 1')
      .get(review.accountId) as unknown as Entry | undefined;
    const existing = this.db.prepare('SELECT * FROM reviews WHERE replay_digest = ?').get(artifact.digest) as unknown as Entry | undefined;
    const checkedAt = artifact.preflight.checkedAt;
    const blockNumber = artifact.final.quote.blockNumber;

    if (head && head.replay_digest !== artifact.digest &&
        (existing || blockNumber < head.block_number || checkedAt < head.checked_at)) return blocked(review, 'SUPERSEDED');
    if (existing) {
      if (existing.invalidated) return blocked(review, 'REVIEW_INVALIDATED');
      if (review.status === 'BLOCKED' || existing.review_digest !== review.reviewDigest) {
        this.db.prepare('UPDATE reviews SET invalidated = 1 WHERE replay_digest = ?').run(artifact.digest);
        return blocked(review, 'REVIEW_INVALIDATED');
      }
      if (existing.acknowledged_at) return blocked(review, 'ALREADY_ACKNOWLEDGED');
    }

    if (assent) {
      if (!existing) return blocked(review, 'REVIEW_NOT_PREPARED');
      if (assent.reviewDigest !== review.reviewDigest) return blocked(review, 'REVIEW_DIGEST_MISMATCH');
      if (!existing.nonce || assent.nonce !== existing.nonce) return blocked(review, 'REVIEW_NONCE_MISMATCH');
      const now = Date.now();
      if (now >= Date.parse(review.terms!.expiresAt)) return blocked(review, 'QUOTE_EXPIRED');
      const acknowledgedAt = new Date(now).toISOString();
      this.db.prepare('UPDATE reviews SET acknowledged_at = ?, local_actor = ? WHERE replay_digest = ?')
        .run(acknowledgedAt, userInfo().username, artifact.digest);
      return { status: 'ACKNOWLEDGED_LOCALLY', executionAuthority: false, review, nonce: null, acknowledgedAt };
    }

    const nonce = existing?.nonce ?? (review.status === 'READY_FOR_LOCAL_REVIEW' ? randomUUID() : null);
    if (!existing) {
      // A verified newer hold, escalation or failed simulation also supersedes the previous review.
      this.db.prepare(`INSERT INTO reviews(account, replay_digest, block_number, checked_at, review_digest, terms, nonce, invalidated)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?)`).run(review.accountId, artifact.digest, blockNumber, checkedAt,
        review.reviewDigest, review.terms ? JSON.stringify(review.terms) : null, nonce, Number(review.status === 'BLOCKED'));
    }
    if (review.status === 'BLOCKED') return blocked(review);
    return { status: 'PENDING_LOCAL_REVIEW', executionAuthority: false, review, nonce, acknowledgedAt: null };
  }
}
