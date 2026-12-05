import official from '@bloxchain/contracts/official-deployed-addresses.json' with { type: 'json' };
import {
  assertNetworkIsOfficial, getOfficialBasicMint, resolveOfficialNetwork, type OfficialAddressesFile,
} from '@bloxchain/sdk';
import { sepolia } from 'viem/chains';

export const chainId = sepolia.id;
export const network = resolveOfficialNetwork(official as OfficialAddressesFile, chainId);
assertNetworkIsOfficial(network);
export const mint = getOfficialBasicMint(network);
