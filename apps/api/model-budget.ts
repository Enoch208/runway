import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { resolve, join } from "node:path";

let db: DatabaseSync | undefined;

/** One evaluation can issue at most two model calls. Counts survive process restarts. */
export function reserveModelEvaluation(): boolean {
  const limit = Number(process.env.RUNWAY_MODEL_EVALUATIONS_PER_HOUR ?? 10);
  if (!Number.isInteger(limit) || limit < 1 || limit > 120) return false;
  if (!db) {
    // The state directory is created on the persistent runtime volume.
    const dir = resolve(/* turbopackIgnore: true */ process.env.RUNWAY_STATE_DIR ?? ".runway");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const opened = new DatabaseSync(join(dir, "evaluations.sqlite"));
    try {
      opened.exec("PRAGMA busy_timeout=2000; CREATE TABLE IF NOT EXISTS quota (hour INTEGER PRIMARY KEY, used INTEGER NOT NULL)");
      db = opened;
    } catch (err) {
      opened.close();
      throw err;
    }
  }
  const hour = Math.floor(Date.now() / 3_600_000);
  db.prepare("DELETE FROM quota WHERE hour < ?").run(hour - 48);
  return db.prepare(`INSERT INTO quota(hour,used) VALUES (?,1)
    ON CONFLICT(hour) DO UPDATE SET used=used+1 WHERE used < ? RETURNING used`).get(hour, limit) !== undefined;
}
