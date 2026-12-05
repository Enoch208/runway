import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";

/** Expose the complete artifact atomically. Existing content must match on a retry. */
export async function storeCanonicalArtifact(directory: string, content: string, sha256: string) {
  if (createHash("sha256").update(content, "utf8").digest("hex") !== sha256)
    throw new Error("Canonical artifact digest mismatch.");
  await mkdir(directory, { recursive: true });
  const filename = join(directory, sha256 + ".json");
  const temporary = join(directory, "." + randomUUID() + ".tmp");
  const stagingFile = await open(temporary, "wx", 0o600);
  try {
    try {
      await stagingFile.writeFile(content, "utf8");
      await stagingFile.sync();
    } finally {
      await stagingFile.close();
    }
    try {
      await link(temporary, filename);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (!(await readFile(filename)).equals(Buffer.from(content, "utf8")))
        throw new Error("Existing artifact differs from its content address.");
    }
    return filename;
  } finally {
    await unlink(temporary);
  }
}
