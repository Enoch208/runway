import { readFile, writeFile } from "node:fs/promises";
import { makeDemoInput } from "../domain/index.ts";
import { createBundle, verifyBundle } from "./index.ts";

const [command, filename, option] = process.argv.slice(2);
try {
  if (command === "demo" || command === "plan") {
    if (command === "plan" && !filename) throw new Error("Provide an input JSON file");
    const input = command === "demo" ? makeDemoInput() : JSON.parse(await readFile(filename!, "utf8"));
    const bundle = createBundle(input);
    const out = command === "demo" ? filename : option;
    if (out) await writeFile(out, JSON.stringify(bundle, null, 2) + "\n", { flag: "wx" });
    else process.stdout.write(JSON.stringify(bundle, null, 2) + "\n");
  } else if (command === "replay" && filename) {
    const bundle = JSON.parse(await readFile(filename, "utf8"));
    if (bundle.schema === "runway.testnet-rehearsal.v1") {
      const { verifyRehearsalArtifact } = await import("../hedera/src/rehearsal-replay.ts");
      verifyRehearsalArtifact(bundle, option);
      console.log(`Read-only testnet replay verified · ${bundle.request.accountId} · ${bundle.augmented.decision} · dry-run ${bundle.preflight.status} · SHA-256 ${bundle.digest}`);
    } else {
      verifyBundle(bundle, option);
      if (bundle.riskSource?.status === "APPLIED") {
        console.log("Replayed supplemental invoice stress at recorded Sepolia block", bundle.riskSource.approval.blockNumber);
      }
      if (bundle.riskPayment?.status === "QUOTED") {
        console.log("Read-only x402 offer", bundle.riskPayment.assessment.decision, "· spent 0 atomic units");
      }
      for (const trace of bundle.roleTraces ?? []) {
        if (!trace.ensProof) continue;
        if (trace.role !== "Adversary" || trace.status !== "OK") throw new Error("Unexpected ENS role proof");
        const { verifyProof } = await import("../agents/adversary-protocol.ts");
        verifyProof(trace.ensProof, trace.inputHash, trace.model, trace.outputHash);
        console.log("Verified signed Adversary reply against recorded signer", trace.ensProof.signer);
      }
      console.log(`LOCAL_ONLY SIMULATION replay verified · ${bundle.result.decision} · SHA-256 ${bundle.digest}`);
    }
  } else {
    throw new Error("Usage: cli.ts demo [bundle.json] | plan input.json [bundle.json] | replay bundle.json [expected-sha256]");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
