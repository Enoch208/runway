# RUNWAY

**How much HBAR should a treasury sell today to cover tomorrow’s USDC bill?** RUNWAY compares holding with several swap sizes over a 72-hour payment schedule. A Strategist proposes alternatives, an Adversary challenges the assumptions, and the operator can approve the exact trade that covers the bill at the lowest modeled cost among the plans tested.

[![RUNWAY demo cover. Download the full treasury decision and Hedera testnet swap recording.](docs/media/runway-cover.jpg)](docs/media/runway-demo.mp4?raw=true)

**[Download the narrated demo · MP4 · 2 min 5 sec](docs/media/runway-demo.mp4?raw=true)** · **[Try the workspace](https://runway-treasury.vercel.app/)** · **[Replay the decision](https://runway-treasury.vercel.app/workspace#settled)** · **[Inspect the swap on HashScan](https://hashscan.io/testnet/transaction/0.0.11758747-1796565267-672140911)**

Built for ETHGlobal Agentic Markets, targeting Hedera’s **Smartest DeFi Agent** prize. The demo uses an illustrative invoice and an actual SaucerSwap V1 trade on Hedera testnet. Its proceeds went back to the treasury to fund the bill. [Prize criteria](https://ethglobal.com/events/agenticmarkets/prizes) · [Build provenance](docs/BUILD_PROVENANCE.md)

[Recorded decision](#the-recorded-decision) · [Try two deadlines](#try-two-deadlines) · [Architecture](#architecture) · [Decision logic](#how-the-agents-choose) · [Approval and execution](#approval-and-execution) · [Verify the evidence](#verify-the-evidence) · [Benchmark](#how-the-planner-performed) · [Partner integrations](#partner-integrations) · [Local setup](#run-locally)

**Try changing the decision yourself.** On the same recorded treasury, enter **0.12**, **0.20**, then **0.50** test USDC. You’ll see it hold, propose a swap, then escalate when the cap makes the bill impossible to fund. [Open the invoice experiment](https://runway-treasury.vercel.app/workspace#settled/experiment)

## The recorded decision

[![Twelve-second preview of the actual agent decision, operator approval, USDC credit and HCS messages](docs/media/runway-preview.gif)](docs/media/runway-demo.mp4?raw=true)

*Four moments from the recording. The full MP4 above includes the operator’s narration and captions.*

On December 6, treasury `0.0.11758747` held **998.37455211 test HBAR and zero test USDC**. The operator entered a **0.12 test USDC** invoice due December 7 at 11:00 UTC and limited the trade principal to **0.1 test HBAR**. Selling the maximum would raise cash the treasury had no immediate use for. Holding would leave the invoice unfunded.

| What happened | Recorded result |
| --- | --- |
| Plan for the original invoice | Sell **0.05116655 test HBAR**. |
| Challenge the plan | The Strategist proposed six additional sizes. The Adversary introduced another invoice worth 2.5% of the first, raising the modeled requirement to **0.123000 test USDC**. The original plan fell short. |
| Select and simulate | RUNWAY chose **0.05244558 test HBAR**. At testnet block **44,006,830**, the exact router call simulated **0.124243 test USDC** back to the treasury. |
| Approve | The operator approved that input, a minimum return of **0.123001 test USDC**, the recipient and the fee caps. |
| Settle | SaucerSwap delivered **0.124243 test USDC**. The swap transaction fee was **0.247551 test HBAR**, accounted for separately from the principal. |

**What did the Adversary change?** At the same quote block, selling another **0.00127903 test HBAR** above the original plan covered the second bill. Spending the full cap also covered it, but would have sold an extra **0.04755442 test HBAR**. In the decision replay, use **Compare a plan under the same stress** to inspect all 13 alternatives. [Open the comparison](https://runway-treasury.vercel.app/workspace#settled)

| Plan | Test HBAR sold | Worst modeled shortfall in test USDC |
| --- | ---: | ---: |
| Hold | 0 | 0.123000 |
| Original plan | 0.05116655 | 0.003000 |
| Selected after the challenge | 0.05244558 | 0 |
| Spend the trade cap | 0.10000000 | 0 |

| Why the amount changed | What the operator approved |
| --- | --- |
| [![RUNWAY showing the baseline, agent challenge and revised swap size](docs/media/agent-decision.png)](https://runway-treasury.vercel.app/workspace#settled) | [![RUNWAY showing the approved spend, minimum receive and maximum debit](docs/media/operator-approval.png)](https://runway-treasury.vercel.app/workspace#settled/approval) |

**Follow the recording.** Around 0:20 the workspace shows the bill, 0:40 shows the second-invoice challenge, 1:10 shows approval, 1:30 shows the USDC transfer, and 1:50 shows the two Hedera Consensus Service (HCS) messages. All five views are available for inspection without a wallet. [Video](docs/media/runway-demo.mp4?raw=true) · [Recorded approval](https://runway-treasury.vercel.app/workspace#settled/approval) · [USDC transfer](https://hashscan.io/testnet/transaction/1796565281.759587107) · [HCS messages](https://hashscan.io/testnet/topic/0.0.11763100/messages)

## After the swap

After the settled trade, RUNWAY read the **same treasury** twice more. The account held **0.124243 test USDC**. The original **0.12** bill was funded. The Strategist produced an invalid proposal, so the live rehearsal discarded the role inputs, used the deterministic planner and chose **hold**. For a separate illustrative **0.50** bill, both role outputs validated. The Adversary added a 25% invoice stress, and even the best permitted plan left **0.268121 test USDC** uncovered. RUNWAY **escalated**. Both follow-ups stopped before constructing a swap call. The evidence verifier rechecks both historical balances and quotes. [Funded invoice at block 44,016,003](evidence/post-settlement-rehearsal.json) · [Capped invoice at block 44,016,023](evidence/capped-invoice-rehearsal.json)

## Try two deadlines

Open **Testnet rehearsal**, enter a public Hedera testnet account and choose **Run rehearsal**. RUNWAY evaluates two deadlines against the same opening balances, illustrative invoice and quote. In the saved example for `0.0.3923`, moving the bill from seven days away to tomorrow changed the decision from **hold** to a proposed **0.05000025 test HBAR** swap. Both results came from public reads. The settled trade above used the operator’s separate treasury account. [Open the read-only rehearsal](https://runway-treasury.vercel.app/workspace#rehearsal) · [Compare the saved inputs and both outputs](evidence/testnet-rehearsal.json)

For the agent-assisted version, choose a deadline and trade cap, then select **Run with agents**. Inspect the original plan, the role contributions and the dry-run result. **Download replay** preserves the evidence for offline verification. [Agent rehearsal guide](docs/HEDERA_SPIKE.md#run-with-the-strategist-and-adversary)

## Architecture

The web workspace has read-only chain access. It serves synthetic planning, live testnet observations and historical evidence. A separate operator process holds the authority to sign and keeps its execution journal on the operator’s machine.

```mermaid
flowchart TB
    UI["Next.js treasury workspace"] --> API["Read-only rehearsal API"]
    API --> OBS["HBAR and USDC balances, SaucerSwap quote"]
    OBS --> NET["Hedera Mirror Node and Hashio"]
    API --> ROLES["Strategist and Adversary"]
    OBS --> PLAN["TypeScript simulator and optimizer"]
    ROLES --> PLAN
    PLAN --> REVIEW["Decision, alternatives and replay"]
    REVIEW --> UI
    CLI["Local operator CLI"] --> PLAN
    CLI --> JOURNAL[("SQLite execution journal")]
    CLI --> SIGN["Exact approval and dedicated testnet signer"]
    SIGN --> SWAP["SaucerSwap router and HCS topic"]
```

| Component | Responsibility |
| --- | --- |
| [Web workspace](apps/web) and [API routes](apps/web/app/api) | Next.js 16 and React 19 serve the landing page, planning UI, recorded approval and settlement replay. The hosted app runs on Vercel. |
| [Domain](packages/domain), [simulator](packages/simulator) and [optimizer](packages/optimizer) | TypeScript models deadlines, restricted funds, policy and market assumptions. Integer arithmetic keeps six-decimal USDC and eight-decimal HBAR distinct. |
| [Agents](packages/agents) and [provider budget](apps/api) | Construct the two role requests, validate structured replies and account for model calls. The recorded run used `google/gemma-3-4b` for both roles. |
| [Hedera adapter](packages/hedera/src) | Reads balances and contract state, encodes SaucerSwap calls, simulates the exact trade and reconciles the receipt. Uses ethers and the Hedera SDK. |
| [Evidence](packages/evidence) and [rehearsal replay](packages/hedera/src/rehearsal-replay.ts) | Canonicalize the saved inputs, compute SHA-256 digests and reproduce the decision from the archived observations. |
| [Treasury CLI](packages/hedera/src/treasury-cli.ts) and [journal](packages/hedera/src/journal.ts) | Bind approval to exact terms, reserve spend, retain original transaction IDs and recover interrupted work. |

## How the agents choose

```mermaid
flowchart TD
    I["Balances, reserves, invoice deadlines and trade limits"] --> B["Baseline sizes, including hold"]
    I --> S["Strategist proposes up to six additional sizes"]
    I --> A["Adversary proposes a bounded invoice shock"]
    B --> E["Evaluate each candidate on the same scenarios"]
    S --> E
    A --> E
    E --> F{"Any candidate meets policy and every mandatory deadline?"}
    F -->|No| X["Escalate to the operator"]
    F -->|Yes| R["Rank feasible candidates by modeled cost, then input size"]
    R --> H{"Is the chosen input zero?"}
    H -->|Yes| N["Hold HBAR"]
    H -->|No| D["Quote the selected size and simulate the exact call"]
```

1. **Build the payment schedule.** The simulator keeps freely spendable cash separate from funds earmarked for particular obligations. It processes payments in due-time order across the 72-hour horizon. Unpaid amounts carry forward.
2. **Generate candidates.** The optimizer includes holding, amounts derived from the funding gap, and amounts bounded by the per-trade cap, rolling spend and available HBAR after reserves. The Strategist can add candidate inputs. The Adversary can propose an extra payment against a named obligation. Both replies pass schema and bounds checks.
3. **Stress every candidate equally.** For each amount, the simulator applies conservative pool output, slippage, gas and the same dated obligations. A policy violation or a shortfall on a mandatory scenario rules the candidate out. Modeled cost includes execution loss, gas, configured opportunity cost and any configured optional-scenario penalty.
4. **Choose and dry-run.** The result is `NOOP`, `SWAP` or `ESCALATE`. A testnet swap recommendation gets a size-specific router quote and a simulation with the actual recipient, value, calldata and deadline. The rehearsal checks quote freshness after the role calls. A failed preflight is visible in the replay.

The optimizer searches a bounded set of up to 64 sizes. A selected swap is the lowest-cost feasible option **among the evaluated sizes**. Model output can change the set of candidates or stress cases. The operator’s policy still determines which candidates can proceed. [Ranking function](packages/optimizer/index.ts) · [Cash-flow simulation](packages/simulator/index.ts) · [Role validation](packages/agents/evaluate.ts) · [Preflight implementation](packages/hedera/src/rehearsal-preflight.ts)

## Approval and execution

The operator reviews the input, minimum output, recipient, router, expiry, fee caps and decision digest. In the recorded run the swap fee cap was **2 test HBAR** and each of two HCS messages had a **0.1 test HBAR** cap. Together with the principal, the maximum authorized debit was **2.25244558 test HBAR**. A decision-message fee can be incurred even if a later check stops the swap. [Recorded terms](evidence/settled-treasury-swap.json)

```mermaid
sequenceDiagram
    actor Owner as Treasury operator
    participant CLI as Local execution process
    participant HCS as Hedera Consensus Service
    participant Dex as SaucerSwap V1
    participant Mirror as Hedera Mirror Node
    CLI->>Owner: Show exact terms, expiry and decision digest
    Owner->>CLI: Approve this decision
    CLI->>HCS: Commit decision and replay hashes
    CLI->>Mirror: Verify decision commitment and current terms
    CLI->>Dex: Submit the approved router call
    CLI->>Mirror: Reconcile receipt, transfers and closing balance
    CLI->>HCS: Publish transaction ID and receipt hash
```

**What happens after an interruption?** The journal stores the attempt and its original transaction ID. The operator can inspect that ID with `treasury status`. Once the swap settles, `treasury finish` can reconcile that same attempt and complete the evidence publication. A retry does not create a second swap for the recorded attempt. [Operator runbook](docs/HEDERA_SPIKE.md#approve-the-exact-treasury-swap) · [Approval checks](packages/hedera/src/treasury-swap.ts) · [Receipt reconciliation](packages/hedera/src/swap-receipt.ts)

## Verify the evidence

After installing dependencies, run the following command from the repository root. It replays the archived agent decision, reconstructs the approved calldata, checks the USDC credit and end-of-block balance against Hedera’s public mirror, and matches the exact bytes of both HCS messages. It needs internet access and runs without a wallet. [Verification code](evidence/verify-settled-swap.mjs) · [Evidence manifest](evidence/manifest.json)

```sh
pnpm verify:demo
```

For this run the verifier reports **HCS #1 → swap at block 44,006,839 → HCS #2** and **124,243 USDC atomic units** credited to the treasury. You can also inspect each step directly.

| Check | What to look for |
| --- | --- |
| [Replay the agent decision](https://runway-treasury.vercel.app/workspace#settled) | Open **Inspect the agent evidence**, then **Verify saved replay**. The planner reconstructs its choice using the balances, quote and role outputs saved for the run. |
| [Read HCS message 1](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11763100/messages/1) | The base64-encoded message contains the decision digest and replay digest committed before settlement. HashScan also displays the topic’s messages. |
| [Inspect the swap](https://hashscan.io/testnet/transaction/0.0.11758747-1796565267-672140911) | The contract call succeeded. Its [USDC child transfer](https://hashscan.io/testnet/transaction/1796565281.759587107) credited treasury `0.0.11758747` with **124243 atomic units** of token `0.0.5449`. |
| [Read HCS message 2](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11763100/messages/2) | The execution record names decision sequence 1, repeats its decision digest and identifies the Hedera transaction, output units and receipt hash. |

The [downloadable record](evidence/settled-treasury-swap.json) contains four parts. `artifact` holds the inputs and role replies. `request` holds the terms. `approval` identifies the authorized digest. `proof` links the receipt, balances and HCS positions. To check the planner offline after installing dependencies, extract the rehearsal artifact and pass its **independently published replay digest** to the CLI.

```sh
workdir="$(mktemp -d)"
node --input-type=module -e 'import {readFileSync,writeFileSync} from "node:fs"; const run = JSON.parse(readFileSync("evidence/settled-treasury-swap.json","utf8")); writeFileSync(process.argv[1], JSON.stringify(run.artifact));' "$workdir/replay.json"
pnpm replay "$workdir/replay.json" 223041fb70008540e8baf8b4de279ebcfa8d6f469d21d7178f06eb61017e4e36
```

A successful replay prints `SWAP` and `dry-run PASSED`. This verifies the historical decision offline. The separate ledger checks above establish what actually settled. [Replay implementation](packages/hedera/src/rehearsal-replay.ts) · [Settlement verifier](apps/web/lib/settled-swap.ts)

## How the planner performed

The benchmark gives five policies the same **128 synthetic treasuries**. Each starts with a bill due in 12 hours. At the deadline the policies see the realized market conditions and any new invoice. The table reports the number of missed obligations and mean modeled cost per case, in settlement tokens. The model roles are disabled for this experiment.

| Strategy | Missed obligations | Mean cost per case |
| --- | ---: | ---: |
| Hold | 88 | 0.000000 |
| Target 50% in settlement tokens | 75 | 2.199470 |
| React at the deadline | 59 | 3.512140 |
| Convert as much as policy allows | 44 | 9.084419 |
| **RUNWAY deterministic planner** | **59** | **0.907229** |

RUNWAY matched the reactive strategy’s missed-obligation count at a lower modeled cost. It missed its target of halving missed obligations. Cash-first funded more bills at higher cost. When a mandatory case could not be fully funded, RUNWAY escalated. Strategies that spent up to the cap could still cover part of the shortfall. [Benchmark design](benchmarks/README.md) · [Machine-readable results](benchmarks/summary.json)

**Did the model roles improve the result?** We ran the Strategist and Adversary on the opening inputs of **all 128 cases**, then compared each result with the same planner operating alone. Both roles returned valid outputs in 117 cases. Across the full set, the roles changed 31 opening decisions. The two policies missed the **same 59 obligations**. The roles reduced modeled cost in 6 cases, raised it in 25 and left it unchanged in 97. Total trades fell from 49 to 47, while total modeled cost rose from 116.125380 to 132.822794 settlement tokens. The demo shows a challenge that mattered for one invoice. The broader experiment shows what that extra protection cost. Run `pnpm benchmark:agents` to replay every pair without a model or wallet. [Local model replies](benchmarks/agent-role-replies.json) · [Per-case results](benchmarks/agent-results.json) · [Experiment design](benchmarks/README.md#paired-model-evaluation)

## Partner integrations

The recorded swap uses Hedera testnet, SaucerSwap and two HCS messages. The optional integrations below have their own entry points and evidence.

```mermaid
flowchart TD
    ENS["ENSv2 records on Sepolia"] --> DISC["Resolve endpoint and signer"]
    DISC --> ROLE["Verify the signed Adversary response"]
    GOV["ParticleCS governed registry on Sepolia"] --> URL{"Approved risk-source URL at a finalized block?"}
    URL -->|Yes| PACK["Fetch and validate the supplemental stress pack"]
    URL -->|No| SKIP["Skip external stress and keep the base simulation"]
    ROLE --> SIM["Evaluate treasury scenarios"]
    PACK --> SIM
    SKIP --> SIM
```

| Integration | What you can inspect |
| --- | --- |
| **Hedera and SaucerSwap V1** | Public balance and quote reads, exact-call simulation, operator-approved settlement and linked HCS commitments. [Quote reader](packages/hedera/src/quote.ts) · [Committed messages](https://hashscan.io/testnet/topic/0.0.11763100/messages) |
| **HCS-14 agent identity** | The Adversary derives a local Universal Agent ID and can verify a pinned public profile through the mirror. The recorded public observation uses a third-party profile. RUNWAY’s own profile publication is pending. [Identity guide](docs/HCS14.md) |
| **ENSv2** | The worker resolves the Adversary endpoint and signer on Sepolia and verifies the signed response. Public evidence covers an ENS Labs test name. Fixtures exercise record rotation and signed replies. A registered RUNWAY name and hosted discovery demonstration are pending. [Discovery guide](docs/ENS_ADVERSARY.md) · [Signed integration test](tests/discovered-adversary.test.ts) |
| **ParticleCS / Bloxchain** | A governed risk-source registry determines which external URL the worker may fetch. The local EVM rehearsal exercises permitted and denied changes. A finalized Sepolia read checks the official factory and a third-party clone. RUNWAY-owned deployment and public allowed/denied receipts are pending. [Governance guide](docs/PARTICLECS.md) · [Worker integration tests](tests/risk-source.test.ts) |
| **Hedera x402** | The Adversary inspects an unpaid HTTP 402 offer, checks the asset, merchant and price cap, and records zero spend. The live demo used no paid risk pack. [x402 guide](docs/X402.md) |

## Run locally

Use **Node.js 24.14 or later in the 24.x line** and **pnpm 10.33.0**. The synthetic workspace, recorded replay and public quote reader work without credentials.

```sh
git clone https://github.com/Enoch208/runway.git
cd runway
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Next.js. The landing page is at `/`, the synthetic treasury at `/workspace` and the verified recording views at `/workspace#settled` and `/workspace#settled/approval`.

| Task | Entry point |
| --- | --- |
| Read a fresh SaucerSwap quote | `pnpm quote` or `GET /api/testnet/quote` |
| Read the demo treasury’s public balances | `node packages/hedera/src/cli.ts snapshot 0.0.11758747` |
| Compare invoice deadlines using current public observations | `GET /api/testnet/rehearsal?accountId=0.0.11758747` |
| Read the archived run summary | `GET /api/testnet/settled-swap` |
| Replay a previously saved agent-assisted rehearsal offline | `pnpm replay evidence/testnet-agent-rehearsal.json` |
| Check an operator-supplied mandate locally | `pnpm treasury check .runway/treasury.json` after the [operator setup](docs/HEDERA_SPIKE.md#approve-the-exact-treasury-swap) |

**Optional model configuration.** Set `RUNWAY_MODEL` and `RUNWAY_MODEL_API_KEY` in the web process or an ignored `apps/web/.env.local`. An alternative HTTPS chat-completions endpoint can be set with `RUNWAY_MODEL_ENDPOINT`. The default budget admits ten evaluations per clock hour, each with at most two calls. Set a persistent `RUNWAY_STATE_DIR` for the SQLite counter. Missing credentials, exhausted quota and invalid replies surface as degraded evaluations. [Configuration example](.env.example)

**Test and reproduce.** The browser suite needs Chromium. The benchmark uses seed `12062026` for its published results.

```sh
pnpm test
pnpm typecheck
pnpm benchmark
pnpm build
pnpm exec playwright install chromium
pnpm test:web
```

## Build history and documentation

The landing page and workspace adapt the owner’s pre-event Ovrane UI. The event work includes treasury accounting, candidate ranking, the two model roles, Hedera integration, approval, settlement reconciliation and replay. The build record identifies the reused UI and artwork, model instructions and development prompts. [Build provenance](docs/BUILD_PROVENANCE.md) · [PRD and technical design](docs/RUNWAY_PRD_TRD.md) · [Test suite](tests) · [CI checks](.github/workflows/checks.yml)

For implementation details, see the [Hedera operator guide](docs/HEDERA_SPIKE.md), [HCS commitment format](docs/HCS.md), [benchmark and replay guide](benchmarks/README.md) and [demo walkthrough](docs/HEDERA_DEMO_SCRIPT.md).
