import { createHash } from 'node:crypto';
import { Interface } from 'ethers';
import { isoTime, type MirrorBlock } from './block.ts';

export const MIRROR = 'https://testnet.mirrornode.hedera.com/api/v1';
export const ROUTER = '0.0.19264';
export const FACTORY = '0.0.9959';
export const WHBAR = '0.0.15058';
export const TOKEN = '0.0.5449';
export const POOL = '0.0.2661044';
export const POOL_ADDRESS = '0x87664e55d9606657f049139ff654390a72657667';
export const ROUTER_CODE_HASH = '679317e7886a5610f67187ab208f70c3476541200fb517d04fd4bbf9f3047fb7';
export const MAX_INPUT = 10_000_000n; // 0.1 test HBAR
export const QUOTE_TTL = 30_000;
export const SLIPPAGE_BPS = 100n;
export const abi = new Interface([
  'function factory() view returns (address)',
  'function whbar() view returns (address)',
  'function getPair(address,address) view returns (address)',
  'function token0() view returns (address)',
  'function token1() view returns (address)',
  'function getReserves() view returns (uint112,uint112,uint32)',
  'function getAmountsOut(uint256,address[]) view returns (uint256[])',
  'function swapExactETHForTokens(uint256,address[],address,uint256) payable returns (uint256[])',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);

export function address(id: string) {
  if (!/^0\.0\.(0|[1-9]\d{0,18})$/.test(id)) throw new Error('Invalid testnet numeric entity ID');
  return '0x' + BigInt(id.slice(4)).toString(16).padStart(40, '0');
}

export const path = [address(WHBAR), address(TOKEN)];
export const SWAP_GAS = 350_000;
export const SWAP_METHOD = 'swapExactETHForTokens';

export function encodeRouterSwap(minOutput: string, recipient: string, expiresAt: string) {
  const deadlineSeconds = Math.floor(Date.parse(expiresAt) / 1000);
  const data = abi.encodeFunctionData(SWAP_METHOD, [minOutput, path, recipient, deadlineSeconds]);
  return { data, deadlineSeconds };
}
export function units(raw: string) {
  if (!/^[1-9]\d{0,18}$/.test(raw)) throw new Error('Amount must be a positive integer in atomic units');
  return BigInt(raw);
}

export function checkFresh(observedAt: string, now = Date.now()) {
  const age = now - Date.parse(observedAt);
  if (!Number.isFinite(age) || age < -5_000 || age >= QUOTE_TTL) throw new Error('QUOTE_EXPIRED');
}

export class MirrorError extends Error {
  status: number;
  constructor(status: number, endpoint: string) {
    super('Testnet mirror returned HTTP ' + status + ' for ' + endpoint.split('?')[0]);
    this.status = status;
  }
}

export async function mirror<T>(endpoint: string, payload?: object): Promise<T> {
  const response = await fetch(MIRROR + endpoint, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'content-type': 'application/json' } : {},
    body: payload ? JSON.stringify(payload) : undefined,
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new MirrorError(response.status, endpoint);
  return await response.json() as T;
}

export async function contractCall(to: string, data: string, block: string, options?: { from: string; value: number; gas: number }) {
  const response = await mirror<{ result: string }>('/contracts/call', { to, data, block, ...options });
  if (!/^0x[0-9a-f]+$/i.test(response.result)) throw new Error('Invalid contract result from testnet mirror');
  return response.result;
}

async function view(to: string, name: string, params: unknown[], block: string) {
  const data = abi.encodeFunctionData(name, params);
  return abi.decodeFunctionResult(name, await contractCall(to, data, block));
}

interface Contract { contract_id: string; evm_address: string; deleted: boolean; runtime_bytecode: string }
interface Token {
  token_id: string; decimals: string; symbol: string; deleted: boolean; type: string; pause_status: string;
  custom_fees: { fixed_fees: unknown[]; fractional_fees: unknown[] };
}

export async function routerOutputAtBlock(input: bigint, blockNumber: number) {
  if (input <= 0n || input > MAX_INPUT) throw new Error('Input outside testnet trade limit');
  const pin = '0x' + blockNumber.toString(16);
  const [amounts] = await view(address(ROUTER), 'getAmountsOut', [input, path], pin);
  if (amounts.length !== 2 || amounts[0] !== input || amounts[1] <= 0n) throw new Error('INSUFFICIENT_LIQUIDITY');
  return amounts[1] as bigint;
}

export function minimumTestnetOutput(output: bigint) {
  return output - output * SLIPPAGE_BPS / 10000n;
}

export async function readTestnetQuote(inputTinybar = '10000000', pinnedBlock?: MirrorBlock) {
  const input = units(inputTinybar);
  if (input > MAX_INPUT) throw new Error('POLICY_LIMIT: maximum spike trade is 0.1 test HBAR');
  const [block, router, pool, token] = await Promise.all([
    pinnedBlock ?? mirror<{ blocks: MirrorBlock[] }>('/blocks?limit=1&order=desc').then(head => head.blocks[0]),
    mirror<Contract>('/contracts/' + ROUTER), mirror<Contract>('/contracts/' + POOL), mirror<Token>('/tokens/' + TOKEN),
  ]);
  const observedAt = isoTime(block?.timestamp?.to ?? null);
  if (!block || !Number.isSafeInteger(block.number) || block.number < 0 || !/^0x[\da-f]{96}$/i.test(block.hash) || !observedAt) {
    throw new Error('Missing consensus block');
  }
  checkFresh(observedAt);
  const pin = '0x' + block.number.toString(16);
  const runtimeHash = createHash('sha256').update(Buffer.from(router.runtime_bytecode.slice(2), 'hex')).digest('hex');
  if (router.contract_id !== ROUTER || router.deleted !== false || router.evm_address !== address(ROUTER) || runtimeHash !== ROUTER_CODE_HASH ||
      pool.contract_id !== POOL || pool.deleted !== false || pool.evm_address !== POOL_ADDRESS || !pool.runtime_bytecode?.startsWith('0x60')) {
    throw new Error('Router or pool deployment differs from verified testnet configuration');
  }
  if (token.token_id !== TOKEN || token.decimals !== '6' || token.symbol !== 'USDC' || token.deleted !== false ||
      token.type !== 'FUNGIBLE_COMMON' || !['UNPAUSED', 'NOT_APPLICABLE'].includes(token.pause_status) ||
      token.custom_fees.fixed_fees.length || token.custom_fees.fractional_fees.length) throw new Error('Unsupported settlement token');
  const [factory, whbar, pair, token0, token1, reserves, output] = await Promise.all([
    view(router.evm_address, 'factory', [], pin), view(router.evm_address, 'whbar', [], pin),
    view(address(FACTORY), 'getPair', path, pin), view(POOL_ADDRESS, 'token0', [], pin), view(POOL_ADDRESS, 'token1', [], pin),
    view(POOL_ADDRESS, 'getReserves', [], pin), routerOutputAtBlock(input, block.number),
  ]);
  if (factory[0].toLowerCase() !== address(FACTORY) || whbar[0].toLowerCase() !== path[0] || pair[0].toLowerCase() !== POOL_ADDRESS ||
      token0[0].toLowerCase() !== path[1] || token1[0].toLowerCase() !== path[0]) throw new Error('Testnet route identity mismatch');
  const [settlementReserve, nativeReserve] = reserves as unknown as [bigint, bigint];
  if (nativeReserve <= 0n || settlementReserve <= output) {
    throw new Error('INSUFFICIENT_LIQUIDITY');
  }
  const expectedNoCosts = input * settlementReserve / nativeReserve;
  // Spread includes the published LP fee. Compare the executable quote to this pool's own spot ratio.
  if (output * 10000n < expectedNoCosts * 9900n || output > expectedNoCosts) throw new Error('Quote differs from pool spot by more than 1%');
  const floor = minimumTestnetOutput(output);
  checkFresh(observedAt);
  return {
    kind: 'READ_ONLY_QUOTE' as const, network: 'hedera:testnet' as const, protocol: 'SaucerSwap V1',
    inputTinybar, expectedOutputUnits: output.toString(), minOutputUnits: floor.toString(),
    tokenId: TOKEN, tokenSymbol: token.symbol, tokenDecimals: Number(token.decimals), whbarId: WHBAR,
    routerId: ROUTER, routerRuntimeSha256: runtimeHash, factoryId: FACTORY, poolId: POOL, poolEvmAddress: POOL_ADDRESS,
    poolReserveTinybar: nativeReserve.toString(), poolReserveTokenUnits: settlementReserve.toString(),
    blockNumber: block.number, blockHash: block.hash, observedAt, receivedAt: new Date().toISOString(),
    expiresAt: new Date(Date.parse(observedAt) + QUOTE_TTL).toISOString(), sourceUrl: MIRROR + '/contracts/call',
  };
}

export type TestnetQuote = Awaited<ReturnType<typeof readTestnetQuote>>;
