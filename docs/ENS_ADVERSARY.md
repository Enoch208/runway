# ENS-discovered Adversary

**Activity & evidence → Check ENS records** displays the configured Adversary’s name, public HTTPS endpoint, Ethereum signing address and Sepolia block. With no configured name it reports that status immediately. **Decision explorer → Compare with agents** makes a fresh lookup for the Adversary on each evaluation. Once a reply is authenticated, the deterministic planner applies the bounded invoice stress to every candidate.

The worker reads the ENSIP-26 text key `agent-endpoint[runway-adversary]` and the Ethereum address returned by `addr(bytes32)` at one canonical Sepolia block. The protocol identifier `runway-adversary` describes this project’s signed-JSON service. The worker uses the endpoint in the record, including its path. The approved origin limits where the worker can send the quantitative simulation input. [ENSIP-26](https://docs.ens.domains/ensip/26/) · [Sepolia resolver and live probe](ENS_RESOLUTION.md)

## Worker and service configuration

| Process | Settings |
| --- | --- |
| RUNWAY evaluation worker | Set `RUNWAY_ADVERSARY_ENS_NAME` to the registered name, `RUNWAY_ENS_RPC_URL` to a trusted HTTPS Sepolia RPC that accepts EIP-1898 block hashes, and `RUNWAY_ADVERSARY_HTTPS_ORIGIN` to the exact allowed HTTPS origin with no trailing slash or path. The existing model settings enable the local Strategist. |
| Adversary service | Set the same `RUNWAY_ADVERSARY_ENS_NAME`, the exact published `RUNWAY_ADVERSARY_SERVICE_URL` including its challenge path, and the existing model credentials. Set `RUNWAY_ADVERSARY_MESSAGE_KEY` privately to a dedicated unfunded EOA key corresponding to the name’s Ethereum address. The service uses it only to sign a simulation reply. |
| Model-call quota | Use persistent `RUNWAY_STATE_DIR` and set `RUNWAY_MODEL_EVALUATIONS_PER_HOUR` for each service. If the worker and service share one quota database, a comparison can consume two admissions, one for the evaluation and one for the remote challenge. |

For the PRD’s public lookup, `GET /v1/agents/<name>/resolve` accepts an ENS name and returns the records with `verification: "RECORDS_ONLY"` when both are present. It reads Sepolia without contacting the endpoint. The workspace’s `GET /api/agents/adversary/resolve` also checks the configured role and approved origin.

The service route in this application is `POST /api/agents/adversary/challenge`. Publish its full deployed HTTPS URL as the text record when a project name and service are available. Both services may be on the same domain. A path change on the same approved origin takes effect at the next lookup. Moving to a different origin also requires updating the worker’s approved origin. Configuration variable names are listed in the [environment example](../.env.example).

## Signed response and replay

1. The worker creates a fresh nonce and 45-second challenge. It binds the role, ENS name, endpoint, chain, block number, block hash and digest of the quantitative context into the challenge. The payload omits operator names, obligation labels and credentials.
2. The worker POSTs to the resolved endpoint. The transport requires public DNS answers, checks the addresses used by the TLS connection, rejects redirects, limits the reply to 16 KiB and times out after 20 seconds.
3. The service validates the request and bounds the model’s response. It signs the canonical JSON containing the challenge, model and output digest using EIP-191. The worker recovers the signer against the resolved address and checks the reply’s expiry before passing it to the planner. An unavailable record or invalid reply appears in the role trace. The deterministic evaluation remains usable.
4. Use **Activity & evidence → Download evidence**, then run `pnpm replay <downloaded-file>`. Replay checks the local bundle digest, recomputes the simulation and verifies each recorded Adversary signature against the recorded address. An independently supplied digest can also be passed as the second argument. Independent verification of the historical name-to-address binding requires the corresponding Sepolia state.

## Evidence available now

The [live Sepolia observation](../evidence/ens-sepolia-read.json) records ENS Labs’ public resolver test name and its address. That name had an empty RUNWAY endpoint record. The [integration tests](../tests/discovered-adversary.test.ts) use a temporary signing key and controlled records to exercise endpoint rotation, a signed stress that affects the simulation, invalid-signer rejection and offline replay. Run them with `node --test tests/discovered-adversary.test.ts tests/identity.test.ts`.

RUNWAY has no registered agent name in this checkout. A hosted call through a RUNWAY name and a real on-chain record update are outstanding judging evidence. Hedera access during this integration was read-only. ParticleCS governance of supplemental risk sources remains a separate stretch milestone. [Sponsor matrix](SPONSOR_MATRIX.md)
