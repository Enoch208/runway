# RUNWAY

RUNWAY checks whether a Hedera treasury can cover dated payments over the next 72 hours. The local workspace compares holding HBAR with a range of swap sizes and shows the deadline, policy limit or stressed invoice behind each decision. The recorded testnet run shows how the Strategist and Adversary changed a swap size, what the operator approved, and how much test USDC reached the treasury.

## Recorded Smartest DeFi Agent demo

Open the live demo and follow the recorded swap from the agents’ decision to the operator’s approval. [RUNWAY landing page](https://runway-treasury.vercel.app/) · [Decision replay](https://runway-treasury.vercel.app/workspace#settled) · [Recorded approval](https://runway-treasury.vercel.app/workspace#settled/approval)

On Hedera testnet, treasury `0.0.11758747` held HBAR and needed USDC for a demo invoice. The Strategist proposed additional trade sizes. The Adversary tested an extra obligation equal to 2.5% of the invoice. RUNWAY selected a swap of **0.05244558 test HBAR** with a minimum return of **0.123001 test USDC**. SaucerSwap delivered **0.124243 test USDC** to the treasury. [Swap on HashScan](https://hashscan.io/testnet/transaction/0.0.11758747-1796565267-672140911)

Hedera Consensus Service topic `0.0.11763100` records the decision before the swap in message 1 and the linked execution in message 2. [Topic messages on HashScan](https://hashscan.io/testnet/topic/0.0.11763100/messages) · [Replay and settlement evidence](evidence/settled-treasury-swap.json) · [Demo walkthrough](docs/HEDERA_DEMO_SCRIPT.md)

## Architecture

The [Next.js workspace](apps/web) displays treasury decisions and their evidence. The [agent layer](packages/agents) obtains proposals from the Strategist and Adversary. The [simulator](packages/simulator) and [optimizer](packages/optimizer) evaluate treasury plans against balances, payment deadlines and policy limits.

For the live testnet path, the [Hedera integration](packages/hedera/src) reads the treasury and SaucerSwap quote, evaluates the agents’ proposals and simulates the selected router call. The [operator flow](packages/hedera/src/treasury-swap.ts) handles approval, execution and settlement. The [replay verifier](packages/hedera/src/rehearsal-replay.ts) checks the saved decision independently.

## Run locally

Use Node 24.14+ (24.x) and pnpm 10.33.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Next.js. The landing page is at `/` and the interactive treasury at `/workspace`. The default workspace works without credentials. Its portfolio, payment schedule and shocks are synthetic. The testnet quote reader uses public mirror data and requires no signer.

```sh
pnpm quote
# Example public pool account for the read-only balance command
node packages/hedera/src/cli.ts snapshot 0.0.2661044
pnpm test
pnpm typecheck
pnpm build
pnpm exec playwright install chromium
pnpm test:web
pnpm benchmark
node packages/evidence/cli.ts demo /tmp/runway-decision.json
pnpm replay /tmp/runway-decision.json
```

Use a fresh filename for each exported decision. The [benchmark and replay guide](benchmarks/README.md) covers custom inputs and independent digest verification.

## How a decision is made

1. The planner starts from separately accounted free and reserved balances, applies conservative constant-product swap estimates and pays obligations in deadline order. Unpaid amounts carry forward.
2. It ranks bounded alternatives by feasibility and modeled cost. Every mandatory stress must pass. A safe treasury can hold. A gap that exceeds policy produces an escalation.
3. Optional Strategist and Adversary calls can add sizes or a bounded invoice shock. The deterministic simulator evaluates every proposal. The web service has read-only chain access.
4. The exported local decision bundle contains inputs, scenarios, candidate sizes, rankings and a SHA-256 digest. The replay CLI recalculates the result.

To enable the model roles, set `RUNWAY_MODEL` and `RUNWAY_MODEL_API_KEY` in the web process or an ignored `apps/web/.env.local`. Set `RUNWAY_MODEL_ENDPOINT` for an alternative HTTPS chat-completions provider with JSON-object support. The worker admits ten evaluations per clock hour by default, each with at most two calls. Use a persistent `RUNWAY_STATE_DIR` for its SQLite counter. Missing credentials, a spent quota or invalid replies are shown as degraded evaluations. The [configuration example](.env.example) lists the non-secret defaults.

## Testnet status

Open **Workspace → Testnet rehearsal**, enter a public Hedera testnet account, and choose **Run rehearsal**. RUNWAY reads its HBAR and test USDC balances and a SaucerSwap V1 quote at one block. It compares the same illustrative invoice due in seven days and in 24 hours. Each case shows the planner's choice and the shortfall if the treasury holds. The account field starts with the public treasury of the test USDC token. The rehearsal requires no wallet or credentials. [Rehearsal details and recorded run](docs/HEDERA_SPIKE.md#rehearse-an-invoice-deadline)

For a separate read-only rehearsal, enter public example account `0.0.1390`. For an agent-assisted decision, choose the invoice deadline and maximum HBAR amount under **Agent-assisted rehearsal**, then select **Run with agents**. The workspace shows the baseline, each role's contribution, the refreshed decision and the result of simulating its exact router call. **Swap approval review** shows the exact fee ceiling, expiry and any blockers. Choose **Download replay**, then run `pnpm replay <downloaded-file.json>` to verify the decision or `pnpm review prepare <downloaded-file.json>` to inspect the local review. The public example is blocked from acknowledgment. [Agent rehearsal guide](docs/HEDERA_SPIKE.md#run-with-the-strategist-and-adversary) · [Operator review](docs/HEDERA_SPIKE.md#review-an-agent-selected-swap)

For your own treasury, `pnpm treasury check .runway/treasury.json` evaluates the operator-supplied invoice and shows the exact proposed swap. `pnpm treasury run .runway/treasury.json` asks for local confirmation of a fresh decision digest before signing. The terminal prints the confirmed HashScan link after reconciliation. [Account setup and exact approval](docs/HEDERA_SPIKE.md#approve-the-exact-treasury-swap)

The [testnet spike guide](docs/HEDERA_SPIKE.md) covers balances, the quote reader and the isolated execution CLI. The [recorded testnet quote](evidence/testnet-quote.json) contains the router, pool, token, timestamp and cross-check against Hashio at the same block. It records zero signatures and zero submissions. New quotes are observable at `GET /api/testnet/quote`. Synthetic planning and the isolated operator CLI have separate entry points.

The Adversary can now be discovered through ENSv2 on Sepolia. In the workspace, open **Activity & evidence → Check ENS records** to inspect the configured identity. **Decision explorer → Compare with agents** resolves the records again and verifies the remote role’s signature before applying its response. This checkout has no registered RUNWAY name. A [public Sepolia observation](evidence/ens-sepolia-read.json) and a [signed integration test](tests/discovered-adversary.test.ts) cover the resolver and decision path separately. The [ENS Adversary guide](docs/ENS_ADVERSARY.md) describes configuration and replay.

### Hedera HCS-14 agent identity

Open **Activity & evidence → Check Hedera identity** to inspect the Adversary’s Universal Agent ID (UAID) and download the profile check. The challenge service links to its identity report at `GET /api/agents/adversary/identity`. An operator with an existing RUNWAY testnet profile can pin its account and topic in `RUNWAY_HCS14_PROFILE_ACCOUNT_ID` and `RUNWAY_HCS14_PROFILE_TOPIC_ID` to check the binding through the mirror node. The public endpoint accepts no caller-selected pins. Set the public HTTPS challenge URL in `RUNWAY_ADVERSARY_SERVICE_URL` to derive the deployment’s UAID. The default preview uses the local development service.

`pnpm hcs14 preview` prints the local identity offline. `pnpm hcs14 check` reports the binding and exits successfully only when it verifies. With the same independent pins, `pnpm hcs14 verify <report.json>` repeats a successful report’s mirror reads at its recorded block. RUNWAY has no published profile in this checkout. A separate public observation follows a third-party account’s memo to its agent profile and checks the bytes against the profile topic’s hash. [HCS-14 guide](docs/HCS14.md) · [Third-party testnet evidence](evidence/hcs14-testnet-profile-read.json)

### Hedera HCS decision and execution history

Open **Activity & evidence → Prepare decision commitment** to replay the current decision, inspect its proposed HCS message and download the exact bytes named by its SHA-256. Agent evaluations include the same preview. The public sample contains the built-in synthetic treasury. Edited simulations and specialist evaluations are available as local downloads. [Canonical sample](apps/web/public/evidence/36add9c2896e86558d8ae917c1b85efdf7ee324b8dcb62b2bbaf7b0b5c357b3b.json)

```sh
pnpm hcs prepare apps/web/public/evidence/36add9c2896e86558d8ae917c1b85efdf7ee324b8dcb62b2bbaf7b0b5c357b3b.json .runway/hcs
```

This stores the canonical artifact locally and prints the proposed single HCS message. With an independently obtained testnet topic and sequence, run `pnpm hcs verify-decision <canonical-file> <topic> <sequence>` to replay the file and compare it with the exact bytes at that position on the mirror. For repeated publications of the same decision, pass all observed sequence numbers. The verifier retains the earliest supplied match and lists the duplicates. A simulation cannot serve as the pre-trade commitment for an execution. A live pair needs a treasury-bound decision anchored before submission, a reconciled swap and a later linked execution record. [HCS guide](docs/HCS.md)

For a previously reconciled spike swap, `pnpm hcs inspect-execution <journal.sqlite> <treasury-account> <request-id>` opens the journal read-only. It checks the original transaction, router call, treasury recipient, settlement-token pool credit, fee and block-end token balance against the testnet mirror. It returns an unlinked execution observation with a post-state hash. An existing spike trade has no recorded pre-trade decision anchor.

### x402 risk-data quotes

Open **Activity & evidence → Check payment support** to read Blocky402’s current Hedera testnet capability and fee payer. This works without a wallet or a registered ENS name. For a configured provider, **Decision explorer → Compare with agents** also requests its unpaid HTTP 402 offer and records the Adversary’s price decision. Hedera payments are paused. Each quote records zero spend and contributes no paid scenario. [x402 integration guide](docs/X402.md)

The team-operated resource advertises native testnet HBAR terms at `GET /api/risk/x402/invoice-stress`. Set the seller’s canonical `RUNWAY_X402_PUBLIC_RESOURCE_URL`, `RUNWAY_X402_PAY_TO`, `RUNWAY_X402_PRICE_ATOMIC` and `RUNWAY_X402_ASSET=0.0.0`. On the worker, pin `RUNWAY_X402_RESOURCE_URL`, `RUNWAY_X402_ALLOWED_PAY_TO`, the same asset and `RUNWAY_X402_MAX_PRICE_ATOMIC`. Prices and caps use tinybars. An enabled risk-source governance configuration also requires finalized approval for the paid URL before the request. The worker discards unsolicited HTTP 200 data from a designated paid resource. [Configuration example](.env.example)

### ParticleCS risk-source policy

**Decision explorer → Compare with agents** also checks the optional risk source. Set `RUNWAY_RISK_SOURCE_URL` on the server to the exact public HTTPS resource the worker may read. Set `RUNWAY_GOVERNANCE_RPC_URL`, `RUNWAY_GOVERNANCE_ACCOUNT` and `RUNWAY_GOVERNANCE_REGISTRY` for a verified Sepolia deployment. Each evaluation requires finalized approval for the full URL before it sends a GET. Revocation, an unverifiable deployment or a stale pack leaves the original simulation available. With an empty source URL the worker skips this integration. [Registry setup and account roles](docs/PARTICLECS.md)

RUNWAY serves a free synthetic pack at `GET /api/risk/invoice-stress`. The example assumes an extra invoice equal to 25% of the largest open obligation due within the 72-hour horizon, with ties following input order. It is issued on request and expires after five minutes. The worker accepts only the versioned invoice-stress schema, an explicit synthetic classification, a 1–5,000 basis point stress and a validity interval of at most 15 minutes. It adds one mandatory scenario and applies it to every candidate. No portfolio data is sent to the source. The original obligations and scenarios remain available in the workspace. [Pack endpoint](apps/web/app/api/risk/invoice-stress/route.ts)

Download the decision bundle and run `pnpm replay <file>` to verify the recorded allowance, source URL hash, pack digest and derived scenario against the recorded inputs. The bundle identifies the Sepolia account, registry and finalized block for an independent chain check. It records decisions locally. Paid x402 data and receipts are separate milestones. [Worker integration tests](tests/risk-source.test.ts)

The [sponsor matrix](docs/SPONSOR_MATRIX.md) tracks the acceptance criteria, project comparisons and outstanding evidence. The [build provenance](docs/BUILD_PROVENANCE.md) identifies the reused Ovrane design and event-track implications. The [first-build limitations](docs/LIMITATIONS.md) list the open integration gates. See the [PRD/TRD](docs/RUNWAY_PRD_TRD.md) for the full product specification.
