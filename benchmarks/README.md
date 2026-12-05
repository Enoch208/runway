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

These are swap-only synthetic outcomes. The planner uses a conservative pool model and the full 72-hour opportunity-cost assumption on each trade. Future HBAR shocks change the mark on the unsold balance. Settlement obligations retain their specified denomination, and later conversions require a new quote. This benchmark measures the deterministic planner without model-role proposals. A comparison with a recorded model-assisted run requires role outputs for the same cases.

## Local replay

`runway.simulation.v1` retains the synthetic treasury, dated obligations, scenarios, policy, proposed swap sizes, decision and rejected alternatives. Its SHA-256 digest covers the UTF-8 canonical JSON payload with the `digest` field omitted. Object keys sort by UTF-16 code units, arrays retain their order, token amounts use decimal strings, and JSON numbers must be safe integers. Replay checks the digest and reconstructs the choice and all alternatives using the recorded engine version. A digest obtained independently can verify which bundle was supplied. Public anchoring and a confirmed transaction require the live integration.
