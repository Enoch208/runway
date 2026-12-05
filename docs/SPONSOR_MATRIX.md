# RUNWAY sponsor evidence

Reviewed December 5, 2026. All three prize tracks are **unqualified** in this checkout. This checkout has a live read-only SaucerSwap quote, an editable simulation and a read-only Sepolia ENSv2 observation. A row is ready for judging when a reviewer can reproduce the behavior and inspect the corresponding live evidence.

| Priority and track | What the sponsor asks judges to verify | Evidence RUNWAY needs |
| --- | --- | --- |
| Primary · Hedera Smartest DeFi Agent | The agent chooses and executes a DeFi operation on Hedera. The public repository explains setup, architecture and decision logic. The video shows the choice and action. | Capture the agent's candidates, binding payment deadline, policy checks, confirmed testnet swap and reconciled balance changes. Link the code, test, HashScan transaction and demo timestamp. |
| Secondary · ENSv2 agent integration | Registered agent names resolve on Sepolia or Mainnet. A working hosted demo uses the records for identity or discovery. | Resolve the Adversary or risk provider, call the returned endpoint and show the effect of changing its record. Link the name, resolver, integration test and hosted interaction. |
| Stretch · ParticleCS governed agentic app | Use current public Bloxchain SDK and contracts, official deployment addresses and a governed Account on a supported network. Show one permitted operation and one on-chain rejection in the video. Publish setup, architecture and explorer links. | On Sepolia, demonstrate two actors attempting risk-source registry updates. Record both transaction links and the effect of the authorized update on RUNWAY. Publish root-level `FEEDBACK.md`, send its link and the repository URL through the builder form, and record completion in the submission. |

The [official prize criteria](https://ethglobal.com/events/agenticmarkets/prizes) govern eligibility. The [PRD/TRD](RUNWAY_PRD_TRD.md) sets additional engineering requirements. For example, Hedera awards bonus credit for HCS history, while RUNWAY requires a decision commitment before autonomous execution and a second commitment after reconciliation. Keep live triggers, two model roles, paid x402 data and HCS-14 identity individually traceable. The optional Sepolia Account governs the choice of risk sources. The Hedera treasury has its own signer and policy checks.

## First build evidence

The [recorded treasury rehearsal](../evidence/testnet-rehearsal.json) pairs public Hedera testnet balances with a SaucerSwap quote from the same block. Moving the illustrative invoice into the 72-hour window changes the recommendation from holding to a proposed swap. RUNWAY checks the selected size against a second quote from the router. The Smartest DeFi Agent submission still needs an agent-selected and executed DeFi action.

- **Hedera.** The [quote reader](../packages/hedera/src/quote.ts) verifies the pinned router, pool and settlement token on testnet. The simulation and local decision replay are available in the [optimizer](../packages/optimizer/index.ts) and [evidence module](../packages/evidence/index.ts). A submitted, reconciled agent-selected swap, HCS commitments and demo timestamps remain outstanding.
- **HCS-14 agent identity.** The Adversary exposes its offline UAID and can check an independently pinned testnet profile binding. The [public lookup](../evidence/hcs14-testnet-profile-read.json) at block 43,963,038 shows a third-party demo agent’s UAID in its hash-verified HCS-11 profile. FR-14 still needs a published RUNWAY identity and a successful resolution of its own binding. [Identity guide](HCS14.md)
- **HCS decision history.** The workspace prepares a local decision commitment and downloads its canonical artifact. The read-only verifier replays the artifact and checks a supplied testnet topic and sequence. A [third-party mirror observation](../evidence/hcs-testnet-mirror-read.json) exercises lookup by timestamp and sequence. The submission still needs both RUNWAY messages and the reconciled swap they bracket. [HCS implementation and verification](HCS.md)
- **Hedera x402 risk data.** The Adversary can inspect an unpaid v2 offer for native testnet HBAR and compare it with a server-pinned merchant and per-request cap. The [facilitator observation](../evidence/x402-blocky402-testnet.json) records supported methods and the fee payer. Qualification evidence for the data purchase still needs a funded, separate capped payer, confirmed settlement and a validated paid response that changes the simulation. [Integration guide](X402.md)
- **ENSv2.** The [public Sepolia read](../evidence/ens-sepolia-read.json) confirms ENSv2 resolution for an ENS Labs test name. The [signed Adversary test](../tests/discovered-adversary.test.ts) uses fixtures to exercise record rotation, rejection of a mismatched signer, simulation and certificate replay. The worker and challenge service are implemented. Remaining prize evidence includes a registered RUNWAY name, a signed call to its published service, an on-chain record change reflected in the worker and a hosted demo. [Integration guide](ENS_ADVERSARY.md)
- **ParticleCS.** A [public Sepolia observation](../evidence/particlecs-sepolia-read.json) verifies the official factory and a third-party clone at finalized block 12,274,469. The offline EVM rehearsal exercises distinct operator and reviewer roles against the published contract bytecode. The worker checks the exact source URL against a finalized Sepolia approval before consuming its supplemental invoice stress. Integration tests cover an approval that changes the simulation and a revocation that stops the HTTP request. The test uses controlled registry responses. A RUNWAY Account and registry deployment, permitted and denied on-chain update receipts, a live consumption trace, video and feedback form submission remain outstanding. [Governance guide](PARTICLECS.md) · [Worker tests](../tests/risk-source.test.ts)
- **Track eligibility.** This build incorporates the owner’s earlier Ovrane UI. Disclose the reuse and confirm the applicable continuity track before selecting prizes. See [build provenance](BUILD_PROVENANCE.md).

## Comparable hackathon projects

These earlier projects are references for the demo. Their showcase descriptions are the teams' accounts of their own work.

| Project | What the team demonstrated or described | What a judge should be able to try in RUNWAY |
| --- | --- | --- |
| [CounterAgents · Open Agents](https://ethglobal.com/showcase/counteragents-bnrf7) | A multi-agent treasury reads merchant policy from ENS and coordinates bounded swaps. | Leave the portfolio fixed and change the obligation or trade cap. Inspect why holding, swapping or escalating wins against the same stress cases. |
| [ASM-Endersift · ETHGlobal Mumbai](https://ethglobal.com/showcase/asm-endersift-3w86f) | An agent discovers data providers through ENS records and pays for data on Hedera. | Trace a resolved provider and a settled data purchase to the specific scenario input the planner consumed. |
| [Branch Zero · ETHOnline 2026](https://ethglobal.com/showcase/branch-zero-iuo33) | A Sepolia governed account gives routine payments and timelocked wires different permissions. | Follow both explorer receipts for a risk-source update, then check which source the Hedera worker actually accepts. |

## Submission rules

- Submit by **Sunday, December 6 at 6 PM WAT**. RUNWAY's internal cutoff is **3 PM WAT**. Select up to three partners and record which gates were met.
- Classic requires project-specific work to start during the event. If extending earlier work, document its provenance, isolate the event changes and check eligibility for the chosen continuity track. Keep the development commit history.
- The event requires a human-narrated, 2–4 minute demo at 720p or higher. The team must make meaningful contributions, identify AI-assisted files or assets in the submission and include the project specs, development prompts and planning artifacts used.

Source: [ETHGlobal submission and judging rules](https://ethglobal.com/events/agenticmarkets/info/details).
