import { dnsEncode, ensNormalize, Interface, namehash, Network, type EnsPlugin, ZeroAddress } from 'ethers';

export const chainId = 11155111;
export const endpointKey = 'agent-endpoint[runway-adversary]';
const universalResolver = Network.from(chainId).getPlugin<EnsPlugin>('org.ethers.plugins.network.Ens')?.universalResolver;

const abi = new Interface([
  'function isENSv2() view returns (bool)',
  'function resolve(bytes name, bytes data) view returns (bytes result, address resolver)',
  'function multicall(bytes[] data) view returns (bytes[])',
  'function addr(bytes32 node) view returns (address)',
  'function text(bytes32 node, string key) view returns (string)',
  'error ResolverNotFound(bytes name)',
  'error UnsupportedResolverProfile(bytes4 selector)',
  'error OffchainLookup(address sender, string[] urls, bytes callData, bytes4 callbackFunction, bytes extraData)',
]);

function normalizeName(input: string) {
  try {
    if (typeof input !== 'string' || input.length > 255) throw new Error();
    const name = ensNormalize(input);
    return { name, dnsName: dnsEncode(name, 255) };
  } catch {
    throw new Error('ENS_INVALID_NAME: expected an ENSIP-15 name of at most 255 characters');
  }
}

function revert(data: unknown, record: string): never {
  const selector = typeof data === 'string' ? data.slice(0, 10).toLowerCase() : '';
  if (selector === abi.getError('ResolverNotFound')!.selector) {
    throw new Error('ENS_RESOLVER_MISSING: no resolver for this name');
  }
  if (selector === abi.getError('OffchainLookup')!.selector) {
    throw new Error('ENS_OFFCHAIN_UNSUPPORTED: publish the Adversary records on Sepolia');
  }
  if (selector === abi.getError('UnsupportedResolverProfile')!.selector) {
    throw new Error(`ENS_RECORD_UNSUPPORTED: resolver does not support ${record}`);
  }
  throw new Error(`ENS_READ_FAILED: ${record}`);
}

function decodeRecord(method: 'addr' | 'text', bytes: string): string {
  const key = method === 'addr' ? 'addr(bytes32)' : endpointKey;
  // ENSIP-23 multicall returns encoded errors in individual result slots.
  if ((bytes.length - 2) % 64 !== 0) revert(bytes, key);
  try {
    const [value] = abi.decodeFunctionResult(method, bytes);
    return value;
  } catch {
    throw new Error(`ENS_RECORD_INVALID: invalid ABI result for ${key}`);
  }
}

/** Reads both records at one canonical block. Empty onchain records remain visible to the probe. */
export async function readAdversaryRecords(input: string) {
  const { name, dnsName } = normalizeName(input);
  const url = URL.parse(process.env.RUNWAY_ENS_RPC_URL ?? '');
  if (url?.protocol !== 'https:') throw new Error('ENS_RPC_CONFIG: set RUNWAY_ENS_RPC_URL to a trusted HTTPS Sepolia RPC');
  if (!universalResolver) throw new Error('ENS_RPC_CONFIG: Sepolia Universal Resolver missing from ethers');

  // Keep RPC credentials and untrusted revert payloads out of user-facing errors.
  const signal = AbortSignal.timeout(10_000);
  const rpc = async (method: string, params: unknown[], operation = method) => {
    let body;
    try {
      const response = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        cache: 'no-store', redirect: 'error', signal,
      });
      if (!response.ok) throw new Error();
      body = await response.json();
      if (body?.jsonrpc !== '2.0' || body.id !== 1) throw new Error();
    } catch {
      throw new Error(`ENS_RPC_UNAVAILABLE: ${operation}`);
    }
    if (body.error || body.result == null) revert(body.error?.data, operation);
    return body.result;
  };

  const [network, block] = await Promise.all([
    rpc('eth_chainId', []), rpc('eth_getBlockByNumber', ['latest', false]),
  ]);
  if (typeof network !== 'string' || network.toLowerCase() !== '0x' + chainId.toString(16)) {
    throw new Error('ENS_WRONG_CHAIN: Ethereum Sepolia required');
  }
  if (!/^0x[1-9a-f][0-9a-f]*$/i.test(block.number) || !/^0x[\da-f]{64}$/i.test(block.hash) ||
      !/^0x[\da-f]+$/i.test(block.timestamp)) throw new Error('ENS_BLOCK_INVALID: malformed Sepolia header');
  const timestamp = Number(BigInt(block.timestamp)) * 1000;
  const checkFreshness = () => {
    const age = Date.now() - timestamp;
    if (age < -12_000 || age >= 120_000) throw new Error('ENS_STALE_BLOCK: Sepolia head outside freshness window');
  };
  checkFreshness();
  const call = (data: string, operation: string) => rpc('eth_call', [
    { to: universalResolver, data }, { blockHash: block.hash, requireCanonical: true },
  ], operation);
  const node = namehash(name);
  const records = abi.encodeFunctionData('multicall', [[
    abi.encodeFunctionData('addr', [node]), abi.encodeFunctionData('text', [node, endpointKey]),
  ]]);
  const [marker, result] = await Promise.all([
    call(abi.encodeFunctionData('isENSv2'), 'isENSv2'),
    call(abi.encodeFunctionData('resolve', [dnsName, records]), 'resolve'),
  ]);
  if (marker !== abi.encodeFunctionResult('isENSv2', [true])) throw new Error('ENS_WRONG_DEPLOYMENT: expected ENSv2');

  let resolver: string, values: string[];
  try {
    const [bytes, address] = abi.decodeFunctionResult('resolve', result);
    resolver = address;
    [values] = abi.decodeFunctionResult('multicall', bytes);
    if (values.length !== 2) throw new Error();
  } catch {
    throw new Error('ENS_RECORD_INVALID: malformed Universal Resolver response');
  }
  if (resolver === ZeroAddress) throw new Error('ENS_RESOLVER_MISSING: no resolver for this name');
  const signer = decodeRecord('addr', values[0]);
  const endpoint = decodeRecord('text', values[1]);
  checkFreshness();
  return {
    name, signer, endpoint, chainId, blockNumber: BigInt(block.number).toString(),
    blockHash: String(block.hash), blockTimestamp: new Date(timestamp).toISOString(), universalResolver, resolver,
  };
}
