import { encodeFunctionData, keccak256, padHex, stringToHex } from 'viem';
import registryArtifact from './RiskSourceRegistry.json' with { type: 'json' };
import { chainId } from './catalog.ts';
import { falseWord, finalizedSepolia, requiredAddress, trueWord, verifyAccount } from './sepolia.ts';

/** WHATWG URL.href is also the serialization the worker must use for the actual HTTPS request. */
export function sourceIdForEndpoint(endpoint: string) {
  const url = URL.parse(endpoint);
  if (!/^https:\/\/[^/@?#\\]+(?:[/?]|$)/i.test(endpoint) || /[\s\\\u0000-\u001f\u007f]/u.test(endpoint) ||
      url?.protocol !== 'https:' || url.username || url.password || url.href.includes('#')) {
    throw new Error('Expected a full HTTPS risk endpoint without credentials or a fragment');
  }
  return keccak256(stringToHex(url.href));
}

export async function readSourceApproval(endpoint: string) {
  const sourceId = sourceIdForEndpoint(endpoint);
  const account = requiredAddress(process.env.RUNWAY_GOVERNANCE_ACCOUNT, 'RUNWAY_GOVERNANCE_ACCOUNT');
  const registry = requiredAddress(process.env.RUNWAY_GOVERNANCE_REGISTRY, 'RUNWAY_GOVERNANCE_REGISTRY');
  const block = await finalizedSepolia();
  const abi = registryArtifact.abi;
  const [, bytecode, authority, approval] = await Promise.all([
    verifyAccount(block, account),
    block.code(registry),
    block.word(registry, encodeFunctionData({ abi, functionName: 'account' })),
    block.word(registry, encodeFunctionData({ abi, functionName: 'sourceApproved', args: [sourceId] })),
  ]);
  if (bytecode !== registryArtifact.deployedBytecode) throw new Error('Registry runtime bytecode mismatch');
  if (authority !== padHex(account).toLowerCase()) throw new Error('Registry authority differs from configured Account');
  if (approval !== falseWord && approval !== trueWord) throw new Error('Malformed source approval');
  block.assertFresh();
  return {
    approved: approval === trueWord, chainId, blockNumber: block.blockNumber, blockHash: block.blockHash,
    registry, account, sourceId,
  };
}
