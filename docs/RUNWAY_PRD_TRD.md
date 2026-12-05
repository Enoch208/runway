# RUNWAY
## Product Requirements Document + Technical Requirements Document
### Autonomous, evidence-backed DeFi solvency intelligence

**Version:** 1.0 | **Date:** December 3, 2026 | **Event:** ETHGlobal Agentic Markets 2026  
**Status:** Proposed build specification, not an implementation report  
**Primary sponsor:** Hedera — Smartest DeFi Agent  
**Secondary sponsor:** ENS — Best Integration of AI Agents with ENSv2  
**Stretch sponsor:** ParticleCS — Best Governed Agentic App with Bloxchain Protocol  
**Submission:** December 6, 2026, 12:00 PM EST / 6:00 PM WAT; internal cutoff 3:00 PM WAT  
**Tagline:** Your treasury should survive tomorrow, not just earn today.

---

## 0. Executive decision

Build RUNWAY as an autonomous agent that discovers future treasury cash-flow failures, constructs alternative DeFi transaction sequences, challenges them with adverse scenarios, selects the lowest-cost policy-compliant plan, and executes it on Hedera. It produces a replayable decision certificate recording what it knew, what it considered, why the chosen plan passed, what was executed, and what actually happened.

The product is not a generic treasury dashboard, AI chat interface, trading bot, liquidation guardian or fixed-rule rebalancer. Its defensible wedge is **deadline-aware liquidity planning under adversarial uncertainty, closed by real DeFi execution and independently replayable evidence**.

The agent does not claim to forecast crashes, guarantee solvency or eliminate risk. It demonstrates resilience to explicitly modeled scenarios, under explicitly defined assumptions. Unexpected shocks outside that model remain possible.

**Winning hypothesis:** An agent that demonstrably chooses better actions than conventional strategies, can adapt to changed inputs, and can prove its execution to a judge will be more compelling than an agent that merely reports analytics or follows preset rules. Actual ranking depends on execution quality and competitors; no win is guaranteed.

**Scope lock:** One treasury, two spendable asset classes, two DeFi integrations at most, one chain for core execution, a 72-hour planning horizon, and one payment currency. Prefer a complete real swap workflow over a partially implemented lending workflow. Mainnet capital, cross-chain fund movement and customer onboarding are not prerequisites.

# PART A — PRODUCT REQUIREMENTS DOCUMENT

## 1. Problem and opportunity

A treasury can have positive net asset value and still be unable to meet an upcoming obligation. Market value is not accessible cash. Volatile holdings can fall sharply, lending positions can become difficult to withdraw, swaps can experience slippage, borrowing can violate health-factor limits, and transaction fees consume reserves. Conventional analytics show current balances; scheduled rebalancing and yield agents often ignore the timing and currency of obligations.

A DAO paying contractors in 48 hours should care about whether the required currency can actually be delivered, not merely about its total assets. Autonomous agent businesses face the same problem when subscriptions, inference and data purchases are due at different times.

### Product hypothesis

Treasury operators will trust bounded autonomy when an agent can (1) show an upcoming funding gap, (2) compare defensible alternatives, (3) act only within explicitly authorized limits, and (4) expose auditable evidence of execution and uncertainty.

### Initial users

| User | Need | Product outcome |
|---|---|---|
| DAO treasury operator | Meet contractor, grant and payroll deadlines | Identify and pre-fund obligations |
| Web3 startup | Maintain operating cash without holding every asset idle | Balance cash accessibility and capital efficiency |
| Agent business | Keep its data/inference budget funded | Detect liquidity gaps and reserve operational funds |

Initial persona is a treasury operator using a dedicated testnet account. Do not design a full enterprise accounting suite.

## 2. Product promise and boundaries

**Promise:** At each evaluation, show the accessible-liquidity gap across modeled scenarios; select and execute a bounded mitigation if one exists; otherwise abstain and escalate.

**Non-goals:** High-frequency trading, price prediction, leveraged speculation, investment advice, guaranteed returns, insurance, fully decentralized governance, arbitrary contract execution, automatic mainnet onboarding, real payroll disbursement, cross-chain custody, generalized asset support, full accounting, or production security certification.

**Terminology:** The core problem is cash-flow solvency/liquidity adequacy, not necessarily legal insolvency or negative net worth. In the UI distinguish NAV, liquid reserves, future required payments, modeled shortfalls and debt health. A funded obligation is a reserve designation, not proof that payroll has been sent.

## 3. Differentiation and moat

RUNWAY integrates four mechanisms:

1. **Deadline-aware digital twin:** models spendable cash, asset positions, liabilities and dated obligations at multiple time points; no double-counting collateral or deposits.
2. **Counterfactual planning:** generates alternative amounts, ordering and combinations of permitted actions; compares all candidates against identical scenarios and policy constraints.
3. **Adversarial challenge:** a separate AI specialist finds plausible failure modes and critiques strategies; a deterministic simulator, not an LLM, validates the economics.
4. **Proof of Decision:** a public evidence commitment links exact inputs, candidate results, selected action, policy validation and verified execution. A replay CLI reconstructs the decision independently.

The differentiator is the combination, not a claim that any individual idea is unprecedented. Competitor categories include yield optimizers, treasury automation, reactive liquidation guardians and generic AI transaction agents. Prior-art review should continue, but must not delay the build.

## 4. Sponsor strategy and eligibility gates

Official source of truth: [ETHGlobal Agentic Markets prizes](https://ethglobal.com/events/agenticmarkets/prizes). The following paraphrases are supplemented by implementation requirements defined by this specification.

| Sponsor | Award | First prize | Evidence needed |
|---|---|---:|---|
| Hedera | Smartest DeFi Agent ($7,000 pool) | $4,000 | Agent-selected DeFi action confirmed on Hedera; public source and decision-focused demo |
| ENS | AI Agents with ENSv2 ($5,000 pool) | $2,000 | Resolving registered agent identities and functional hosted discovery demo |
| ParticleCS | Governed Agentic App ($1,750 pool) | $1,000 | Governed Account on supported chain, actual allowed and denied operations, source, feedback form |

Combined potential first-place sponsor awards: $7,000. Not guaranteed. ETHGlobal allows up to three partner selections; finalist awards are separate and team-size-dependent. Choose From Scratch/Classic if RUNWAY is genuinely newly built during the event; follow the official applicable track rules if reusing a prior project.

### Hedera scoring coverage

| Official bonus area (paraphrased) | Implementation | Proof |
|---|---|---|
| Real-time external/on-chain inputs | Timestamped price and liquidity observations, change-triggered evaluation | Snapshot + live adapter log |
| Safety controls | Deterministic amount/asset/contract limits, human approval above cap | Denied execution trace and tests |
| HCS decision history | Compact commitments and linked execution results | HCS topic, sequence numbers, explorer links |
| Multi-agent behavior | Distinct Strategist and Adversary calls; structured critique changes search space | Agent trace with input/output hashes |
| x402-funded data | Agent purchases a fresh risk-data response using its capped testnet data wallet | 402 exchange, settlement transaction and provenance |
| On-chain agent identity | HCS-14 identifier bound to a published on-chain identity/profile record | Resolver/registration evidence |

Hedera's qualifying transaction must be a genuine DeFi operation, not merely a token transfer, identity write or HCS message. The published category assesses decision quality and usefulness, not revenue generation. No independent paying customers needed for this track.

## 5. User journey and UX requirements

### Core journey (P0)

1. Operator opens hosted demo and selects a pre-funded testnet treasury.
2. System loads genuine balances, asset metadata, protocol quotes and price timestamps. It labels all network and synthetic inputs explicitly.
3. Operator enters a dated obligation in the treasury's supported stable/test asset; selects risk policy and enables narrowly scoped automation.
4. RUNWAY builds a digital twin, generates alternative actions, stress-tests them and exposes the binding constraint (which scenario, which deadline, how much deficit).
5. Strategist proposes a plan; Adversary challenges it; simulator computes feasibility and ranks candidates. An approval request appears only if required by policy.
6. Executor refreshes balances and quotes, revalidates the plan, submits the real DeFi action, waits for confirmation and reconciles post-state.
7. Dashboard shows realized asset changes, updated modeled coverage, rejected plans, and HCS/transaction proof links.
8. Judge modifies one input (price shock, obligation amount or spending cap) and reruns. Different inputs must be capable of producing a genuinely different decision, including NOOP or ESCALATE.

### Screen design

- **Overview:** NAV, available spendable balance, nearest deadline, worst-case coverage, observed data freshness, active network, agent state. Include before/after comparison and a short explanation of the selected action.
- **Scenario Lab:** select stress templates, edit obligation amount and severity, inspect coverage by deadline, view baseline vs selected plan. Synthetic inputs use persistent SIMULATION labels.
- **Decision Explorer:** ranked feasible/rejected alternatives, scenario-by-scenario deficit, cost components, policy reason codes, agent critique, replay link.
- **Policy Center:** supported assets/contracts, trade cap, daily spending cap, minimum native gas balance, minimum reserve, approval threshold, pause control and policy version.
- **Activity & Evidence:** chronological events, network transaction IDs, decision hash, HCS topic/sequence, paid data receipt and agent identity resolution. Evidence links must be clickable and accurate.

Keep the visual system restrained: institutional terminal, strong numerical hierarchy, consistent units, responsive layout, keyboard navigation, accessible contrast, status icons plus text rather than color alone. A judge should understand the financial gap and intervention in under ten seconds.

## 6. Functional requirements and acceptance criteria

P0 = submission-critical; P1 = sponsor differentiation; P2 = optional after P0 works.

| ID | Priority | Requirement | Acceptance test |
|---|---|---|---|
| FR-01 | P0 | Load treasury snapshot | Genuine testnet account balances and timestamp visible; unavailable fields marked unavailable |
| FR-02 | P0 | Manage dated obligations | Add/edit/cancel obligations; amounts and deadlines validated; past-due item clearly flagged |
| FR-03 | P0 | Configure treasury policy | Effective policy version stored; restrictive policy prevents an otherwise feasible action |
| FR-04 | P0 | Build deterministic scenarios | Same snapshot, parameters, seed and version yield same scenario IDs and results |
| FR-05 | P0 | AI-assisted strategy search | At least two specialist roles produce distinct validated outputs; changing input changes viable plans |
| FR-06 | P0 | Evaluate strategies | Includes NOOP and competing feasible/infeasible plans; rejected plans include reason codes |
| FR-07 | P0 | Execute a DeFi action | Agent selects real allowlisted swap (or other actual DeFi action), settlement confirmed on Hedera testnet |
| FR-08 | P0 | Revalidate before execution | Expired quote, stale input or insufficient gas prevents signing; updated inputs require replanning |
| FR-09 | P0 | Reconcile and handle partial progress | Post-action balance changes checked; uncertain submission does not trigger duplicate spend |
| FR-10 | P0 | HCS proof and replay | Independently download evidence, verify hash, replay chosen/rejected decisions and inspect tx link |
| FR-11 | P0 | Benchmark harness | Reproducible baseline comparison with exported inputs, results and limitations |
| FR-12 | P0 | Pause and human approval | Pause blocks new signing; approval bound to exact plan/hash and expiry; edits invalidate approval |
| FR-13 | P1 | ENSv2 discovery | Agent names registered and resolving; discovery request contacts a resolved endpoint, not a fallback URL disguised as ENS |
| FR-14 | P1 | On-chain identity | HCS-14 identity linked to actual published on-chain record and demonstrably resolved |
| FR-15 | P1 | x402 data purchase | Genuine capped paid request, settlement evidence, signed/provenance-tagged data incorporated into planning |
| FR-16 | P1 | Live trigger | Oracle/market change or new obligation triggers fresh analysis; duplicate events debounced |
| FR-17 | P2 | Bloxchain governance | Separate Sepolia governed account controls actual oracle/risk configuration authority; allowed and denied calls observable on-chain |

P0 FR-07 is the first technical gate. If Bonzo cannot be funded or reliably integrated, ship a swap-only core and make withdrawal scenarios analytical-only, explicitly excluding them from executable candidates.

## 7. Success metrics and product validation

No metric below is an achieved result. Publish observed figures with exact configuration after running tests.

| Metric | Target / interpretation |
|---|---|
| Qualification | At least one genuinely agent-selected, confirmed Hedera DeFi action |
| Robust coverage | Improve worst-case coverage in deliberately constructed feasible cases |
| Missed obligations | Target >=50% reduction against a clearly specified reactive baseline on held-out scenario set; report if missed |
| Cost efficiency | Compare actual/estimated fees, slippage and foregone yield against conservative cash-only and other baselines |
| False interventions | Report unnecessary trades on benign paths; target no trade when NOOP is safe and cheapest |
| Unauthorized actions | Zero observed unauthorized signatures across negative policy tests |
| Duplicate spend | Zero observed duplicate economic effects in retry/failure tests |
| Reproducibility | Identical planner inputs and candidate set produce identical outputs and hashes |
| Evidence coverage | Every confirmed/failed execution linked to a decision and reconciliation record |

Do not present scenario pass rate as an empirically calibrated probability of future solvency. Do not claim zero risk or guarantee all future obligations.

# PART B — TECHNICAL REQUIREMENTS DOCUMENT

## 8. Architecture and deployment

Use a TypeScript monorepo to minimize integration overhead. Separate deterministic finance, nondeterministic reasoning, execution authorization and infrastructure. Prefer one backend worker + API over a fleet of microservices.

```mermaid
flowchart TD
  UI[Next.js terminal] --> API[Authenticated API]
  API --> STATE[Snapshot and obligation store]
  H[Hedera balances / DEX / lending / price feeds] --> STATE
  STATE --> ORCH[Planner orchestrator]
  ORCH --> S[Strategist agent]
  ORCH --> A[Adversary agent]
  S --> ENGINE[Deterministic scenario and optimization engine]
  A --> ENGINE
  ENGINE --> POLICY[Deterministic policy gate]
  POLICY --> EXEC[Isolated transaction executor]
  EXEC --> H
  EXEC --> REC[Confirmation and reconciliation]
  ENGINE --> EVID[Evidence bundle store]
  REC --> EVID
  EVID --> HCS[Hedera Consensus Service]
  ENS[ENSv2 registry / resolver] --> ORCH
  DATA[x402 data service] --> STATE
  GOV[Optional Sepolia governed config] --> POLICY
```

| Layer | Proposed stack |
|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind, shadcn/ui, Recharts |
| API + worker | Node.js LTS supported by pinned dependencies, Fastify, Zod; Express only if useful for x402 resource middleware |
| Financial arithmetic | BigInt base-unit quantities; fixed-point rational/decimal math; explicit rounding |
| Agent runtime | Provider-agnostic structured tool calls; two distinct prompt/role contracts |
| Chain access | Hedera SDK/Agent Kit, mirror node API, EVM adapter using viem if needed |
| DeFi | SaucerSwap quote and swap; Bonzo lending optional after real integration spike |
| Persistence | SQLite WAL + migrations for a single persistent worker, or PostgreSQL if already provisioned; no ephemeral serverless filesystem |
| Evidence | Canonical JSON, SHA-256 commitments, HCS, public read-only artifact URL |
| ENS | viem + official ENSv2/ENS CLI resources; Sepolia first |
| x402 | Stable compatible x402 v2 packages, Hedera exact scheme, Blocky402 testnet facilitator |
| Tests | Vitest, fast-check, Playwright; Foundry only for optional custom Solidity |
| Hosting | Hosted UI, persistent HTTPS API/worker, protected secrets, public read-only demo |

Pin exact versions after a compatibility smoke test. The Bonzo plugin advertises Agent Kit v4 support; do not assume it is compatible with the chosen SaucerSwap plugin version. Use isolated adapters or direct documented contracts if necessary.

### Repository layout

```text
runway/
  apps/web/                  # terminal, read-only judge mode
  apps/api/                  # API, worker, authentication, scheduler
  apps/risk-provider/        # optional x402 data endpoint
  packages/domain/           # types, fixed-point math, canonicalization
  packages/simulator/        # state transitions, scenario replay
  packages/optimizer/        # finite candidate search and ranking
  packages/agents/           # strategist/adversary schemas and prompts
  packages/policy/           # authorization, spend reservations, limits
  packages/hedera/           # balances, quotes, execution, HCS
  packages/identity/         # ENS and HCS-14
  packages/payments/         # x402 client / capped payer
  packages/governance/       # optional Bloxchain integration
  packages/evidence/         # content hashes, verification, replay CLI
  benchmarks/                # seeded fixtures, baselines, output scripts
  tests/                     # unit, property, integration, e2e, security
  docs/                      # architecture, assumptions, sponsor matrix
  evidence/                  # sanitized testnet transaction evidence
  .env.example
  README.md
  pnpm-lock.yaml
```

## 9. Domain model and accounting semantics

Use atomic units for token balances. USD-equivalent values are analytical only; obligations are modeled in settlement-asset units. Convert using timestamped prices, never implicitly treat a depegged asset as $1. Exclude gas reserve and prior commitments from available funds.

```ts
type Mode = 'LIVE_TESTNET' | 'SIMULATION';
type Units = string; // serialized non-negative integer, parsed as bigint
interface Asset { id: string; decimals: number; symbol: string; chain: string; }
interface Balance { assetId: string; free: Units; reserved: Units; }
interface Position {
  id: string; protocol: string; assetId: string; supplied: Units;
  borrowed: Units; collateralEnabled: boolean;
  maxWithdrawable: Units; observedAt: string;
}
interface Obligation {
  id: string; assetId: string; amount: Units; dueAt: string;
  priority: number; status: 'OPEN' | 'RESERVED' | 'SETTLED' | 'CANCELLED';
}
interface Snapshot {
  id: string; network: string; mode: Mode; accountId: string;
  observedAt: string; sourceHeights: Record<string,string>;
  balances: Balance[]; positions: Position[];
  quotes: Quote[]; prices: Price[]; obligations: Obligation[];
  policyHash: string; provenance: SourceObservation[];
}
interface Scenario {
  id: string; seed: string; horizon: string[];
  priceFactorsBps: Record<string, number[]>;
  withdrawalCapacityBps: Record<string, number[]>;
  slippageMultiplierBps: number[]; feeMultiplierBps: number[];
  addedObligations: Obligation[]; unavailableProtocols: string[][];
}
```

Define and test whether `free` excludes `reserved`; in RUNWAY it does. Total wallet holdings are `free + reserved`. Reserve operations move balances between those fields, not create new value. Protocol deposits are separate from wallet holdings; borrowed assets appear in wallet once and debt appears as a separate liability. Avoid counting both withdrawable collateral and its hypothetical sale proceeds.

Every source observation has provider, network, observed time, received time, retrieval status, payload hash and provenance classification. Partial observations are not silently coerced to zero. A test token with no credible market price can be assigned an explicitly labeled synthetic price for scenario replay only; real execution guards use actual token units and valid quotes.

## 10. Financial model and scenario engine

### 10.1 State transitions

Let time steps be now, each open obligation deadline, and horizon end (maximum 72 hours in MVP). Simulate each candidate from the identical initial snapshot for every scenario. The current intervention is performed at t0 under current execution estimates; later events evolve under scenario parameters. Future planned steps are conditional and must be re-evaluated before real execution, not assumed executable.

Allowed action types:

```ts
type Action =
  | { kind: 'NOOP' }
  | { kind: 'SWAP'; from: string; to: string; input: Units; minOutput: Units; quoteId: string }
  | { kind: 'WITHDRAW'; positionId: string; amount: Units }
  | { kind: 'REPAY'; positionId: string; amount: Units }
  | { kind: 'RESERVE'; obligationId: string; amount: Units };
```

MVP should disable new borrowing. Reserve is a local ledger designation, not an on-chain transfer, and cannot satisfy the Hedera DeFi execution gate by itself. Withdraw/repay are enabled only when adapter capabilities and liquidity are genuinely verified.

Simulator enforces token conservation, protocol liquidity limits, quote bounds, fees, gas minimum, token decimals, collateral restrictions and action ordering. Apply price and liquidity shocks together rather than testing each independently only. If an action would fail, model its failure or explicitly reject it; never assume impossible withdrawals.

### 10.2 Coverage at each deadline

For a candidate plan `p`, scenario `s`, and deadline `t`:

```text
R(s,p,t) = available settlement-asset units after prior payments
           + reserved units earmarked for currently due obligations
D(s,t)   = total still-unpaid obligations due at t in that asset
coverage(s,p,t) = R(s,p,t) / D(s,t), when D > 0
shortfall(s,p,t) = max(0, D(s,t) - R(s,p,t))
```

Reserve and pay obligations once in the simulation. Carry remaining unpaid amounts forward as arrears. Do not add prospective proceeds from volatile assets unless a valid simulated conversion is included. Report coverage as not applicable when due amount is zero. Compute worst shortfall in settlement units and normalize by original total due for cross-scenario comparisons.

For lending positions, use protocol-specific collateral liquidation thresholds and actual debt units where available; otherwise mark health-factor data unavailable and prohibit risk-increasing actions. Health-factor computation must use compatible price units and collateral factors; do not treat a generic formula as authoritative for every protocol.

### 10.3 Stress scenarios

Use explicit seeded scenario sets with documented severity; not calibrated forecasts. Core templates: base case; HBAR price fall; limited withdrawal liquidity; stable/test-asset conversion stress; high fees and slippage; oracle outage; new payment; correlated multi-factor shock; stale quote; protocol unavailable. Example severity levels: 10%, 25%, 40% adverse HBAR price movement and 0%, 50%, 100% withdrawal-capacity reduction. Historical data can inform ranges but must be distinguished from synthetic shocks.

Separate financial stress scenarios from operational failure cases. Oracle unavailability should drive a fail-closed execution decision, not invent a market price. Use scenarios compatible with the real executable adapters. Maintain 100+ seeded evaluation cases, including severe impossible cases, benign cases and held-out cases with randomized correlated factors. Record seed and generator version.

### 10.4 Optimization

Finite bounded search is preferable to implementing a general stochastic solver during the hackathon. Include NOOP, swap-to-reserve, withdraw-to-reserve, withdraw+swap, repay+withdraw if applicable, and partial sizes around the actual reserve gap and policy boundaries. Deduplicate identical sequences. Restrict to a maximum of two chain actions in the MVP (plus local reserve operations). Cap candidate count (e.g. 64) and scenarios (e.g. 100 per evaluation), with deterministic ordering and explicit truncation.

Hard constraints:

- No unauthorized asset, protocol, account or contract; no negative balance; no unapproved new borrowing.
- Keep minimum native gas buffer, preserve required debt health and avoid overspending available assets.
- Follow exact per-action and rolling-period caps, approvals, deadline, quote bounds and permitted settlement currency.
- Meet obligations in all explicitly designated mandatory stress scenarios, if possible; optional scenario performance is a secondary criterion.

Selection order:

1. Eliminate invalid actions and policy violations; include feasible NOOP if safe.
2. Among plans satisfying all mandatory scenario constraints, minimize execution cost + estimated lost yield + modeled optional-scenario shortfall penalty, with weights in the policy. Express all components in consistent settlement units.
3. Tie-break by smaller principal moved, fewer chain operations, then canonical plan ID. If NOOP has the lowest cost and meets constraints, select NOOP.
4. If no plan satisfies required constraints, return ESCALATE, report the least-shortfall feasible alternatives as suggestions; do not silently execute unsafe plans. Emergency partial mitigation requires explicit approval and separate policy support; out of MVP scope.

Use integer/rational fixed-point arithmetic with conservative rounding. Cost estimates must avoid double-counting slippage already reflected in executable quotes. Report estimated yield opportunity cost separately from actual transaction expense. Define the search scope: lowest modeled cost among evaluated candidates, not proof of global optimality.

```text
snapshot = read_consistent_state()
base_candidates = enumerate_bounded_actions(snapshot, policy)
proposal = strategist.propose(snapshot_summary, allowed_actions)
challenge = adversary.challenge(snapshot_summary, proposal, base_scenarios)
candidates = canonicalize_and_validate(base_candidates + proposal.actions)
scenarios = canonicalize_and_validate(base_scenarios + challenge.scenarios)
results = replay_each(candidates, scenarios, snapshot, policy)
choice = deterministic_rank(results, policy)
commit_evidence(snapshot, candidates, scenarios, results, choice)
if choice is NOOP or ESCALATE: record_and_stop()
else: authorize_refresh_execute_reconcile(choice)
```

### 10.5 Illustrative end-to-end case (not live results)

Assume $2,000 spendable stable-value units, $6,000 HBAR equivalent, $8,000 lending deposits and $7,000 due in 48 hours. If HBAR falls 40% and only $1,000 of lending deposits can be withdrawn, accessible resources after permitted conversions are at most $6,600 before costs. A pre-shock plan withdrawing $3,000 and swapping enough HBAR to actually receive $2,200 produces $7,200 settlement reserve before the event, or $200 above the obligation. Include costs and slippage when computing actual required inputs. If the settlement asset itself depegs, evaluate the obligation in the currency actually owed; never silently imply $7,200 nominal equals $7,200 purchasing power.

Scale down quantities for testnet. The stress panel may run synthetic dollar scenarios while the live execution panel uses actual test tokens and quotes. Link them using a clearly described mode mapping; do not claim a simulated $16,000 treasury is deployed capital. A better demo uses one observed testnet snapshot for both stress modeling and actual executable action selection, with synthetic shock factors only.

## 11. Agent design and autonomy

### Strategist

Input: normalized financial snapshot, obligations, current policy, approved capability descriptors. Output: structured candidate plans, assumptions and rationale codes. Proposes sizes, action sequencing, NOOP and escalation options. No private key, raw calldata or arbitrary URL fetch authority.

### Adversary

Input: same snapshot plus proposed candidates. Output: bounded scenario amendments, potential failure modes, affected positions, evidence and severity. Must be able to challenge a previously attractive plan (for example, liquidity haircut invalidates a withdrawal). No arbitrary execution authority.

### Governor

A deterministic policy engine is authoritative. Optionally use a separate reviewer agent to explain violations, but never allow an LLM to override deterministic safety. Do not call the deterministic governor an independent AI agent in sponsor claims. Two real model roles are sufficient for meaningful coordination.

### Orchestrator

Records each role's input/output, schema version, model/version, latency, error and hash. Reject malformed proposals and constrain numeric ranges. If the model fails, show DEGRADED; deterministic candidates may still be displayed, but do not present fallback behavior as a fresh AI-selected action. For the qualifying demo, demonstrate that a genuine AI contribution changed the candidate set or stress evaluation and that the resulting plan executed without a human selecting a prewritten answer.

Use an event-triggered loop with bounded polling, deduplicated evaluation jobs, cooldown and hysteresis. New obligation, material price movement or quote/liquidity change can trigger reevaluation. Human authorizes automation once within caps; no mandatory manual selection of every small routine action. The demo may use a Run Evaluation trigger without predetermining the choice.

## 12. Hedera integration and real execution

### Adapter contracts

```ts
interface DefiAdapter {
  capabilities(network: string): Promise<Capability[]>;
  readPositions(accountId: string): Promise<Position[]>;
  quote(action: Action): Promise<Quote>;
  preflight(action: Action, quote: Quote): Promise<PreflightResult>;
  buildTransaction(action: Action, quote: Quote): Promise<UnsignedTransaction>;
  confirm(txId: string): Promise<Confirmation>;
  reconcile(before: Snapshot, confirmation: Confirmation): Promise<ReconciledDelta>;
}
```

**Integration spike:** fund testnet wallet, confirm account/token IDs and associations, verify router/pool addresses against official documentation, read a real quote, execute tiny swap, confirm through SDK receipt and explorer/mirror data. Pin network-specific configuration, token decimals, chain identifier, expected contract selectors and code/address checks. Record transaction ID and account in `evidence/`. Never guess contract addresses.

For the real workflow, fresh read -> quote -> validate expected input/output, price impact, deadline, allowances, gas reserve -> create exact transaction -> sign in isolated executor -> submit -> confirm -> reconcile. Approve only the necessary amount where required; reject unlimited allowance. Lending integration follows same workflow with actual liquidity and withdrawal constraints. If public testnet liquidity is unavailable, prefer an officially documented alternative real testnet pool or a clearly labeled newly deployed testnet DeFi protocol with genuine economic state transitions; not a mocked execution.

### Execution state machine

```text
CREATED -> EVALUATING -> PLANNED -> POLICY_CHECKED
 -> APPROVAL_REQUIRED (optional) -> AUTHORIZED -> PREPARED -> SUBMITTED
 -> CONFIRMED -> RECONCILED -> EVIDENCE_PUBLISHED
Terminal or recoverable alternatives:
 NOOP, ESCALATED, REJECTED, EXPIRED, FAILED, UNKNOWN, PARTIALLY_EXECUTED,
 CONFIRMED_EVIDENCE_PENDING
```

Persist plan hash, approval binding, reserved spend, exact transaction identifier/serialized signed payload (encrypted/restricted), and network submission status before/around broadcast as supported. A timeout is UNKNOWN, not failure; reconcile the original transaction identifier before resubmission. If one step settles and another fails, do not pretend the sequence was atomic or promise rollback. Freeze remaining steps, reconcile current balances, re-evaluate with a new plan and authorization. Actual fee deltas are separate from estimated fees.

Use a per-treasury durable execution lock, unique idempotency key, transaction state CAS and atomic policy budget reservations. On recovery, check pending transactions before processing new jobs. HCS publication failures must not cause DeFi transactions to repeat. Re-try only evidence publication with stable IDs; dedupe any repeated HCS records during replay.

## 13. Policy enforcement and threat model

### Policy schema

```ts
interface Policy {
  id: string; version: number; chain: string; treasuryId: string;
  allowedAssets: string[]; allowedContracts: string[];
  maxInputByAsset: Record<string, Units>;
  dailySpendLimitByAsset: Record<string, Units>;
  approvalThresholdByAsset: Record<string, Units>;
  minNativeGasUnits: Units; maxSlippageBps: number;
  maxQuoteAgeMs: number; maxPriceAgeMs: number;
  minHealthFactorBps: number; allowNewDebt: false;
  minimumReserveByAsset: Record<string, Units>;
  paused: boolean;
}
```

Example defaults only: 1% maximum slippage, 30-second quote age, 60-second price-age threshold if supported by feed cadence, per-asset testnet caps configured by operator, no new debt. Configure thresholds against actual network/provider behavior; they are not universally safe values. Require approval for any plan exceeding routine limits but within the absolute policy ceiling. Approval cannot override an absolute prohibition. Bind approval to canonical plan hash, policy version, account, chain and expiration. On policy update, invalidate stale plans.

| Threat | Required defense |
|---|---|
| Prompt injection via market/news/risk-data payload | Treat as untrusted data; typed schema; bounded numeric fields; no tool instructions from payload |
| Malicious quote or resolver record | Allowlist network, asset, endpoint host and destination contract; verify identity and independent quote bounds |
| Secret exposure | Server-only restricted signer, dedicated low-value testnet account, redacted logs, no browser/LLM private key |
| Arbitrary calldata | Build from typed actions and verified ABI/selector; reject raw calldata from agents |
| Stale state / slippage | Re-read before signing, min output/deadline, quote/price freshness, replan on mismatch |
| Concurrent spending / replay | Durable lock, idempotency key, budget reservation, approval nonce and expiry |
| x402 budget drain | Separate capped payer, exact amount/network/payee allowlist, duplicate-payment checks, no automatic retries after uncertain settlement |
| Malicious ENS endpoint / SSRF | HTTPS, allowlisted domain or validated public addresses, block private/link-local IPs and redirects, request timeouts, signed agent responses |
| Public demo abuse | Read-only visitor mode; authenticated operator mutation; rate limits, quotas, no public signer access |
| Stuck transaction or outage | Pause, reconcile UNKNOWN, bounded retries, user-visible degraded state |

The Hedera signer is governed by off-chain validation in MVP, not by Bloxchain on Hedera. This trust boundary must be disclosed. Mainnet and production custody require audited on-chain policy enforcement and further security review; do not market the hackathon demo as audited or safe for material funds.

## 14. HCS Proof of Decision and replay

Two evidence stages prevent retroactive changes to a plan after observing the outcome:

1. **Decision commitment:** persist immutable canonical bundle (snapshot, source provenance, scenario seeds and full scenario definitions, validated candidate set, policy, deterministic engine version, evaluation results, selected plan and role traces). Anchor its digest to HCS before autonomous execution. If anchor unavailable, fail closed for the demo or explicitly label a local-only analytical run; no hidden downgrade.
2. **Execution commitment:** after confirmation/reconciliation, create linked evidence with pre-decision digest, actual tx ID(s), receipt/status, verified deltas and post-state hash; anchor it to HCS. On publication failure, show EVIDENCE_PENDING and retry only publication.

Canonicalize JSON using a documented deterministic algorithm (e.g. RFC 8785-compatible canonicalization with integer token amounts serialized as strings); SHA-256 over UTF-8. Record artifact byte length, URI and hash. Compact HCS message stays within network limits; large data lives in public immutable/content-addressed storage or a versioned public evidence path with hash verification. Never put secrets, private payroll records, user identifiers or unredacted prompts on a public ledger. The demo uses synthetic obligations suitable for publication.

```json
{
  "schema": "runway.evidence.v1",
  "type": "DECISION_COMMITTED",
  "decisionId": "example-id",
  "network": "hedera:testnet",
  "mode": "LIVE_TESTNET",
  "bundleHash": "<computed SHA-256>",
  "bundleUri": "<actual published read-only URL>",
  "policyHash": "<computed SHA-256>",
  "engineVersion": "<git commit or pinned build>",
  "selectedPlanHash": "<computed SHA-256>",
  "agentIdentity": "<registered identity>"
}
```

Verification CLI: fetch bundle -> validate canonical hash against HCS -> recompute deterministic simulations using recorded candidates/scenarios (do not rerun nondeterministic LLM) -> compare ranked decision -> independently check confirmed transaction and link to execution commitment. Verify chain evidence through an independent mirror/receipt query; a stored transaction string alone is not sufficient. Tampering tests change one scenario value, candidate amount or policy field and require verification failure. HCS attests to ordering/integrity of commitments, not economic accuracy or authenticity of every external data source.

## 15. ENSv2, x402 and governed account integrations

### ENSv2 (P1)

Register an available parent name/subnames on a supported ENS network (Sepolia first). Suggested roles: strategist.<registered-parent>, adversary.<registered-parent>, risk.<registered-parent>. Names are examples, not registered assets. Use official ENSIP records for endpoint/capability and identity where applicable; consult exact record keys in ENSIP-25, 26, 28 and 31. Avoid inventing canonical standard field names. Resolve through the actual registry/resolver and use the result to discover the Adversary or risk-data service. Validate HTTPS host and identity signature. Show a successful resolution, remote role invocation and denied invalid identity; update a record and demonstrate discovery reflects the update after cache expiry. Hosted demo is mandatory for ENS; if registration fails, show blocked status and do not submit as qualified.

### HCS-14 (P1)

Create a canonical agent identifier through official standard/SDK. Because an offline UAID alone is not on-chain registration, bind it to an actual on-chain agent profile/identity record (e.g. supported Hedera DID/profile registration) and publish/resolve the binding. Link agent identity to public evidence and ENS records where supported. Do not claim a standard-compliant registration until tested against the current standard and registry.

### x402 (P1)

Risk provider serves a fresh bounded scenario-data pack (for example, derived volatility/liquidity observations with original timestamps, assumptions and provenance). Use genuine data or explicitly labeled simulation parameters, not a fake commercial feed. Provider may be team-operated for this DeFi category; disclose ownership. The Adversary requests the endpoint, receives 402 requirements, decides whether to purchase within budget, signs with its separate testnet payer using the advertised exact Hedera scheme, receives settled response and consumes validated data in the scenario set. Use Blocky402 `/supported` to verify current network/fee-payer/asset before coding; follow x402 v2 resource/client flow. Save response hash, payment tx and consumed fields. If a payment was successful but resource retrieval failed, reconcile before any retry. No manufactured payment proof or claim of revenue.

### ParticleCS (P2)

Hedera is not in the reviewed Bloxchain supported network list. Use Sepolia only if P0/P1 are stable. Deploy a genuine governed Account with official packages/addresses; no local imitation. Govern a real part of RUNWAY's cross-chain control plane: an allowlisted risk-configuration registry on Sepolia that controls which supplemental risk sources can be consumed. Role A (strategist/operator) may request permitted registry updates; role B (reviewer) authorizes sensitive updates under actual Bloxchain rules; unauthorized actor or forbidden selector fails on-chain. The Hedera agent reads finalized config and validates freshness before consuming paid risk sources. This governs source configuration, not Hedera treasury custody. Keep the core allowlist and fail-closed behavior even without the optional registry. Check the official BasicAccount timing and permission semantics early; direct approval can have a one-day minimum time lock, so use only documented permitted paths or start provisioning immediately. Do not bypass required controls. Demonstrate actual permitted and rejected transactions, not just frontend disabled buttons; include explorer evidence, current SDK versions, repo and submitted feedback form. Skip the sponsor if this cannot be meaningful and complete.

## 16. Persistence, API and operations

### Minimum data tables

| Table | Key records |
|---|---|
| treasuries | owner, account, chain, mode, active policy, pause flag |
| obligations | treasury ID, asset, amount, deadline, status, reserved amount |
| policies | immutable version, canonical payload/hash, creator, activation |
| snapshots | source timestamps, payload hash, network, provenance |
| decisions | snapshot/policy hashes, role traces, candidate/scenario bundle, selection, status |
| approvals | plan hash, actor, expiry, nonce, consumed timestamp |
| executions | unique idempotency key, action index, transaction ID, status, actual deltas |
| budget_reservations | treasury, asset, amount, state, time window |
| evidence | decision and execution hash, public URI, HCS topic/sequence, publish state |
| data_payments | request id, payee, amount, settlement status, response hash |
| agent_identities | ENS name, on-chain identity, resolved endpoint, last verified time |

Database timestamps UTC. API serializes amounts as decimal integer strings. Apply strict input validation and access control for treasury IDs. Include schema migration and sanitized demo seed. Use a durable job queue/outbox or DB-backed polling with leases and recovery. Keep `decisionId`/`executionId` correlation IDs throughout logs.

### API contract (suggested)

| Method + path | Purpose / authorization |
|---|---|
| GET /v1/treasuries/:id | Snapshot, obligations, coverage summary; permitted read access |
| POST /v1/treasuries/:id/obligations | Create obligation; operator only |
| PATCH /v1/obligations/:id | Edit/cancel unexecuted obligation; operator only |
| PUT /v1/treasuries/:id/policy | Versioned policy update; operator only |
| POST /v1/treasuries/:id/evaluations | Enqueue live or simulation evaluation; operator for live; capped public simulations |
| GET /v1/decisions/:id | Status, alternatives, rationale, links |
| POST /v1/decisions/:id/approve | Bind explicit authorization to current plan; operator only |
| POST /v1/treasuries/:id/pause | Stop new signing; operator only |
| GET /v1/decisions/:id/evidence | Sanitized public artifact and network references |
| GET /v1/benchmarks/latest | Versioned benchmark outputs and seed metadata |
| GET /v1/agents/:name/resolve | Real ENS lookup and verification status |
| GET /healthz | Process status; no secrets |
| GET /readyz | DB, chain and required adapter health |

Enqueue evaluation asynchronously and return ID/202; use polling or SSE for updates. Never return private keys, signed secret payloads or internal prompts. Standard error codes include `STALE_PRICE`, `QUOTE_EXPIRED`, `UNSUPPORTED_ASSET`, `INSUFFICIENT_LIQUIDITY`, `GAS_RESERVE`, `POLICY_LIMIT`, `APPROVAL_REQUIRED`, `NO_FEASIBLE_PLAN`, `EXECUTION_UNKNOWN`, `EVIDENCE_PENDING`.

### Configuration and reliability

`.env.example` documents `HEDERA_NETWORK=testnet`, funded account and protected signer configuration, mirror/RPC endpoint, HCS topic, token/contract config path, database URL, LLM model/key, ENS network/RPC, optional x402 facilitator and payer, optional Bloxchain config. No actual secret values committed. Default mainnet disabled. Validate all required configuration at startup, reject network/account mismatches. Structured logs, latency and error counters, health endpoints, network timeouts, bounded retry with backoff, and persistent storage. Read-only public demo must remain usable if the execution worker is disabled or external providers are down, with truthful status and recorded evidence.

# PART C — VERIFICATION, DELIVERY AND JUDGING

## 17. Benchmark design and rigorous evaluation

Build a deterministic comparison harness before UI polish. Each baseline sees the same starting portfolio, obligations, scenario path, available action adapters, risk caps and estimated execution costs. No baseline gets deliberately impossible permissions. Scenario generator training/tuning seeds are separate from held-out evaluation seeds. Compare decisions with the same information available at t0; do not give RUNWAY hindsight about a sampled future while baselines lack it.

Baselines: (1) no action; (2) fixed reserve allocation; (3) reactive liquidity manager that responds when coverage becomes inadequate; (4) cash-first conservative reserve; (5) optional yield-first strategy under the same restrictions. Add ablation: deterministic planner without AI-generated candidates/challenges vs full RUNWAY. If AI adds no improvement, report that and refine its role rather than fabricate impact.

Report by baseline and stress family: missed obligation count, total shortfall, worst shortfall, average cost, number of interventions, unnecessary trades on benign paths, liquidity coverage by deadline, runtime and policy failures. Include per-case CSV/JSON, seeds, policy hash and source/version. Summarize using counts, medians and worst-case tails; avoid statistical significance claims without appropriate analysis. The simulator is a model, not live historical investment performance.

## 18. Test plan / acceptance gates

| Test family | Mandatory cases |
|---|---|
| Accounting unit/property | Token decimal conversions, rounding, reservation conservation, no double-counting debt/collateral, multiple deadlines, unpaid carry-forward, zero obligations |
| Simulation | Joint shock, withdrawal cap, depeg, fee spike, impossible obligation, benign safe NOOP, different candidate ordering, seed reproducibility |
| Policy | Disallowed asset/contract, excessive trade, daily limit, stale quote, gas reserve, debt prohibition, paused treasury, approval mismatch and expiry |
| Agent | Malformed JSON, out-of-range proposed action, injected instructions, role timeout, meaningful critique changing evaluation |
| Execution | Confirmed swap, rejected preflight, SDK timeout UNKNOWN, duplicate evaluation, restart recovery, partial completion, HCS failure after settlement |
| Evidence | Hash match, altered input rejection, deterministic replay, HCS link and independent receipt verification |
| ENS | Valid resolving name, stale cache, missing name, malicious endpoint, record update |
| x402 | Real 402/settlement, over-budget decline, unsupported asset, settlement response lost, payload provenance |
| UI / E2E | Hosted scenario, operator restrictions, network labels, decision explanation, mobile layout, pause and evidence links |
| Optional governance | Real allowed and denied on-chain calls, role separation, feedback submission |

CI runs lint, typecheck, unit/property and deterministic benchmarks; live testnet integration runs separately using funded restricted accounts. Save passing outputs with git commit. Do not optimize for arbitrary test counts. A red P0 test blocks release. Target deterministic planner runtime under 2 seconds for 64 x 100 bounded evaluations on reference hardware; measure and report actual results. Model/network latency shown separately. Graceful failure beats a false success.

## 19. Delivery schedule and prioritization

Remaining time is approximately three calendar days as of December 3. Assumes a small team; reduce scope if fewer engineers or integration blockers emerge. Assign owners immediately.

| Time (WAT) | Milestone | Exit criteria |
|---|---|---|
| Dec 3 night / Dec 4 early | Chain spike and repository | Real testnet swap confirmed; adapters and assets documented; demo account funded |
| Dec 4 morning | Domain/simulator | Multi-deadline accounting, deterministic stress replay, NOOP/ESCALATE, core tests |
| Dec 4 afternoon/evening | Planner and safe executor | AI roles influence evaluated strategies; valid selected action automatically executes; policy denial and reconciliation work |
| Dec 5 morning | Evidence and benchmarks | HCS decision/execution commitments, replay CLI, held-out benchmark output and limitations |
| Dec 5 afternoon | UI + ENS + identity | Hosted end-to-end demonstration; resolving agent identities; sponsor evidence |
| Dec 5 evening | x402 and stretch review | Real paid data response consumed; Bloxchain only if all critical gates green |
| Dec 6 morning | Freeze and test | Full demo repeated twice; reproducible install; final docs; public explorer links |
| Dec 6 by 3 PM | Submit | Project form, repository, hosted link, 2–4 minute demo, appropriate sponsor selections |

Official deadline is 6 PM WAT. Time-box optional integrations; do not sacrifice qualifying DeFi action or evidence for sponsor breadth. If working with two engineers: engineer A owns finance/agents/benchmarks; engineer B owns chain/execution/evidence; both coordinate UI and final recording. With a third engineer, assign frontend/ENS/x402; Bloxchain only after acceptance gates.

## 20. Demo storyboard (3:30 target)

| Timestamp | Judge sees |
|---|---|
| 0:00–0:20 | Hook: a treasury can be wealthy and unable to pay tomorrow. Show actual testnet account and dated obligation. |
| 0:20–0:45 | Introduce stress scenario, binding liquidity deficit and baseline result. Clearly label simulated shocks. |
| 0:45–1:15 | Strategist proposes multiple plans; Adversary changes scenario; deterministic evaluation ranks or rejects alternatives. Show concrete reason. |
| 1:15–1:45 | Agent chooses real transaction, checks caps and quote, submits and confirms Hedera DeFi action. Use actual account/tx link. |
| 1:45–2:10 | Reconciled balances and updated modeled reserve. Trigger a policy-invalid move and demonstrate it cannot be signed. |
| 2:10–2:35 | Open HCS receipt and independently replay chosen plan. Show changed obligation producing a different result or NOOP. |
| 2:35–2:55 | Show measured benchmark comparison with seed, actual outcome and limitation. |
| 2:55–3:15 | Show functional ENS discovery, HCS identity and real x402 data receipt, if complete. |
| 3:15–3:30 | Optional Bloxchain allowed/denied evidence if complete; close on why deadline-aware intelligence matters. |

Record real flow with sufficient confirmation time. Edits may compress network waiting, but label them and retain unedited transaction evidence. No fake terminal outputs. Avoid a long architecture presentation before the core demo.

## 21. Submission package and judge-facing evidence

- Public GitHub repo with commit history, exact setup commands, sample non-secret config, supported networks/addresses, architecture, model and simulation assumptions, test/benchmark commands and actual outputs.
- Working hosted demo with read-only public access and authenticated live signer operations.
- 2–4 minute video; satisfies the stricter event-wide duration.
- `docs/SPONSOR_MATRIX.md`: each official requirement mapped to actual implementation file(s), test, deployed account/contract and demo timestamp. Mark missing features as not qualified rather than implying success.
- `evidence/manifest.json`: chain/network, demo treasury, verified DeFi transaction IDs, HCS topic and sequence numbers, bundle URIs and hashes, ENS names and resolution links, on-chain identity reference, x402 settlement reference, optional Bloxchain allowed/denied tx references, git commit and demo URL. Populate only with real values.
- Bloxchain feedback form completion if submitted to that sponsor. Include explicit note and repository URL as requested.
- `docs/LIMITATIONS.md`: testnet, model coverage, synthetic vs live boundaries, custody trust model, adapter compatibility, no guarantees, unimplemented integrations.

## 22. Final go/no-go definition

**Hedera submission-ready:** public repo, hosted demonstration, actual AI-influenced selected DeFi operation confirmed on Hedera, robust scenario comparison and policy gate, HCS evidence and honest disclosure of unfinished bonus areas. Do not submit a dashboard-only build as an agent.

**ENS submission-ready:** actually registered and resolving name(s) on Sepolia/Mainnet, verified live discovery used in the workflow and a public working demo. A video or hardcoded records alone do not qualify.

**ParticleCS submission-ready:** official supported network, real governed Account and meaningful product integration, actual allowed and denied on-chain behavior, source/explorer evidence, video and feedback form. If incomplete, leave this prize unselected.

**Finalist-ready:** clear problem, measurable advantage, end-to-end execution, strong failure/recovery demonstration, reproducible evidence, usable interface, and honest limitations. A smaller coherent product beats an integration checklist full of stubs.

## 23. Coding-agent execution directive

Implement RUNWAY from this specification, not as an AI-themed dashboard. Begin with a real Hedera testnet DeFi spike; record actual evidence. Implement financial accounting and simulation as pure deterministic modules before integrating LLM roles. Make agent-generated proposals and adversarial challenges observable and meaningful; keep signing isolated. Prove state-dependent decision-making, safe refusal, actual execution, post-state reconciliation and replayable HCS evidence. Benchmark fairly against explicit baselines and an AI ablation. Never hardcode the winning decision, generate fake explorer IDs, fabricate benchmark results, claim testnet tokens as real assets, or imply Bloxchain protects Hedera funds. Label mocks and simulations; never let them satisfy live sponsor acceptance tests. Commit in small verified increments, maintain sponsor matrix and run tests before moving to the next gate. Report blockers honestly and reduce optional scope before compromising the core.

## 24. Source of truth and implementation references

Reviewed December 3, 2026. The event rules and current package/network catalogs take precedence over this proposed engineering design. Validate SDK versions, addresses, liquidity, faucet access and credentials during the initial spike; they have not been execution-tested by the author of this specification.

1. ETHGlobal official prizes: https://ethglobal.com/events/agenticmarkets/prizes
2. ETHGlobal submission guidelines: https://ethglobal.com/events/agenticmarkets/info/details
3. ETHGlobal participation information: https://ethglobal.com/events/agenticmarkets/info/start
4. Hedera docs: https://docs.hedera.com/ ; Agent Kit: https://github.com/hashgraph/hedera-agent-kit-js
5. SaucerSwap plugin: https://github.com/blockydevs/hedera-agent-kit-saucer-swap-plugin ; protocol docs: https://docs.saucerswap.finance/
6. Bonzo plugin: https://github.com/Bonzo-Labs/bonzoPlugin ; protocol docs: https://docs.bonzo.finance/
7. ENSv2 docs: https://docs.ens.domains/ensv2/overview ; agent records: https://docs.ens.domains/ensip/26 ; verification: https://docs.ens.domains/ensip/25 ; account consent: https://docs.ens.domains/ensip/28 ; payment preferences: https://docs.ens.domains/ensip/31
8. HCS-14 SDK: https://hol.org/docs/libraries/standards-sdk/hcs-14/overview/
9. Blocky402 quickstart and supported networks: https://blocky402.com/docs/quickstart/ ; https://blocky402.com/docs/networks/
10. Bloxchain docs: https://docs.bloxchain.app/developers ; repo: https://github.com/PracticalParticle/Bloxchain-Protocol ; official address catalog: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json ; feedback: https://forms.gle/DKkTisEkeEeh7nay7

**Decision log:** The specification chooses testnet-first, bounded search, a 72-hour horizon, settlement-asset accounting, no new debt, a single persistent worker, and ParticleCS as stretch. These are proposed design decisions to maximize feasibility and demonstrability, not official sponsor requirements. Current competitor submissions and actual testnet integration health have not been exhaustively verified. The implementation, measured results, registered identities and transactions must be produced by the build team.
