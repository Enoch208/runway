# RUNWAY

RUNWAY checks whether a Hedera treasury can cover dated payments over the next 72 hours. The local workspace compares holding HBAR with a range of swap sizes and shows the deadline, policy limit or stressed invoice behind each decision. The first integration reads a real SaucerSwap V1 quote on Hedera testnet.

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

The [testnet spike guide](docs/HEDERA_SPIKE.md) covers balances, the quote reader and the isolated execution CLI. The [recorded testnet quote](evidence/testnet-quote.json) contains the router, pool, token, timestamp and cross-check against Hashio at the same block. It records zero signatures and zero submissions. New quotes are observable at `GET /api/testnet/quote`. Synthetic planning and the isolated operator CLI have separate entry points.

The Adversary can now be discovered through ENSv2 on Sepolia. In the workspace, open **Activity & evidence → Check ENS records** to inspect the configured identity. **Decision explorer → Compare with agents** resolves the records again and verifies the remote role’s signature before applying its response. This checkout has no registered RUNWAY name. A [public Sepolia observation](evidence/ens-sepolia-read.json) and a [signed integration test](tests/discovered-adversary.test.ts) cover the resolver and decision path separately. The [ENS Adversary guide](docs/ENS_ADVERSARY.md) describes configuration and replay.

ParticleCS governance remains a stretch goal after the core acceptance gates. The [sponsor matrix](docs/SPONSOR_MATRIX.md) tracks their acceptance criteria, project comparisons and outstanding evidence. The [build provenance](docs/BUILD_PROVENANCE.md) identifies the reused Ovrane design and event-track implications. The [first-build limitations](docs/LIMITATIONS.md) list the open integration gates. See the [PRD/TRD](docs/RUNWAY_PRD_TRD.md) for the full product specification.
