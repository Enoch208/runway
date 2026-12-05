# ENSv2 Adversary discovery on Sepolia

RUNWAY can resolve an Adversary’s HTTPS endpoint and expected message signer from an ENS name. A live read on 5 December 2026 verified the Sepolia resolver path. A RUNWAY-controlled registration, published records, and a hosted signed exchange are still required for FR-13. [Agentic Markets ENS requirements](https://ethglobal.com/events/agenticmarkets/prizes)

## Public test result

At block **12274465**, the canonical Universal Resolver returned `isENSv2() == true`. For ENS Labs’ public control name `ur.integration-tests.eth`, it returned resolver `0x2Bb00420fc75aDf5A68F3d657348e01bA2fc708e`, ETH address `0x2222222222222222222222222222222222222222`, and an empty `agent-endpoint[runway-adversary]` text record. The address matches ENS’s published test vector. A separate live call to the application API raised `ENS_ENDPOINT_MISSING`. The probe issued only JSON-RPC reads and never contacted an agent. [Probe output and block hash](../evidence/ens-sepolia-read.json) · [Sepolia block](https://sepolia.etherscan.io/block/12274465) · [ENS test vector](https://docs.ens.domains/resolvers/universal/)

## Read API

```ts
import { resolveAdversary } from './packages/identity/index.ts';

const identity = await resolveAdversary(name);
// Promise<{ name: string, endpoint: string, signer: string, chainId: number, blockNumber: string, blockHash: string }>
```

Set `RUNWAY_ENS_RPC_URL` on the evaluation worker to a trusted HTTPS Sepolia JSON-RPC provider with EIP-1898 block-hash support. The API returns the ENSIP-15 normalized name, serialized HTTPS URL, checksummed ETH address, chain ID `11155111`, decimal block number and block hash. `signer` is the address the name resolves to. Possession of its key is established separately when the caller verifies a signature on the service response. The caller also checks its approved HTTPS origin and the addresses used for the outbound connection. [Name normalization](https://docs.ens.domains/ensip/15/) · [Block-hash calls](https://eips.ethereum.org/EIPS/eip-1898)

Each lookup reads the chain ID and latest header, obtains the canonical Universal Resolver proxy from ethers 6.17.0’s Sepolia configuration, and checks its ENSv2 marker. The two record reads share a single ENSIP-23 `resolve(dnsName, multicall([addr(node), text(node, key)]))`. Both the marker check and the resolution use the same block hash with `requireCanonical: true`. The read has a ten-second deadline, accepts blocks less than 120 seconds old with at most twelve seconds of future clock skew, and bypasses HTTP and application caching. An endpoint or signer rotation becomes visible on the next lookup whose head includes it. [Official deployments](https://docs.ens.domains/learn/deployments/) · [Universal Resolver V2](https://docs.ens.domains/ensv2/universal-resolver-v2/) · [ENSIP-23 multicall](https://docs.ens.domains/ensip/23/)

## Records to publish

| Record on the Adversary name | What to publish |
| --- | --- |
| ETH address, read via `addr(bytes32)` | The dedicated Adversary message key’s nonzero 20-byte Ethereum address. On the v2 Permissioned Resolver, use `setAddress(dnsName, 60, addressBytes)`. RUNWAY interprets this standard address as its expected signer. [Permissioned Resolver profiles](https://docs.ens.domains/ensv2/permissioned-resolver/) |
| `agent-endpoint[runway-adversary]` | The direct HTTPS challenge URL. ENSIP-26 (draft) defines `agent-endpoint[<protocol>]`, lists `mcp`, `a2a`, and `web`, and permits additional protocols. **`runway-adversary` is RUNWAY’s protocol identifier.** The worker reads this single key and accepts a DNS hostname on the default HTTPS port with a path and no credentials, query, or fragment. [Agent text records](https://docs.ens.domains/ensip/26/) |
| `agent-context` | Publish an inline description of the role, its capabilities, and the endpoint key for agent discovery. ENSIP-26 permits formats including text, Markdown and JSON. The direct RUNWAY lookup already knows the protocol. It does not interpret a description as instructions or follow a descriptor URI. [Agent text records](https://docs.ens.domains/ensip/26/) |

This integration uses onchain records. It reports `ENS_OFFCHAIN_UNSUPPORTED` for a CCIP-Read lookup. Missing resolver, missing endpoint, zero signer, and both records empty have distinct errors (`ENS_RESOLVER_MISSING`, `ENS_ENDPOINT_MISSING`, `ENS_SIGNER_MISSING`, and `ENS_RECORDS_MISSING`). A wildcard or inherited resolver can answer for a subname, so resolution alone cannot prove separate registration of that name. [ENSv2 hierarchy and resolution](https://docs.ens.domains/ensv2/universal-resolver-v2/)

The other agent-related proposals have distinct purposes and do not supply this API’s endpoint or signer.

| Proposal | Field and semantics |
| --- | --- |
| ENSIP-25 | A registry entry can claim an ENS name. The name attests the link through nonempty text at `agent-registration[<registry>][<agentId>]`. The registry component is the ERC-7930 interoperable address in hex. RUNWAY has no such registry attestation. [Registry verification](https://docs.ens.domains/ensip/25/) |
| ENSIP-28 | The `accounts[<chain-id>]` data record lists accounts. Each listing needs its own expiring EIP-712 consent proof at `accounts[<chain-id>][<lowercase-address>]`. `accounts-chains` optionally lists chains. This is a separate consent protocol. [ENS name owned accounts](https://docs.ens.domains/ensip/28/) |
| ENSIP-31 | `payment-preference` is a binary data record containing ordered ERC-7930 asset/chain entries. It describes accepted assets and chain preferences for each asset. [Payment preferences](https://docs.ens.domains/ensip/31/) |

## Registration prerequisites

1. Use a dedicated Sepolia registration wallet with test ETH for gas. For a new available `.eth` parent, obtain the current price from the v2 registrar, acquire test MockUSDC, approve the registrar for the fee, and complete commit/reveal within its commitment window. An existing controlled parent with subname issuance rights can serve the same purpose. [Sepolia app](https://sepolia.app.ens.domains/) · [Funding](https://docs.ens.domains/ensv2/tutorial-app-developers/#getting-test-funds) · [Registrar](https://docs.ens.domains/ensv2/eth-registrar/)
2. Issue the intended Adversary subname in the parent’s subregistry and retain its registration receipt. Determine the effective resolver for that name. On the Permissioned Resolver the writer needs the address and text setter roles for the corresponding records, or sufficient root roles. Use the DNS-encoded normalized name for v2 setters. [Write permissions](https://docs.ens.domains/ensv2/tutorial-app-developers/#who-can-write) · [Resolver setters](https://docs.ens.domains/ensv2/permissioned-resolver/)
3. Host the challenge service at its public URL with its dedicated message key, publish the records above, and configure the evaluation worker with the name, RPC and approved origin. The message signer can be unfunded. The registration wallet and private signing material stay outside the repository.
4. Retain both registration and record-update transaction references. Verify the deployed workflow accepts a signed reply, rejects a wrong signer, and discovers a changed record at a later block. The fixture tests cover rotation locally. A live project update and hosted invocation remain outstanding.

## Reproduce

From the repository root, after installing the frozen workspace lockfile:

```sh
node --test tests/identity.test.ts
export RUNWAY_ENS_RPC_URL=https://ethereum-sepolia.publicnode.com
node packages/identity/probe.ts
```

For a configured project name, read the same exported API used by the worker:

```sh
node --input-type=module -e 'import { resolveAdversary } from "./packages/identity/index.ts"; console.log(await resolveAdversary(process.env.RUNWAY_ADVERSARY_ENS_NAME));'
```
