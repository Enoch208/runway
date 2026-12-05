import { AccountId, Client, ContractExecuteTransaction, Hbar, PrivateKey, TransactionId } from '@hashgraph/sdk';
import { getBytes, Interface } from 'ethers';
import { abi, address, checkFresh, contractCall, MAX_INPUT, MIRROR, mirror, MirrorError, path, POOL_ADDRESS, readTestnetQuote, ROUTER, TOKEN, units } from './quote.ts';
import { Journal, type Attempt, type Intent } from './journal.ts';

const MAX_FEE = 200_000_000n;
const GAS_BUFFER = 100_000_000n;
const GAS_LIMIT = 350000;
const tokenAbi = new Interface(['function balanceOf(address) view returns (uint256)']);

export function dedicatedAccount() {
  const account = process.env.RUNWAY_HEDERA_ACCOUNT_ID;
  if (!account || !/^0\.0\.[1-9]\d{0,17}$/.test(account)) throw new Error('Configure the dedicated RUNWAY_HEDERA_ACCOUNT_ID for testnet');
  if (process.env.HEDERA_NETWORK && process.env.HEDERA_NETWORK !== 'testnet') throw new Error('HEDERA_NETWORK must be testnet');
  return account;
}

export function checkRequestId(id: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)) throw new Error('Use a unique request ID of 1–64 letters, numbers, hyphens or underscores');
}

interface Treasury { account: string; deleted: boolean; evm_address: string; key: { key: string }; balance: { balance: number } }
interface Association { token_id: string; balance: number; freeze_status: string; kyc_status: string; decimals: number }
export function preflight(account: string, wallet: Treasury, associations: Association[], publicKey: string, input: bigint) {
  if (wallet.account !== account || wallet.deleted !== false || wallet.key?.key?.toLowerCase() !== publicKey.toLowerCase()) {
    throw new Error('Dedicated key does not match the active testnet account');
  }
  if (!Number.isSafeInteger(wallet.balance?.balance) || BigInt(wallet.balance.balance) < input + MAX_FEE + GAS_BUFFER) throw new Error('GAS_RESERVE');
  const token = associations.find(a => a.token_id === TOKEN);
  if (!token || !Number.isSafeInteger(token.balance) || token.balance < 0 || token.decimals !== 6 ||
      !['UNFROZEN','NOT_APPLICABLE'].includes(token.freeze_status) || !['GRANTED','NOT_APPLICABLE'].includes(token.kyc_status)) {
    throw new Error('Associate and enable testnet settlement token 0.0.5449 on the dedicated treasury');
  }
  const recipient = wallet.evm_address || address(account);
  if (!/^0x[\da-f]{40}$/i.test(recipient)) throw new Error('Invalid treasury EVM address');
  return { recipient, tokenBalanceBefore: String(token.balance), balanceBeforeTinybar: String(wallet.balance.balance) };
}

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

export async function reconcile(journal: Journal, a: Attempt) {
  if (a.status === 'RECONCILED' || a.status === 'FAILED') return a;
  if (a.status === 'PREPARED') {
    if (Date.now() >= Date.parse(a.quote.expiresAt)) journal.transition(a, 'PREPARED', 'FAILED', { reason: 'Expired before broadcast was armed' });
    return journal.get(a.account, a.requestId)!;
  }
  try {
    const txs = await mirror<{transactions: {nonce:number; scheduled:boolean; transaction_id:string; name:string; entity_id:string; result:string; charged_tx_fee:number; consensus_timestamp:string}[]}>('/transactions/' + a.mirrorId);
    const parent = txs.transactions.find(t => t.transaction_id === a.mirrorId && t.nonce === 0 && !t.scheduled && t.name === 'CONTRACTCALL' && t.result !== 'DUPLICATE_TRANSACTION');
    if (parent && parent.result !== 'SUCCESS') {
      journal.transition(a, a.status, 'FAILED', { consensusStatus: parent.result, consensusTimestamp: parent.consensus_timestamp });
    } else if (parent) {
      const result = await mirror<ChainResult>('/contracts/' + ROUTER + '/results/' + parent.consensus_timestamp);
      const credited = verifyTransfer(a, result);
      if (!Number.isSafeInteger(result.block_number) || result.timestamp !== parent.consensus_timestamp) throw new Error('Missing confirmed block');
      const balanceData = tokenAbi.encodeFunctionData('balanceOf', [a.recipient]);
      const rawBalance = await contractCall(address(TOKEN), balanceData, '0x' + result.block_number.toString(16));
      const postBalance = tokenAbi.decodeFunctionResult('balanceOf', rawBalance)[0] as bigint;
      journal.transition(a, a.status, 'RECONCILED', {
        ...a.evidence, consensusStatus: parent.result, consensusTimestamp: result.timestamp, blockNumber: result.block_number,
        outputUnits: credited.toString(), actualFeeTinybar: String(parent.charged_tx_fee), tokenBalanceAtEndOfBlock: postBalance.toString(),
        balanceChangeSincePreflight: (postBalance - BigInt(a.tokenBalanceBefore)).toString(),
        transactionUrl: MIRROR + '/transactions/' + a.mirrorId, explorer: 'https://hashscan.io/testnet/transaction/' + a.mirrorId,
      });
    }
  } catch (err) {
    if (!(err instanceof MirrorError && err.status === 404)) throw err;
  }
  return journal.get(a.account, a.requestId)!;
}

export function buildSwapTransaction(inputTinybar: string, data: string, txId: TransactionId) {
  return new ContractExecuteTransaction()
    .setContractId(ROUTER)
    .setPayableAmount(Hbar.fromTinybars(inputTinybar))
    .setGas(GAS_LIMIT)
    .setFunctionParameters(getBytes(data))
    .setMaxTransactionFee(Hbar.fromTinybars(MAX_FEE.toString()))
    .setTransactionId(txId)
    .setRegenerateTransactionId(false)
    .setMaxAttempts(1);
}

export async function execute(journal: Journal, account: string, requestId: string, inputTinybar: string, requestedMinOut: string) {
  checkRequestId(requestId);
  const input = units(inputTinybar);
  const requested = units(requestedMinOut);
  if (input > MAX_INPUT) throw new Error('POLICY_LIMIT: maximum spike trade is 0.1 test HBAR');
  const existing = journal.get(account, requestId);
  if (existing) {
    if (existing.inputTinybar !== inputTinybar || existing.requestedMinOut !== requestedMinOut) throw new Error('Request ID already binds different swap parameters');
    return reconcile(journal, existing);
  }
  const secret = process.env.RUNWAY_HEDERA_PRIVATE_KEY;
  const type = process.env.RUNWAY_HEDERA_KEY_TYPE;
  if (!secret || (type !== 'ed25519' && type !== 'ecdsa')) throw new Error('Configure dedicated RUNWAY_HEDERA_PRIVATE_KEY and RUNWAY_HEDERA_KEY_TYPE (ed25519 or ecdsa)');
  let key: PrivateKey;
  try { key = type === 'ed25519' ? PrivateKey.fromStringED25519(secret) : PrivateKey.fromStringECDSA(secret); }
  catch { throw new Error('Invalid dedicated private key or key type'); }
  const [quote, wallet, association, networkFees] = await Promise.all([
    readTestnetQuote(inputTinybar), mirror<Treasury>('/accounts/' + account),
    mirror<{ tokens: Association[] }>('/accounts/' + account + '/tokens?token.id=' + TOKEN),
    mirror<{ fees: { transaction_type:string; gas:number }[] }>('/network/fees'),
  ]);
  const gasPrice = networkFees.fees.find(fee => fee.transaction_type === 'ContractCall')?.gas;
  if (!Number.isSafeInteger(gasPrice) || !gasPrice || gasPrice < 0 || BigInt(gasPrice) * BigInt(GAS_LIMIT) > MAX_FEE) {
    throw new Error('GAS_RESERVE: estimated gas exceeds spike fee budget');
  }
  const treasury = preflight(account, wallet, association.tokens, key.publicKey.toStringRaw(), input);
  if (BigInt(quote.expectedOutputUnits) < requested) throw new Error('Refreshed quote is below the requested floor');
  const minOut = (BigInt(quote.minOutputUnits) > requested ? BigInt(quote.minOutputUnits) : requested).toString();
  const deadline = Math.floor(Date.parse(quote.expiresAt) / 1000);
  const data = abi.encodeFunctionData('swapExactETHForTokens', [minOut,path,treasury.recipient,deadline]);
  const simulated = await contractCall(address(ROUTER),data,'latest',{ from:treasury.recipient, value:Number(input), gas:GAS_LIMIT });
  const amounts: bigint[] = abi.decodeFunctionResult('swapExactETHForTokens',simulated)[0];
  if (amounts.length !== 2 || amounts[0] !== input || amounts[1] < BigInt(minOut)) throw new Error('Swap preflight failed');
  const txId = TransactionId.generate(AccountId.fromString(account));
  const start = txId.validStart!;
  const intent: Intent = {
    account, requestId, inputTinybar, requestedMinOut, minOut, transactionId:txId.toString(),
    mirrorId:account + '-' + start.seconds + '-' + start.nanos.toString().padStart(9,'0'), data, quote, ...treasury,
  };
  const client = Client.forTestnet();
  try {
    client.setOperator(account, key);
    const transaction = buildSwapTransaction(inputTinybar, data, txId);
    checkFresh(quote.observedAt);
    journal.reserve(intent);
    let signed;
    try {
      signed = await transaction.freezeWith(client).sign(key);
      checkFresh(quote.observedAt);
    } catch (error) {
      journal.transition(intent,'PREPARED','FAILED',{reason:'Local preparation failed before submission'});
      throw error;
    }
    if (!journal.transition(intent,'PREPARED','SUBMITTING')) throw new Error('Request expired before submission');
    try {
      const response = await signed.execute(client);
      const receipt = await response.getReceipt(client);
      journal.transition(intent,'SUBMITTING','SDK_CONFIRMED',{sdkReceiptStatus:receipt.status.toString()});
    } catch {
      // Once SUBMITTING is durable, any transport or receipt failure requires reconciliation of this ID.
    }
    return await reconcile(journal,journal.get(account,requestId)!);
  } finally { client.close(); }
}
