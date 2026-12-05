import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { makeDemoInput } from "../packages/domain/index.ts";
import { canonicalJSON, createBundle } from "../packages/evidence/index.ts";
import { storeCanonicalArtifact } from "../packages/evidence/artifact-file.ts";
import { previewDecisionCommitment, verifyDecisionArtifactBytes } from "../packages/evidence/hcs.ts";
import { POST } from "../apps/web/app/api/evidence/route.ts";

test("canonical files survive concurrent prepares and conflicting stored content is preserved", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "runway-hcs-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bundle = createBundle(makeDemoInput());
  const { artifactSha256 } = previewDecisionCommitment(bundle);
  const canonical = canonicalJSON(bundle);
  const [file, duplicate] = await Promise.all([
    storeCanonicalArtifact(dir, canonical, artifactSha256),
    storeCanonicalArtifact(dir, canonical, artifactSha256),
  ]);
  assert.equal(duplicate, file);
  assert.deepEqual(await readdir(dir), [basename(file)]);
  assert.equal(verifyDecisionArtifactBytes(await readFile(file), artifactSha256).digest, bundle.digest);
  await writeFile(file, "conflict");
  await assert.rejects(storeCanonicalArtifact(dir, canonical, artifactSha256), /differs/);
  assert.equal(await readFile(file, "utf8"), "conflict");
});

test("the workspace preview matches the content-addressed synthetic download and preserves the old API", async () => {
  const dir = new URL("../apps/web/public/evidence/", import.meta.url);
  const input = makeDemoInput();
  const call = async (includeHcsPreview: boolean) => {
    const r = await POST(new Request("http://localhost/api/evidence", {
      method: "POST", body: JSON.stringify({ input, includeHcsPreview }),
    }));
    assert.equal(r.status, 200);
    return r.json();
  };
  const legacy = await call(false);
  const { hcs, bundle } = await call(true);
  assert.deepEqual(legacy, bundle);
  const bytes = await readFile(new URL(hcs.artifactSha256 + ".json", dir));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), hcs.artifactSha256);
  assert.equal(bytes.byteLength, hcs.artifactByteLength);
  assert.equal(verifyDecisionArtifactBytes(bytes, hcs.artifactSha256).digest, bundle.digest);
  assert.equal(hcs.status, "LOCAL_ONLY");
});
