import { Interface } from 'ethers';
import { address, contractCall, mirror, MIRROR, MirrorError, QUOTE_TTL, TOKEN } from './quote.ts';
import { nanoseconds, isoTime, type MirrorBlock } from './block.ts';

export const RELAY = 'https://testnet.hashio.io/api';
const balanceAbi = new Interface(['function balanceOf(address) view returns (uint256)']);
const network = 'hedera:testnet' as const;

export async function settlementBalanceAtBlock(evmAddress: string, blockTag: string) {
  const data = balanceAbi.encodeFunctionData('balanceOf', [evmAddress]);
  const result = await contractCall(address(TOKEN), data, blockTag);
  return (balanceAbi.decodeFunctionResult('balanceOf', result)[0] as bigint).toString();
}
type Freshness = 'FRESH' | 'STALE' | 'CLOCK_SKEW' | 'UNKNOWN';
type AssociationState = 'ASSOCIATED' | 'NOT_ASSOCIATED' | 'UNAVAILABLE';

function source(url: string, consensus: string | null, receivedAt: string, reason: string | null) {
  const observedAt = isoTime(consensus);
  let freshness: Freshness = 'UNKNOWN';
  if (observedAt) {
    const age = Date.parse(receivedAt) - Date.parse(observedAt);
    freshness = age < -5000 ? 'CLOCK_SKEW' : age >= QUOTE_TTL ? 'STALE' : 'FRESH';
  }
  return { network, url, consensusTimestamp: consensus, observedAt, receivedAt, freshness, reason };
}

function reasonFor(error: unknown) {
  if (error instanceof MirrorError) return 'MIRROR_HTTP_' + error.status;
  return 'SOURCE_UNAVAILABLE';
}

async function observation<T>(get: () => Promise<T>) {
  try { return { value: await get(), reason: null, receivedAt: new Date().toISOString() }; }
  catch (error) { return { value: null, reason: reasonFor(error), receivedAt: new Date().toISOString() }; }
}

interface Account { account: string; deleted: boolean; evm_address: string | null; created_timestamp: string }
interface Relationship { token_id: string; decimals: number; created_timestamp: string; freeze_status: string; kyc_status: string }

async function nativeAtBlock(account: string, block: string) {
  const response = await fetch(RELAY, {
    method: 'POST', headers: { 'content-type':'application/json' }, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10_000),
    body: JSON.stringify({ jsonrpc:'2.0', id:1, method:'eth_getBalance', params:[account,block] }),
  });
  if (!response.ok) throw new Error('Testnet relay unavailable');
  const result = await response.json() as { id:number; result?:string };
  if (result.id !== 1 || !result.result || !/^0x[\da-f]+$/i.test(result.result)) throw new Error('Invalid balance result');
  const weibar = BigInt(result.result);
  if (weibar % 10_000_000_000n !== 0n) throw new Error('Balance cannot be represented in tinybars');
  return (weibar / 10_000_000_000n).toString();
}

export function isTestnetAccountId(value: string | null): value is string {
  return value !== null && /^0\.0\.[1-9]\d{0,17}$/.test(value);
}

export async function readTestnetSnapshot(accountId: string) {
  if (!isTestnetAccountId(accountId)) throw new Error('Use a numeric Hedera testnet account ID, such as 0.0.1234');
  const accountPath = '/accounts/' + accountId + '?transactions=false';
  const headPath = '/blocks?limit=1&order=desc';
  const relationPath = '/accounts/' + accountId + '/tokens?token.id=' + TOKEN;
  const [account, head, relationship] = await Promise.all([
    observation(() => mirror<Account>(accountPath)),
    observation(() => mirror<{ blocks:MirrorBlock[] }>(headPath)),
    observation(() => mirror<{ tokens:Relationship[]; links:{next:string|null} }>(relationPath)),
  ]);
  const wallet = account.value;
  const accountStatus = wallet?.account === accountId && wallet.deleted === false ? 'ACTIVE' :
    wallet?.deleted === true ? 'DELETED' : account.reason === 'MIRROR_HTTP_404' ? 'NOT_FOUND' : 'UNAVAILABLE';
  const evmAddress = wallet?.evm_address ?? address(accountId);
  const block = head.value?.blocks?.[0];
  const timestamp = block?.timestamp?.to ?? null;
  const blockNanos = nanoseconds(timestamp);
  const accountCreated = nanoseconds(wallet?.created_timestamp ?? null);
  let prerequisite: string | null = null;
  if (accountStatus !== 'ACTIVE') prerequisite = 'ACCOUNT_' + accountStatus;
  else if (!/^0x[\da-f]{40}$/i.test(evmAddress)) prerequisite = 'INVALID_EVM_ADDRESS';
  else if (!block || !Number.isSafeInteger(block.number) || block.number < 0 || blockNanos === null) prerequisite = head.reason ?? 'BLOCK_UNAVAILABLE';
  else if (accountCreated === null || accountCreated > blockNanos) prerequisite = 'ACCOUNT_HISTORY_UNAVAILABLE';

  const rows = relationship.value?.tokens;
  const relation = rows?.find(row => row.token_id === TOKEN && row.decimals === 6);
  let association: AssociationState = 'UNAVAILABLE';
  if (accountStatus === 'ACTIVE' && Array.isArray(rows) && relationship.value?.links?.next === null) {
    if (rows.length === 0) association = 'NOT_ASSOCIATED';
    else if (rows.length === 1 && relation) association = 'ASSOCIATED';
  }
  const blockTag = Number.isSafeInteger(block?.number) ? '0x' + block!.number.toString(16) : null;
  const empty = (reason: string) => ({ value:null, reason, receivedAt:new Date().toISOString() });
  const associationCreatedAt = isoTime(relation?.created_timestamp ?? null);
  const associationCreated = nanoseconds(relation?.created_timestamp ?? null);
  let tokenReason = prerequisite;
  if (!tokenReason) {
    if (association === 'NOT_ASSOCIATED') tokenReason = 'TOKEN_NOT_ASSOCIATED';
    else if (association !== 'ASSOCIATED') tokenReason = 'ASSOCIATION_UNAVAILABLE';
    else if (associationCreated === null || blockNanos === null || associationCreated > blockNanos) tokenReason = 'ASSOCIATION_HISTORY_UNAVAILABLE';
  }
  const [native, settlement] = await Promise.all([
    prerequisite || !blockTag ? empty(prerequisite ?? 'BLOCK_UNAVAILABLE') : observation(() => nativeAtBlock(evmAddress, blockTag)),
    tokenReason || !blockTag ? empty(tokenReason ?? 'BLOCK_UNAVAILABLE') : observation(() => settlementBalanceAtBlock(evmAddress, blockTag)),
  ]);

  return {
    kind:'READ_ONLY_SNAPSHOT' as const, network, accountId, accountStatus, evmAddress,
    accountSource:source(MIRROR + accountPath,null,account.receivedAt,account.reason),
    blockNumber:block?.number ?? null, blockHash:block?.hash ?? null, blockSource:source(MIRROR + headPath,timestamp,head.receivedAt,head.reason),
    native:{ balanceTinybar:native.value, decimals:8, source:source(RELAY,native.value === null ? null : timestamp,native.receivedAt,native.reason) },
    settlement:{
      tokenId:TOKEN, symbol:'USDC', decimals:6, balanceUnits:settlement.value,
      source:source(MIRROR + '/contracts/call',settlement.value === null ? null : timestamp,settlement.receivedAt,settlement.reason),
      association, associationCreatedAt, freezeStatus:relation?.freeze_status ?? null, kycStatus:relation?.kyc_status ?? null,
      associationSource:source(MIRROR + relationPath,null,relationship.receivedAt,relationship.reason ?? (association === 'UNAVAILABLE' ? 'ASSOCIATION_UNAVAILABLE' : null)),
    },
  };
}

export type TestnetSnapshot = Awaited<ReturnType<typeof readTestnetSnapshot>>;
