import { readFile } from "node:fs/promises";
import { canonicalJSON } from "./canonical.ts";
import { storeCanonicalArtifact } from "./artifact-file.ts";
import { previewDecisionCommitment, verifyDecisionArtifactBytes } from "./hcs.ts";
import { deduplicateDecisionMessages, verifyDecisionTopicMessage } from "../hedera/src/hcs.ts";

const [command, ...args] = process.argv.slice(2);
try {
  if (command === "prepare" && args.length === 2) {
    const [source, directory] = args;
    const bundle = JSON.parse(await readFile(source, "utf8"));
    const preview = previewDecisionCommitment(bundle);
    const file = await storeCanonicalArtifact(directory, canonicalJSON(bundle), preview.artifactSha256);
    console.log(JSON.stringify({ ...preview, file }, null, 2));
  } else if (command === "verify-decision" && args.length >= 3) {
    const [filename, topic, ...sequences] = args;
    if (sequences.some(sequence => !/^[1-9][0-9]*$/.test(sequence) || !Number.isSafeInteger(Number(sequence))))
      throw new Error("Expected positive safe decimal sequence numbers.");
    const bytes = await readFile(filename);
    const bundle = JSON.parse(bytes.toString("utf8"));
    const messages = [];
    for (const sequence of new Set(sequences))
      messages.push(await verifyDecisionTopicMessage(bundle, topic, Number(sequence)));
    const [earliest] = deduplicateDecisionMessages(messages);
    verifyDecisionArtifactBytes(bytes, earliest.artifactSha256);
    console.log(JSON.stringify({
      ...earliest,
      duplicateSequences: messages.map(m => m.sequenceNumber).filter(n => n !== earliest.sequenceNumber),
    }, null, 2));
  } else if (command === "inspect-execution" && args.length === 3) {
    const { inspectReconciledExecution } = await import("../hedera/src/execution-observation.ts");
    const [journal, treasury, requestId] = args;
    console.log(JSON.stringify(await inspectReconciledExecution(journal, treasury, requestId), null, 2));
  } else {
    throw new Error("Usage: pnpm hcs prepare <bundle.json> <directory> | pnpm hcs verify-decision <canonical.json> <topic> <sequence> | pnpm hcs inspect-execution <journal.sqlite> <treasury> <request-id>");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
