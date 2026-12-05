import { Interface } from 'ethers';
import { abi, address, contractCall, MIRROR, mirror, MirrorError, POOL_ADDRESS, ROUTER, TOKEN } from './quote.ts';
import type { Intent } from './journal.ts';

const tokenAbi = new Interface(['function balanceOf(address) view returns (uint256)']);

export function verifyTransfer(intent: Intent, result: ChainResult) {
  if (result.contract_id !== ROUTER || result.to?.toLowerCase() !== address(ROUTER) || String(result.amount) !== intent.inputTinybar ||
      ![address(intent.account), intent.recipient.toLowerCase()].includes(result.from?.toLowerCase()) ||
      result.function_parameters?.toLowerCase() !== intent.data.toLowerCase() || result.result !== 'SUCCESS') {
    throw new Error('Mirror call does not match the saved transaction');
  }
  const amounts: bigint[] = abi.decodeFunctionResult('swapExactETHForTokens', result.call_result)[0];
  let credited = 0n;
  for (const log of result.logs) {
    if (log.address.toLowerCase() !== address(TOKEN)) continue;
    const transfer = abi.parseLog(log);
    if (transfer?.name === 'Transfer' && transfer.args.from.toLowerCase() === POOL_ADDRESS &&
        [intent.recipient.toLowerCase(), address(intent.account)].includes(transfer.args.to.toLowerCase())) credited += transfer.args.value;
  }
  if (amounts.length !== 2 || amounts[0] !== BigInt(intent.inputTinybar) || credited !== amounts[1] || credited < BigInt(intent.minOut)) {
    throw new Error('Settlement token transfer does not match the router return and signed floor');
  }
  return credited;
}

export interface ChainResult {
  contract_id:string; to:string; from:string; amount:number; function_parameters:string; result:string; call_result:string;
  timestamp:string; block_number:number; logs:{ address:string; data:string; topics:string[] }[];
}

interface ParentTransaction {
  nonce: number; scheduled: boolean; transaction_id: string; name: string;
  result: string; charged_tx_fee: number; consensus_timestamp: string;
}

/** Independent testnet reads shared by the swap journal and the HCS evidence inspector. */
export async function readSwapOutcome(a: Intent) {
  try {
    const txs = await mirror<{ transactions: ParentTransaction[] }>('/transactions/' + a.mirrorId);
    const matches = txs.transactions.filter(t => t.transaction_id === a.mirrorId && t.nonce === 0 &&
      t.scheduled === false && t.name === 'CONTRACTCALL' && t.result !== 'DUPLICATE_TRANSACTION');
    if (matches.length === 0) return undefined;
    if (matches.length !== 1) throw new Error('Ambiguous mirror transaction');
    const [parent] = matches;
    if (!/^\d{1,11}\.\d{9}$/.test(parent.consensus_timestamp)) throw new Error('Invalid transaction consensus timestamp');
    if (parent.result !== 'SUCCESS') return {
      status: 'FAILED' as const,
      evidence: { consensusStatus: parent.result, consensusTimestamp: parent.consensus_timestamp },
    };
    const result = await mirror<ChainResult>('/contracts/' + ROUTER + '/results/' + parent.consensus_timestamp);
    const credited = verifyTransfer(a, result);
    if (!Number.isSafeInteger(result.block_number) || result.block_number < 0 || result.timestamp !== parent.consensus_timestamp)
      throw new Error('Missing confirmed block');
    if (!Number.isSafeInteger(parent.charged_tx_fee) || parent.charged_tx_fee < 0) throw new Error('Invalid charged fee');
    const balanceData = tokenAbi.encodeFunctionData('balanceOf', [a.recipient]);
    const raw = await contractCall(address(TOKEN), balanceData, '0x' + result.block_number.toString(16));
    const postBalance = tokenAbi.decodeFunctionResult('balanceOf', raw)[0] as bigint;
    return {
      status: 'RECONCILED' as const,
      evidence: {
        consensusStatus: parent.result, consensusTimestamp: result.timestamp, blockNumber: result.block_number,
        outputUnits: credited.toString(), actualFeeTinybar: String(parent.charged_tx_fee),
        tokenBalanceAtEndOfBlock: postBalance.toString(),
        balanceChangeSincePreflight: (postBalance - BigInt(a.tokenBalanceBefore)).toString(),
        transactionUrl: MIRROR + '/transactions/' + a.mirrorId,
        explorer: 'https://hashscan.io/testnet/transaction/' + a.mirrorId,
      },
    };
  } catch (err) {
    if (err instanceof MirrorError && err.status === 404) return undefined;
    throw err;
  }
}
