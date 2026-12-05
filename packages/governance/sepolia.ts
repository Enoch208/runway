import basicFactoryAbi from '@bloxchain/sdk/abi/BasicFactory';
import { encodeFunctionData, getAddress, isAddress, padHex, zeroAddress, type Address, type Hex } from 'viem';
import { chainId, mint } from './catalog.ts';

const maxFinalizedAgeSeconds = 25n * 60n;
const quantity = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
export const falseWord = padHex('0x00');
export const trueWord = padHex('0x01');

export function requiredAddress(value: string | undefined, name: string): Address {
  if (!value || !isAddress(value) || getAddress(value) === zeroAddress) {
    throw new Error(`Governance requires a valid nonzero ${name}`);
  }
  return getAddress(value);
}

/** All state reads, including bytecode and factory lineage, share one EIP-1898 canonical block. */
export async function finalizedSepolia() {
  const url = URL.parse(process.env.RUNWAY_GOVERNANCE_RPC_URL ?? '');
  if (url?.protocol !== 'https:') throw new Error('Set RUNWAY_GOVERNANCE_RPC_URL to a trusted HTTPS Sepolia RPC');
  const signal = AbortSignal.timeout(15_000);
  const rpc = async (method: string, params: unknown[]) => {
    try {
      const response = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
        redirect: 'error', signal, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (body?.jsonrpc !== '2.0' || body.id !== 1 || body.error || body.result == null) throw new Error();
      return body.result;
    } catch {
      // RPC URLs, provider payloads and access tokens must stay server-side.
      throw new Error(`Governance RPC failed for ${method}`);
    }
  };
  const [network, block] = await Promise.all([
    rpc('eth_chainId', []), rpc('eth_getBlockByNumber', ['finalized', false]),
  ]);
  if (network !== '0x' + chainId.toString(16)) throw new Error('Governance requires Ethereum Sepolia');
  if (typeof block.number !== 'string' || !quantity.test(block.number) || BigInt(block.number) === 0n ||
      typeof block.timestamp !== 'string' || !quantity.test(block.timestamp) ||
      typeof block.hash !== 'string' || !/^0x[\da-f]{64}$/i.test(block.hash) || /^0x0+$/.test(block.hash)) {
    throw new Error('Malformed finalized Sepolia header');
  }
  const blockHash: string = block.hash;
  const timestamp = BigInt(block.timestamp);
  const assertFresh = () => {
    const age = BigInt(Math.floor(Date.now() / 1000)) - timestamp;
    if (age < -12n || age > maxFinalizedAgeSeconds) throw new Error('Finalized Sepolia block outside freshness window');
  };
  assertFresh();
  const at = { blockHash, requireCanonical: true };
  return {
    blockHash, blockNumber: BigInt(block.number).toString(), timestamp, assertFresh,
    async code(address: Address): Promise<Hex> {
      const bytes = await rpc('eth_getCode', [address, at]);
      if (typeof bytes !== 'string' || !/^0x(?:[\da-f]{2})+$/i.test(bytes)) throw new Error('Missing governance bytecode');
      return bytes.toLowerCase() as Hex;
    },
    async word(to: Address, data: Hex): Promise<Hex> {
      const result = await rpc('eth_call', [{ to, data }, at]);
      if (typeof result !== 'string' || !/^0x[\da-f]{64}$/i.test(result)) throw new Error('Malformed governance call result');
      return result.toLowerCase() as Hex;
    },
  };
}

export async function verifyAccount(block: Awaited<ReturnType<typeof finalizedSepolia>>, account: Address) {
  const [implementation, lineage, code] = await Promise.all([
    block.word(mint.factory, encodeFunctionData({ abi: basicFactoryAbi, functionName: 'implementation' })),
    block.word(mint.factory, encodeFunctionData({ abi: basicFactoryAbi, functionName: 'isClone', args: [account] })),
    block.code(account),
  ]);
  if (implementation !== padHex(mint.implementation).toLowerCase()) throw new Error('Official factory implementation mismatch');
  if (lineage !== trueWord) throw new Error('Account was not minted by the official Sepolia BasicFactory');
  const proxy = '0x363d3d373d3d3d363d73' + mint.implementation.slice(2).toLowerCase() + '5af43d82803e903d91602b57fd5bf3';
  if (code !== proxy) throw new Error('Account bytecode differs from the official factory clone');
}
