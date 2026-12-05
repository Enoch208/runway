import { isIP } from 'node:net';
import { ZeroAddress } from 'ethers';
import { endpointKey, readAdversaryRecords } from './sepolia.ts';

export interface AdversaryIdentity {
  name: string;
  endpoint: string;
  signer: string;
  chainId: number;
  blockNumber: string;
  blockHash: string;
}

function httpsEndpoint(value: string) {
  const url = URL.parse(value);
  const hostname = url?.hostname ?? '';
  const directHttps = /^https:\/\/[^/@?#\\]+(?:\/[^?#\\]*)?$/i;
  const dnsHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  if (!url || !directHttps.test(value) || /[\s\x00-\x1f\x7f]/u.test(value) ||
      value.length > 2048 || url.port || isIP(hostname) || hostname.length > 253 || !dnsHost.test(hostname) ||
      /\.(?:localhost|local|internal|arpa)$/i.test(hostname)) {
    throw new Error(`ENS_ENDPOINT_INVALID: ${endpointKey} must be a direct HTTPS URL on a public DNS host`);
  }
  return url.href;
}

export async function resolveAdversary(name: string): Promise<AdversaryIdentity> {
  const record = await readAdversaryRecords(name);
  if (!record.endpoint && record.signer === ZeroAddress) {
    throw new Error(`ENS_RECORDS_MISSING: ${endpointKey} and addr(bytes32) are empty for ${record.name}`);
  }
  if (!record.endpoint) throw new Error(`ENS_ENDPOINT_MISSING: ${endpointKey} is empty for ${record.name}`);
  if (record.signer === ZeroAddress) throw new Error(`ENS_SIGNER_MISSING: addr(bytes32) is zero for ${record.name}`);
  return {
    name: record.name, endpoint: httpsEndpoint(record.endpoint), signer: record.signer,
    chainId: record.chainId, blockNumber: record.blockNumber, blockHash: record.blockHash,
  };
}
