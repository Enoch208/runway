import { readFile } from "node:fs/promises";
import { localAdversaryIdentity, readAdversaryIdentity, verifyAdversaryIdentityReport } from "./report.ts";

const args = process.argv.slice(2);
try {
  if (args.length === 0 || (args.length === 1 && args[0] === "preview")) {
    console.log(JSON.stringify(localAdversaryIdentity(), null, 2));
  } else if (args.length === 1 && args[0] === "check") {
    const result = await readAdversaryIdentity();
    console.log(JSON.stringify(result, null, 2));
    if (result.binding.status !== "VERIFIED_PROFILE_BINDING") process.exitCode = 1;
  } else if (args.length === 2 && args[0] === "verify") {
    const saved = JSON.parse(await readFile(args[1], "utf8"));
    console.log(JSON.stringify(await verifyAdversaryIdentityReport(saved), null, 2));
  } else {
    throw new Error("Usage: pnpm hcs14 preview | pnpm hcs14 check | pnpm hcs14 verify <report.json>");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Identity check failed.");
  process.exitCode = 1;
}
