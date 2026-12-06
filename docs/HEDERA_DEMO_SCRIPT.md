# RUNWAY · Smartest DeFi Agent demo

Aim for about three minutes in your own voice. Record the workspace, terminal and HashScan at 720p or higher. Keep the signer file closed. Bracketed phrases are cues to read from your own run.

### 0:00–0:25 · The bill

**Show** the treasury’s public testnet account, the test USDC invoice and its due date.

> Our treasury holds HBAR, but this bill is due in USDC. We owe [invoice amount] test USDC by [deadline]. The question is how much HBAR, if any, we need to sell today to cover it. I’m going to give RUNWAY the bill and a spending limit. It will choose the action.

### 0:25–0:55 · What changes the decision

**Show** the two deadlines in the read-only workspace rehearsal. The saved example for public account `0.0.3923` uses the same balances and invoice in both columns.

> Here’s a rehearsal where I can change one thing. On the left, the payment is a week away. The treasury can hold its reserves through the next 72 hours. On the right, exactly the same bill is due tomorrow. Now holding leaves a shortfall, and RUNWAY proposes a swap. The account balance didn’t change. The deadline did.

### 0:55–1:30 · The agents choose

**Show** the role summaries and selection from `pnpm treasury check .runway/treasury.json` for your own account. Read the actual contribution from each role.

> Back on my testnet account, RUNWAY reads the balances and the SaucerSwap pool at the same block. The Strategist [read its proposal]. The Adversary [read its challenge]. The planner tests those choices against the invoice, the trading limit and the HBAR we need to leave for fees. Its choice here is [decision and reason]. For a swap, RUNWAY also simulates the exact router call.

### 1:30–2:05 · Approve the fresh terms

**Show** `pnpm treasury run .runway/treasury.json`. When the approval prompt appears, read the fresh amounts and approve promptly if you accept them. The quote window is at most 30 seconds. Explain the rest while the network processes the transaction. A hold or escalation is a valid decision. Record the execution segment only when the agent selects a feasible swap.

> The fresh decision is to spend [input] test HBAR for at least [minimum] test USDC. The recipient is my treasury. I’ve checked the fees, and I’m approving this exact decision now.
>
> That approval also covers two messages on Hedera Consensus Service. RUNWAY records the decision first, then checks the balances and the same swap call again before signing. If the terms change or expire, it stops.

### 2:05–2:50 · Show what settled

**Show** the transaction link printed by the CLI. Use the following lines after the run reports `RECONCILED_AND_RECORDED`. Read actual output from the verified transfer and fee from the receipt. Open the two HCS message links so the audience can see their sequence numbers.

> Here’s the contract call on HashScan. The receipt shows success. Our treasury received [actual output] test USDC against a minimum of [approved minimum], and the swap fee was [actual fee] test HBAR. Here are the two consensus messages. This earlier one identifies the decision I approved. This later one points to the transaction that settled. A reviewer can follow the same trail from the invoice to the funds received.

For field names and recovery commands, see the [operator guide](HEDERA_SPIKE.md#approve-the-exact-treasury-swap). The [saved deadline comparison](../evidence/testnet-rehearsal.json) is available for the rehearsal segment. The live execution segment needs your own confirmed transaction.
