import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("the shared paid-role budget survives restart and refuses invalid limits", () => {
  const dir = mkdtempSync(join(tmpdir(), "runway-quota-"));
  try {
    function reserve(limit: string) {
      const script = 'import { reserveModelEvaluation } from "./apps/api/model-budget.ts"; Date.now = () => 1800000000000; console.log(reserveModelEvaluation());';
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: new URL("../", import.meta.url),
        env: { ...process.env, RUNWAY_STATE_DIR: dir, RUNWAY_MODEL_EVALUATIONS_PER_HOUR: limit },
        encoding: "utf8"
      });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    }
    assert.equal(reserve("0"), "false");
    assert.equal(reserve("1"), "true");
    assert.equal(reserve("1"), "false");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
