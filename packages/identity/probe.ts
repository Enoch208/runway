// Reproducible, read-only control using the ENS Labs Universal Resolver test name.
import { endpointKey, readAdversaryRecords } from './sepolia.ts';

const record = await readAdversaryRecords('ur.integration-tests.eth');
console.log(JSON.stringify({
  observedAt: new Date().toISOString(),
  subject: 'ENS public integration test name',
  name: record.name,
  chainId: record.chainId,
  blockNumber: record.blockNumber,
  blockHash: record.blockHash,
  blockTimestamp: record.blockTimestamp,
  universalResolver: record.universalResolver,
  isENSv2: true,
  resolver: record.resolver,
  ethereumAddress: record.signer,
  endpointRecord: endpointKey,
  endpointPresent: record.endpoint !== '',
}, null, 2));
