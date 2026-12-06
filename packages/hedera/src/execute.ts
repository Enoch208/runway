import { AccountId, Client, ContractExecuteTransaction, Hbar, PrivateKey, TransactionId } from '@hashgraph/sdk';
import { getBytes } from 'ethers';
import { abi, address, checkFresh, contractCall, encodeRouterSwap, MAX_INPUT, mirror, readTestnetQuote, ROUTER, SWAP_GAS, SWAP_METHOD, TOKEN, units } from './quote.ts';
import { Journal, type Attempt, type Intent } from './journal.ts';
import { readSwapOutcome } from './swap-receipt.ts';
export { verifyTransfer, type ChainResult } from './swap-receipt.ts';

export const MAX_FEE = 200_000_000n;
const GAS_BUFFER = 100_000_000n;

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

export async function reconcile(journal: Journal, a: Attempt) {
  if (a.status === 'RECONCILED' || a.status === 'FAILED') return a;
  if (a.status === 'PREPARED') {
    if (Date.now() >= Date.parse(a.quote.expiresAt)) journal.transition(a, 'PREPARED', 'FAILED', { reason: 'Expired before broadcast was armed' });
    return journal.get(a.account, a.requestId)!;
  }
  const outcome = await readSwapOutcome(a);
  if (outcome) journal.transition(a, a.status, outcome.status,
    outcome.status === 'RECONCILED' ? { ...a.evidence, ...outcome.evidence } : outcome.evidence);
  return journal.get(a.account, a.requestId)!;
}

export function buildSwapTransaction(inputTinybar: string, data: string, txId: TransactionId) {
  return new ContractExecuteTransaction()
    .setContractId(ROUTER)
    .setPayableAmount(Hbar.fromTinybars(inputTinybar))
    .setGas(SWAP_GAS)
    .setFunctionParameters(getBytes(data))
    .setMaxTransactionFee(Hbar.fromTinybars(MAX_FEE.toString()))
    .setTransactionId(txId)
    .setRegenerateTransactionId(false)
    .setMaxAttempts(1);
}

export function dedicatedKey() {
  const secret = process.env.RUNWAY_HEDERA_PRIVATE_KEY;
  const type = process.env.RUNWAY_HEDERA_KEY_TYPE;
  if (!secret || (type !== 'ed25519' && type !== 'ecdsa')) throw new Error('Configure dedicated RUNWAY_HEDERA_PRIVATE_KEY and RUNWAY_HEDERA_KEY_TYPE (ed25519 or ecdsa)');
  let key: PrivateKey;
  try { key = type === 'ed25519' ? PrivateKey.fromStringED25519(secret) : PrivateKey.fromStringECDSA(secret); }
  catch { throw new Error('Invalid dedicated private key or key type'); }
  return key;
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
  const key = dedicatedKey();
  const [quote, wallet, association, networkFees] = await Promise.all([
    readTestnetQuote(inputTinybar), mirror<Treasury>('/accounts/' + account),
    mirror<{ tokens: Association[] }>('/accounts/' + account + '/tokens?token.id=' + TOKEN),
    mirror<{ fees: { transaction_type:string; gas:number }[] }>('/network/fees'),
  ]);
  const gasPrice = networkFees.fees.find(fee => fee.transaction_type === 'ContractCall')?.gas;
  if (!Number.isSafeInteger(gasPrice) || !gasPrice || gasPrice < 0 || BigInt(gasPrice) * BigInt(SWAP_GAS) > MAX_FEE) {
    throw new Error('GAS_RESERVE: estimated gas exceeds spike fee budget');
  }
  const treasury = preflight(account, wallet, association.tokens, key.publicKey.toStringRaw(), input);
  if (BigInt(quote.expectedOutputUnits) < requested) throw new Error('Refreshed quote is below the requested floor');
  const minOut = (BigInt(quote.minOutputUnits) > requested ? BigInt(quote.minOutputUnits) : requested).toString();
  const { data } = encodeRouterSwap(minOut, treasury.recipient, quote.expiresAt);
  const simulated = await contractCall(address(ROUTER),data,'latest',{ from:treasury.recipient, value:Number(input), gas:SWAP_GAS });
  const amounts: bigint[] = abi.decodeFunctionResult(SWAP_METHOD,simulated)[0];
  if (amounts.length !== 2 || amounts[0] !== input || amounts[1] < BigInt(minOut)) throw new Error('Swap preflight failed');
  const txId = TransactionId.generate(AccountId.fromString(account));
  const start = txId.validStart!;
  const intent: Intent = {
    account, requestId, inputTinybar, requestedMinOut, minOut, transactionId:txId.toString(),
    mirrorId:account + '-' + start.seconds + '-' + start.nanos.toString().padStart(9,'0'), data, quote, ...treasury,
  };
  return submitExactSwap(journal, intent, key, () => checkFresh(quote.observedAt));
}

export async function submitExactSwap(journal: Journal, intent: Intent, key: PrivateKey, recheck: () => void) {
  const { account, requestId, inputTinybar, data } = intent;
  const txId = TransactionId.fromString(intent.transactionId);
  const client = Client.forTestnet();
  try {
    client.setOperator(account, key);
    const transaction = buildSwapTransaction(inputTinybar, data, txId);
    recheck();
    journal.reserve(intent);
    let signed;
    try {
      const frozen = transaction.freezeWith(client);
      recheck();
      signed = await frozen.sign(key);
      recheck();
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
