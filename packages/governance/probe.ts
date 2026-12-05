// Usage: pnpm --filter @runway/governance probe <public BasicFactory clone>
import basicAccountAbi from '@bloxchain/sdk/abi/BasicAccount';
import sdk from '@bloxchain/sdk/package.json' with { type: 'json' };
import contracts from '@bloxchain/contracts/package.json' with { type: 'json' };
import { encodeFunctionData, keccak256 } from 'viem';
import { chainId, mint, network } from './catalog.ts';
import { finalizedSepolia, requiredAddress, verifyAccount } from './sepolia.ts';

const account = requiredAddress(process.argv[2], 'public control clone address');
const block = await finalizedSepolia();
const [, factoryCode, implementationCode, period, floor, ceiling] = await Promise.all([
  verifyAccount(block, account),
  block.code(mint.factory), block.code(mint.implementation),
  block.word(account, encodeFunctionData({ abi: basicAccountAbi, functionName: 'getTimeLockPeriodSec' })),
  block.word(account, encodeFunctionData({ abi: basicAccountAbi, functionName: 'MIN_TIME_LOCK_PERIOD' })),
  block.word(account, encodeFunctionData({ abi: basicAccountAbi, functionName: 'MAX_TIME_LOCK_PERIOD' })),
]);
block.assertFresh();
console.log(JSON.stringify({
  subject: 'Public Bloxchain deployment and third-party control clone on Ethereum Sepolia',
  observedAt: new Date().toISOString(), sdkVersion: sdk.version, contractsVersion: contracts.version,
  chainId, catalog: network.catalog, blockTag: 'finalized', blockNumber: block.blockNumber,
  blockHash: block.blockHash, blockTimestamp: new Date(Number(block.timestamp) * 1000).toISOString(),
  factory: mint.factory, factoryRuntimeHash: keccak256(factoryCode),
  factoryImplementation: mint.implementation, implementationRuntimeHash: keccak256(implementationCode),
  publicControlClone: account, factoryIsClone: true, proxyMatchesImplementation: true,
  cloneTimeLockSeconds: BigInt(period).toString(),
  minTimeLockSeconds: BigInt(floor).toString(), maxTimeLockSeconds: BigInt(ceiling).toString(),
}, null, 2));
