# Hedera testnet swap spike

**Verified through the quote stage on December 5, 2026.** At testnet block 43,951,172, SaucerSwap V1 quoted 247,696 atomic units of test USDC (0.247696) for 0.1 test HBAR. A call through Hashio at the same block returned the same amount as the mirror node. Both services can use Hedera mirror data. The quote expired after 30 seconds. The run used read-only access and produced zero signatures and zero transactions. The agent-selected swap, reconciliation against a live receipt, and HCS commitments remain open. [Captured response and raw cross-check](../evidence/testnet-quote.json)

## Reproduce the read

Run these commands from the repository root with Node 24 and the workspace dependencies installed.

```sh
pnpm --filter @runway/hedera swap quote
node packages/hedera/src/cli.ts quote 1000000
node --test tests/hedera.test.ts
```

The default input is 10,000,000 tinybars. A custom positive integer input can be as small as the pool will quote and as large as the spike cap of 0.1 test HBAR. The response includes expected output, minimum output, pool reserves, block number, timestamps and router code hash. The quote module reads these sources afresh and checks the pinned router, factory, pair, token order and reserves at the observed block. The settlement unit is the test token identified below. Its price and redemption value in USD are unverified.

| Entity | Verified testnet ID | Source |
| --- | --- | --- |
| SaucerSwap V1 RouterV3 | `0.0.19264` | [Official deployments](https://docs.saucerswap.finance/developers/contracts) |
| V1 factory | `0.0.9959` | [Official deployments](https://docs.saucerswap.finance/developers/contracts) |
| WHBAR token | `0.0.15058` (8 decimals) | [Testnet token record](https://testnet.mirrornode.hedera.com/api/v1/tokens/0.0.15058) |
| Settlement token | `0.0.5449`, symbol USDC, 6 decimals | [Testnet token record](https://testnet.mirrornode.hedera.com/api/v1/tokens/0.0.5449) |
| WHBAR / test USDC pool | `0.0.2661044` | [Pool directory](https://test-api.saucerswap.finance/pools/3), [mirror contract](https://testnet.mirrornode.hedera.com/api/v1/contracts/0.0.2661044) |

The factory returns the pool's EVM address, `0x87664e55d9606657f049139ff654390a72657667`. The route uses the HTS token addresses derived from their numeric IDs. [SaucerSwap V1 quote documentation](https://docs.saucerswap.finance/developers/v1/swap/swap-quote)

## Inspect a public account

The snapshot command accepts a numeric public account ID and never loads a signer. For example, inspect the SaucerSwap pool contract's account with:

```sh
node packages/hedera/src/cli.ts snapshot 0.0.2661044
```

This example is a protocol-owned account. Supply the public ID of the treasury you intend to inspect. The server-side entry point is `readTestnetSnapshot(accountId)` in [snapshot.ts](../packages/hedera/src/snapshot.ts). It anchors the Hashio HBAR balance and mirror HTS token balance to the same testnet block, reporting integer tinybars and six-decimal test USDC atomic units. Each observation includes its source, network and retrieval time. Balance reads older than 30 seconds are marked stale. Account and association lookups return current records without consensus read timestamps, so their freshness is unknown. An unavailable account or balance and an absent token association yield a null balance with a reason.

## Rehearse an invoice deadline

Visit `/workspace#rehearsal` and select **Run rehearsal**. The example account `0.0.3923` is the public treasury listed in the [test USDC token record](https://testnet.mirrornode.hedera.com/api/v1/tokens/0.0.5449). You can enter another public testnet account with a test USDC association.

The equivalent read is `GET /api/testnet/rehearsal?accountId=0.0.3923`. The balances, pool reserves and router quote share a testnet block. The two comparisons use the same modeled invoice amount, trade policy and 72-hour horizon. The deadline changes from seven days to 24 hours. Expand **Inspect rehearsal assumptions** to see the modeled fee and policy limits. A proposed swap is a deterministic simulation result. Its size can differ from the fixed reference quote shown in the balance panel.

The workspace marks the quote historical at expiry. Run the rehearsal again to read a new observation. A missing account, unavailable balance or stale quote prevents a new decision. The [recorded run](../evidence/testnet-rehearsal.json) contains the account, block, timestamps, router quote, illustrative inputs and both decisions. This read-only endpoint uses public data and never signs or submits a transaction.

As a second example, read the SaucerSwap pool account `0.0.2661044`. In a live check its HBAR balance fell below the modeled gas allowance and minimum reserve. The planner escalated the invoice due tomorrow. A later read will reflect the balances at its own block.

## Run with the Strategist and Adversary

In **Testnet rehearsal**, enter a public account and choose a deadline and HBAR cap under **Agent-assisted rehearsal**. **Run with agents** starts a new observation. The Strategist proposes bounded swap sizes and the Adversary can add a mandatory invoice stress. After the role calls, RUNWAY refreshes the account and pool, keeps the original invoice and policy, and ranks the candidates again. The role trace records accepted, rejected and unavailable replies. If economically relevant inputs changed, the final decision uses the fresh baseline.

Configure the model in the web process. A hosted HTTPS chat-completions endpoint uses `RUNWAY_MODEL`, `RUNWAY_MODEL_API_KEY` and optionally `RUNWAY_MODEL_ENDPOINT`. For an installed LM Studio model, bind its server to loopback, set `RUNWAY_MODEL_ENDPOINT=http://127.0.0.1:1234/v1/chat/completions` and set `RUNWAY_MODEL` to its model identifier. The local adapter requests schema-constrained JSON. Both paths use the worker's evaluation quota. The rehearsal can also report a planner-only decision when the provider is unavailable.

The web request is `POST /api/testnet/rehearsal` with JSON such as `{"accountId":"0.0.1390","deadline":"tomorrow","maxTradeTinybars":"10000000"}`. The account must already be associated with test USDC. A selected swap is simulated against the refreshed block using the exact sender, router, recipient, native value, slippage floor, gas and calldata. The result records the returned amounts or a failure. Holding or escalating skips the payable call. The mirror executes the simulation without a signer or ledger submission.

Select **Download replay** and keep its displayed SHA-256 separately. Run `pnpm replay <file.json> <expected-digest>` to check the artifact, reconstruct the ranked decision from recorded inputs and role replies, and validate the recorded call and outcome offline. The digest identifies this local record. Historical mirror responses and model replies are observations captured by the worker.

A [saved run for public account `0.0.1390`](../evidence/testnet-agent-rehearsal.json) used Gemma 3 4B locally for both roles. The Strategist added six candidates. The Adversary added a 15% invoice stress, which raised the selected input from 0.05000052 to 0.05750116 HBAR. The simulated return at block 43,981,541 was 0.140705 test USDC, above the 0.139298 minimum. The account, invoice and test amounts are used for demonstration. The chain recorded no transaction from this rehearsal.

```sh
pnpm replay evidence/testnet-agent-rehearsal.json 1787d90d1a5c2873b094368c17f7db22f362d0b70e539768ab066fbfb3295ca8
```

## Review an agent-selected swap

In **Testnet rehearsal → Run with agents**, **Swap approval review** shows the fee ceiling, router deadline and a SHA-256 digest for the exact review terms. The downloaded replay supplies the quoted block, sender, recipient, router, swap path, input amount, minimum output, calldata and spending policy. Expired quotes, public example accounts and unsuccessful simulations each get a reason in the workspace. The web route reads public settings only.

On the operator host, set `RUNWAY_HEDERA_ACCOUNT_ID` in the process environment to the dedicated testnet account you control. Use the same public pin in the web process to preview local review eligibility. Set `RUNWAY_HEDERA_REVIEW_PAUSED=true` to suspend reviews. The review CLI needs no private key. Run these commands against the downloaded replay:

```sh
pnpm review prepare <replay.json>
pnpm review acknowledge <replay.json> <review-digest> <nonce>
```

The first command verifies the replay and returns the exact terms and a nonce for an eligible request. Inspect those terms before explicitly acknowledging them. The second rechecks the account, replay, policy and expiry before recording one local acknowledgment. The review store lives under `RUNWAY_HEDERA_STATE_DIR` or the operator’s local RUNWAY state directory. Preparing a newer decision there can supersede an older request. To reproduce a blocked review, run `pnpm review prepare evidence/testnet-agent-rehearsal.json`. That historical replay uses a public example account.

The current invoice is illustrative. Before authorizing a real trade, provide the treasury's public testnet ID, dated obligation and applicable reservations and limits. The account needs its test USDC association, the selected HBAR input, a 2 HBAR fee allowance and a 1 HBAR reserve. A future execution path must use a fresh treasury-bound decision, confirm its HCS commitment, recheck the exact terms and consume explicit operator authorization once. The manual spike below generates its own terms and cannot consume a rehearsal acknowledgment. The dedicated signing key belongs only in the isolated operator environment.

## Operator-only manual execution

Use this path for a separately authorized live spike. It has no browser or API entry point. It requires a dedicated funded testnet account with the settlement token already associated. The wallet must have the input, a 2 HBAR fee allowance and a 1 HBAR reserve. Keep the root `.env` operator-only (`chmod 600 .env`). Set `RUNWAY_HEDERA_ACCOUNT_ID` to the numeric ID, `RUNWAY_HEDERA_PRIVATE_KEY` to its private key and `RUNWAY_HEDERA_KEY_TYPE` to `ed25519` or `ecdsa`. Node takes values from the existing shell in preference to the file. The read-only command requires none of these settings. [Hedera testnet account setup](https://docs.hedera.com/learn/getting-started/create-portal-account)

From the repository root, run a fresh quote. Set `MIN_OUT` to the minimum settlement-token amount in atomic units the operator accepts and choose a unique request ID for this economic action.

```sh
node packages/hedera/src/cli.ts quote 10000000
node --env-file=.env packages/hedera/src/cli.ts execute runway-spike-001 10000000 "${MIN_OUT:?supply the accepted floor in atomic units}"
node --env-file=.env packages/hedera/src/cli.ts reconcile runway-spike-001
```

The executor reloads the quote, checks the account key, association, gas reserve, fee estimate and balance, then simulates the exact payable router call. It encodes the higher of the operator's floor and the refreshed 1%-slippage floor, keeps the output in the same account, and signs an expiring `swapExactETHForTokens` call. It caps principal at 0.1 HBAR per call and 1 HBAR per account per rolling 24 hours. No token spending approval is needed for this native HBAR input. [SaucerSwap HBAR-to-token reference](https://docs.saucerswap.finance/developers/v1/swap/swap-hbar-for-tokens)

A local SQLite journal holds the original request, SDK transaction ID, input, signing limits and state before broadcast. Keep a single persistent journal and worker for that account. Its default path is `~/.local/state/runway/hedera-testnet.sqlite`. To use a persistent mounted directory, set `RUNWAY_HEDERA_STATE_DIR` before the first operation and retain that same directory for recovery.

If submission or receipt lookup times out, use `reconcile` with the original request ID. `SUBMITTING` means settlement is unknown. `SDK_CONFIRMED` means an SDK receipt arrived while the independent mirror checks are pending. Either state holds the treasury lock. A crash in `PREPARED` can release its reservation after the quote expires because the journal records a separate transition before network submission. Reconciliation checks the exact calldata, input, destination, sender, transfer event, output amount and post-block settlement balance. Balance changes across the full block can include other activity. The transaction-scoped transfer amount is reported separately. Exit code 2 means an existing attempt requires inspection, and exit code 1 indicates a command or preflight error.

The manual path has no decision certificate or HCS publisher. A qualifying automated run also needs a fresh, policy-bound planner decision using the observed treasury and a confirmed decision commitment before signing. Tests cover an offline SDK signature and receipt decoding, bounds, a journal reopened across connections and indexed/missing mock receipts. Live signing and reconciliation still require the authorized end-to-end run.
