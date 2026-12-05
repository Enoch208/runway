# ParticleCS governance for RUNWAY risk sources

**Status, December 5, 2026.** RUNWAY has a compiled risk-source registry, an offline rehearsal with the released Bloxchain contracts, and a finalized public Sepolia read of the official deployment. A RUNWAY-owned Account, its registry, permitted and denied Sepolia receipts, and a live worker trace are pending. The ParticleCS prize remains unqualified. [Public read](../evidence/particlecs-sepolia-read.json) · [Sponsor requirements](https://ethglobal.com/events/agenticmarkets/prizes)

## What the Account controls

A separate Sepolia BasicAccount controls which supplemental risk endpoints RUNWAY can consume. The worker still applies its own endpoint and data checks. Hedera treasury authority stays with the Hedera operator. The current supplemental pack supplies synthetic invoice stress for simulation. [Worker policy](../packages/agents/risk-source.ts)

The registry constructor asks the official Sepolia BasicFactory whether it minted the specified Account. The only setter, `setSourceApproval(bytes32,bool)` (selector `0x5765593a`), checks `msg.sender == account`. The deployer has no update privilege. The BasicAccount inherits GuardController, and its linked EngineBlox library issues an external `CALL` in the clone's context. This makes the approved clone the caller seen by the registry. All source IDs start denied. Each authorized approval or revocation emits `SourceApprovalSet`. [Registry source](../packages/governance/RiskSourceRegistry.sol) · [BasicAccount](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/abd8b0e8d22c20b556338217b4f3225374c655c4/contracts/account/BasicAccount.sol) · [EngineBlox](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/abd8b0e8d22c20b556338217b4f3225374c655c4/contracts/core/lib/EngineBlox.sol)

The source ID is Ethereum Keccak-256 of the UTF-8 bytes of the WHATWG URL's `href`. The input must be a full HTTPS endpoint. Path case and trailing slashes matter. For example, `https://risk.example/scenarios` hashes to `0x1ea8149a18edf36356df9f76c46406e100069ebc74a101053637b367ce98d1a3`. Govern the complete endpoint the worker will fetch. Its current URL policy accepts direct public DNS endpoints without query strings or fragments. [Reader and hash function](../packages/governance/index.ts) · [Worker validation](../packages/agents/risk-pack.ts)

## Reproduce the build and public read

Use the repository's Node and pnpm versions. The lockfile pins the public releases checked on December 5, `@bloxchain/sdk@2.0.2` and `@bloxchain/contracts@2.0.0`. The SDK resolves Ethereum Sepolia, chain ID `11155111`, from the contracts package's `createx-v1.1.0` catalog. [SDK release](https://www.npmjs.com/package/@bloxchain/sdk/v/2.0.2) · [Contracts release](https://www.npmjs.com/package/@bloxchain/contracts/v/2.0.0)

```sh
pnpm install --frozen-lockfile
pnpm --filter @runway/governance check
node --test tests/governance.test.ts

export RUNWAY_GOVERNANCE_RPC_URL=https://ethereum-sepolia.publicnode.com
pnpm --filter @runway/governance probe 0xAdbC3a4A3CD29F987e966394048f50b3D1754a94
```

`check` recompiles the registry with solc 0.8.39, Cancun, optimizer enabled at 200 runs, and compares its ABI, creation bytecode and runtime bytecode with the checked-in artifact. Run `pnpm --filter @runway/governance compile` to regenerate it after a source change. The test runs an in-memory EVM with the linked Bloxchain release bytecode, ephemeral role wallets and a one-day test clock advance. It exercises both signed setup batches, request, review, rejection and revocation. [Artifact](../packages/governance/RiskSourceRegistry.json) · [Offline rehearsal](../packages/governance/rehearse.mjs)

The probe uses only public RPC reads. At finalized block **12,274,469**, the factory pointed to the published implementation and recognized the supplied third-party control clone. The clone's runtime pointed to that implementation. Its configured delay was 172,800 seconds. The probe takes the control address as a command-line argument to keep it out of the worker's deployment settings. [Block](https://sepolia.etherscan.io/block/12274469) · [Factory](https://sepolia.etherscan.io/address/0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8) · [Implementation](https://sepolia.etherscan.io/address/0xcD82b509a099B69e612eBC8c20bBe9f900b17402) · [Control clone](https://sepolia.etherscan.io/address/0xAdbC3a4A3CD29F987e966394048f50b3D1754a94)

## Worker configuration and result

| Server setting | Value |
| --- | --- |
| `RUNWAY_GOVERNANCE_RPC_URL` | Trusted HTTPS Ethereum Sepolia RPC supporting the `finalized` tag and EIP-1898 canonical block-hash references for `eth_call` and `eth_getCode` |
| `RUNWAY_GOVERNANCE_ACCOUNT` | RUNWAY's factory-minted BasicAccount clone |
| `RUNWAY_GOVERNANCE_REGISTRY` | RUNWAY's deployed RiskSourceRegistry address |
| `RUNWAY_RISK_SOURCE_URL` | Exact HTTPS resource to check before fetching the supplemental pack |

`readSourceApproval(endpoint)` returns `{ approved, chainId, blockNumber, blockHash, registry, account, sourceId }`. The block number is a decimal string. Each invocation checks the chain and reads a fresh finalized header. All code and contract reads use its hash with `requireCanonical: true`. The reader checks the official factory's implementation and mint record, the clone runtime, the registry's exact compiled runtime, its configured authority and the approval word. RUNWAY allows up to 25 minutes of finality lag and 12 seconds of clock skew. It checks freshness again before returning. A verified denial returns `approved: false`. A stale block, RPC error or invalid binding throws, so the worker skips the source. [Sepolia checks](../packages/governance/sepolia.ts) · [Worker tests](../tests/risk-source.test.ts)

Once the RUNWAY addresses exist, inspect the worker's read from the repository root with the four server settings above.

```sh
node --input-type=module -e 'import { readSourceApproval } from "./packages/governance/index.ts"; console.log(await readSourceApproval(process.env.RUNWAY_RISK_SOURCE_URL))'
```

## Sepolia steps after the acceptance gates open

1. **Mint the Account.** The initial owner calls the catalog's `BasicFactory.cloneBlox` or `cloneBloxDeterministic` on Sepolia for itself. Use distinct owner, broadcaster and recovery wallets and a time lock between 86,400 and 7,776,000 seconds. For the SDK factory constructor use `basicFactorySendGasLimit(network)`, which reads the network-specific gas limit. Record the successful receipt and clone address from the factory's `BloxCloned` event. Check `isClone` and the clone's current roles and time lock. [Official mint guide](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)
2. **Deploy and bind the registry.** Deploy the compiled artifact with the RUNWAY clone as its only constructor argument. Record the creation receipt and publish the source, compiler settings, registry and Account addresses. Set the server environment. Verify that the intended source currently reads denied.
3. **Configure the new Account.** Call `registryPolicy(publicClient, registry, operator, reviewer)` with two distinct dedicated wallets. It produces unsigned `guard` and `roles` execution parameters. The owner reviews and EIP-712 signs each self-targeted setup batch. A separate broadcaster submits `guardConfigBatchRequestAndApprove` first and then `roleConfigBatchRequestAndApprove`. Confirm the matching inner `COMPLETED` outcome for each batch. For a partially configured Account, inspect current schema, targets and grants before retrying. Duplicate adds can revert. The rehearsal shows the exact signed payload construction. [SDK policy encoding](../packages/governance/policy.ts) · [Setup and execution example](../packages/governance/rehearse.mjs)
4. **Request an update.** The guard batch registers the setter for `RUNWAY_SOURCE_APPROVAL` and allowlists only the deployed registry for it. The role batch grants `RUNWAY_OPERATOR` delayed request permission on the setter and its request handler. `RUNWAY_REVIEWER` receives delayed approve and cancel permissions on the setter and their respective handlers. Verify the wallet assignments, whitelist and grants using role-authorized reads. The operator calls `executeWithTimeLock(registry, 0, setter, encodedArgs, gasLimit, operationType)`. Encode only the `bytes32 sourceId, bool approved` arguments and use the Keccak-256 hash of `RUNWAY_SOURCE_APPROVAL` as the operation type. Save the request receipt, Account transaction ID and its on-chain `releaseTime`.
5. **Review and collect the permitted receipt.** The reviewer checks the target, source ID, proposed boolean and release time. Direct approval via `approveTimeLockExecution(txId)` must wait until that on-chain time. The reviewer can cancel a pending update. The protocol separately supports signed meta-approval without the direct delay. The registry policy grants the setter only delayed actions. Allow at least one day from the request plus finality and demo time. Record the successful outer receipt, the matching Account's inner `COMPLETED` record and the registry's `SourceApprovalSet` log. Read the resulting value after finality and run a worker evaluation that consumes the approved source. Revocation uses the same delayed workflow with `approved = false`. [GuardController source](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/abd8b0e8d22c20b556338217b4f3225374c655c4/contracts/core/execution/GuardController.sol)
6. **Collect the denied receipt and finish submission.** With test ETH and explicit authorization for the live demonstration, submit a request through the Account from a wallet lacking request permission. A wallet's preflight refusal alone produces no receipt. Capture the mined status-0 transaction, actor, target, calldata and decoded permission error, and verify the source state at finality. Link both transaction receipts and the worker trace in the public repository and the 2–4 minute demo. Submit the repository and root feedback-file URLs to the builder form, then record its completion. The form and these transactions are pending. [Builder feedback](../FEEDBACK.md) · [Official form](https://forms.gle/DKkTisEkeEeh7nay7)
