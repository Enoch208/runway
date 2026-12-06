# Swap planner benchmark

Run with Node 24 from the repository root.

```sh
node --test tests/planner*.test.ts
node benchmarks/run.ts
node benchmarks/run.ts --json > /tmp/runway-benchmark.json
node packages/evidence/cli.ts demo /tmp/runway-decision.json
node packages/evidence/cli.ts replay /tmp/runway-decision.json
```

The JSON export includes every starting snapshot, policy hash, realized market event, policy outcome and family summary. The tracked [summary](summary.json) is the deterministic output for seed 12062026 and generator `runway-held-out-v1`. The web demo uses seed 41205. To verify an independently retained digest, pass it as the final argument to `replay`. You can also run `cli.ts plan input.json bundle.json` with a modified snapshot. Bundle output uses exclusive file creation.

## Experiment

Each of 128 synthetic treasuries has spendable settlement tokens, separately earmarked funds, HBAR, a constant-product pool, and a payment due in 12 hours. At opening, every policy sees the same scheduled invoice, fee and gas estimates, caps, and modeled scenarios. At the deadline all five see the realized quote and any new invoice, and can trade again within their remaining budgets. The realized event stays hidden until that second decision. Seeded cases cover a benign path, an HBAR drawdown with thinner liquidity, a new invoice, and a combined shock.

| Strategy | Action at each opportunity |
| --- | --- |
| Hold | Keep the opening portfolio. |
| Fixed reserve | Target half of treasury value in settlement tokens using the current pool spot mark. |
| Reactive | At the payment deadline, convert enough to pay the invoices and preserve the required reserve, up to the available cap. |
| Cash first | Convert as much HBAR as policy permits. |
| Deterministic planner | Rank candidate sizes against the mandatory scenarios. Escalation leaves the treasury holdings intact. |

Funding uses minimum settlement output, including modeled pool fees, price impact and slippage tolerance. Gas consumes HBAR. Cost sums gas, execution loss relative to spot and estimated yield forgone. The 12-hour experiment stays inside one spending window. Each strategy faces identical caps. The benchmark closes at the payment deadline and counts each underfunded obligation once. Monetary summary values are settlement atomic units (six decimals). The median column reports the lower median. Benign trades are counted as unnecessary when holding the opening balances would pay all invoices and keep the reserve.

On this generator the deterministic planner and reactive baseline each missed **59 obligations**. Their respective mean modeled costs were **0.907229** and **3.512140** settlement tokens per case. Cash-first missed **44** at a mean cost of **9.084419**. The target of a 50% reduction against the reactive baseline was missed. When a capped trade cannot fully fund a mandatory path, RUNWAY escalates. Several baselines spend up to the cap on partial coverage, which reduces their total unpaid amount on impossible cases.

These are swap-only synthetic outcomes. The planner uses a conservative pool model and the full 72-hour opportunity-cost assumption on each trade. Future HBAR shocks change the mark on the unsold balance. Settlement obligations retain their specified denomination, and later conversions require a new quote.

## Paired model evaluation

We sent each of the 128 original opening snapshots to a local Gemma 3 4B Strategist and Adversary, for 256 calls. Each role saw only its normal production prompt and opening context. The realized event was withheld. Both policies used the same deterministic planner at the deadline. This isolates the contribution of the roles at the opening decision. The verifier checks every case seed, input digest and role context before comparing outcomes. The synthetic evaluator can use one valid contribution if its peer fails. In the live Hedera rehearsal, both role outputs must validate before either is applied.

| Across 128 cases | Deterministic opening | Model-assisted opening |
| --- | ---: | ---: |
| Missed obligations | 59 | 59 |
| Total unfunded settlement tokens | 71,525 | 71,525 |
| Trades | 49 | 47 |
| Total modeled cost in settlement tokens | 116.125380 | 132.822794 |

All 128 Adversary replies and 117 Strategist replies validated. We retained all 11 cases with an invalid proposal. The opening decision or size changed in 31 cases. For example, in new-invoice case `3448477435`, the larger opening swap reduced total modeled cost from 1.885236 to 1.876200. In new-invoice case `1563088387`, the larger opening swap raised cost from 6.363243 to 6.369625. In both examples, both policies funded the obligations. [Raw replies and prompt hashes](agent-role-replies.json) · [All paired outcomes](agent-results.json)

```sh
pnpm benchmark:agents
node benchmarks/agent-comparison.ts --json
```

Replay uses the saved replies and requires no model server. To collect a separate sample, serve `google/gemma-3-4b` on LM Studio’s loopback port 1234 and run `node benchmarks/record-agent-roles.ts /tmp/new-replies.json`. New model generations can differ. The original collection used the first 32 cases and then finished the same fixed cohort in order, preserving the original responses.

## Local replay

`runway.simulation.v1` retains the synthetic treasury, dated obligations, scenarios, policy, proposed swap sizes, decision and rejected alternatives. Its SHA-256 digest covers the UTF-8 canonical JSON payload with the `digest` field omitted. Object keys sort by UTF-16 code units, arrays retain their order, token amounts use decimal strings, and JSON numbers must be safe integers. Replay checks the digest and reconstructs the choice and all alternatives using the recorded engine version. A digest obtained independently can verify which bundle was supplied. Public anchoring and a confirmed transaction require the live integration.
