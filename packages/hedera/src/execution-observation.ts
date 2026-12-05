import { DatabaseSync } from "node:sqlite";
import { hashJSON } from "../../evidence/hash.ts";
import { abi, address, mirror, path, ROUTER, TOKEN, units } from "./quote.ts";
import { readSwapOutcome } from "./swap-receipt.ts";
import type { Intent } from "./journal.ts";

/** Read an existing journal entry and re-check its execution directly against the testnet mirror. */
export async function inspectReconciledExecution(journalFile: string, treasury: string, requestId: string) {
  if (!/^0\.0\.[1-9]\d{0,17}$/.test(treasury)) throw new Error("Expected a testnet treasury account.");
  const db = new DatabaseSync(journalFile, { readOnly: true });
  let intent: Intent;
  let saved: Record<string, unknown>;
  try {
    const row = db.prepare("SELECT status,intent,evidence FROM attempts WHERE account=? AND request_id=?").get(treasury, requestId);
    if (row?.status !== "RECONCILED") throw new Error("A reconciled journal entry is required.");
    intent = JSON.parse(String(row.intent));
    saved = JSON.parse(String(row.evidence));
  } finally {
    db.close();
  }
  const parts = /^(0\.0\.[1-9]\d{0,17})-(\d{1,11})-(\d{9})$/.exec(intent.mirrorId);
  if (!parts || parts[1] !== treasury || intent.account !== treasury || intent.requestId !== requestId ||
      intent.transactionId !== treasury + "@" + parts[2] + "." + parts[3])
    throw new Error("Treasury, request or transaction ID mismatch.");
  const wallet = await mirror<{account: string; evm_address: string | null}>("/accounts/" + treasury + "?transactions=false");
  if (wallet.account !== treasury || (wallet.evm_address || address(treasury)).toLowerCase() !== intent.recipient.toLowerCase())
    throw new Error("Swap recipient differs from the treasury.");
  const [floor, route, recipient] = abi.decodeFunctionData("swapExactETHForTokens", intent.data);
  units(intent.inputTinybar);
  if (floor !== units(intent.minOut) ||
      route.length !== path.length || !route.every((v: string, i: number) => v.toLowerCase() === path[i]) ||
      recipient.toLowerCase() !== intent.recipient.toLowerCase())
    throw new Error("Saved swap terms differ from the router call.");
  const outcome = await readSwapOutcome(intent);
  if (outcome?.status !== "RECONCILED") throw new Error("The mirror has not verified a successful swap.");
  const receipt = outcome.evidence;
  for (const key of ["consensusTimestamp", "consensusStatus", "blockNumber", "actualFeeTinybar", "outputUnits", "tokenBalanceAtEndOfBlock"] as const) {
    if (saved[key] !== receipt[key]) throw new Error("Journal and independent mirror evidence disagree on " + key);
  }
  const postState = { account: treasury, blockNumber: receipt.blockNumber, token: TOKEN, balanceUnits: receipt.tokenBalanceAtEndOfBlock };
  return {
    schema: "runway.swap-observation.v1", network: "hedera:testnet", status: "UNLINKED_EXECUTION",
    decisionCommitment: null, executionCommitment: null,
    account: treasury, transactionId: intent.transactionId, transactionUrl: receipt.transactionUrl,
    consensusTimestamp: receipt.consensusTimestamp, consensusStatus: receipt.consensusStatus,
    router: ROUTER, inputTinybars: intent.inputTinybar, minimumOutputUnits: intent.minOut,
    poolCreditUnits: receipt.outputUnits, networkFeeTinybars: receipt.actualFeeTinybar,
    postState, postStateHash: hashJSON(postState),
  } as const;
}
