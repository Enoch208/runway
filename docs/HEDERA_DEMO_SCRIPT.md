# RUNWAY · Smartest DeFi Agent

**Recording target: 2½–3 minutes.** Use your own voice, normal playback speed and at least 720p. The five Chrome tabs open in filming order. Start on the RUNWAY homepage, then advance to the decision and approval inside the workspace. Finish on the public swap receipt and HCS messages. All amounts below are test assets. [Event video instructions](https://ethglobal.com/events/agenticmarkets/info/details) · [Hedera judging criteria](https://ethglobal.com/events/agenticmarkets/prizes)

### 0:00–0:25 · Start with the bill

**Show** tab 1, the RUNWAY homepage, for the first sentence. Switch to tab 2, **The treasury decision**. Point to the three treasury tiles. [Homepage](https://runway-treasury.vercel.app/) · [Decision replay](https://runway-treasury.vercel.app/workspace#settled)

**Say**

> This is RUNWAY, a treasury agent on Hedera. Here’s the problem I gave it. My test treasury held HBAR and zero USDC. A demo invoice for 0.12 USDC was due on December 7, and I gave the agent a limit of 0.1 HBAR per trade. My question was simple. How much HBAR should the treasury actually sell to cover the bill?

### 0:25–1:05 · Show why the agents changed the amount

**Click** **Inspect the agent evidence**. Point to **Baseline plan**, **Adversary** and **After stress test**. Then click **Verify saved replay** to reproduce the decision from its saved inputs.

**Say**

> The baseline planner would spend about 0.05117 HBAR. The Strategist proposed six more trade sizes. The Adversary asked what would happen if another bill arrived worth two and a half percent of the first one. Now the treasury needs 0.123 USDC. With that extra bill, the baseline comes up short.
>
> RUNWAY compared the choices and picked the lowest modeled cost that covered both cases. That raised the trade to 0.05244558 HBAR. It simulated the exact SaucerSwap call and got 0.124243 USDC. Clicking Verify replays the decision using the inputs from that testnet block.

### 1:05–1:35 · Show your recorded approval

**Switch** to tab 3, **Recorded approval**. Point to **Approved spend** and **Minimum receive**. Click **Show fee caps and decision ID**. Let viewers see the decision ID beginning with `7c491877`. [Open recorded approval](https://runway-treasury.vercel.app/workspace#settled/approval)

**Say**

> This is the approval I gave. I authorized one fresh quote with those exact amounts, back to my own treasury. Spend 0.05244558 HBAR and receive at least 0.123001 USDC. The swap fee was capped at two HBAR, and the two audit messages were capped at 0.1 HBAR each. RUNWAY checked the fresh quote against those terms, then used my testnet account in the Hedera Portal to sign. This is the decision ID we’ll see again on-chain.

### 1:35–2:05 · Prove the transfer

**Switch** to tab 4, the **HashScan transaction**. Point to **SUCCESS** and **CHARGED FEE**. Under **CHILD TRANSACTIONS**, click **#3 CRYPTO TRANSFER** beside **USDC**. Scroll to **Token Transfers** and point to the positive `0.124243` on the row for `0.0.11758747`. [Swap receipt](https://hashscan.io/testnet/transaction/0.0.11758747-1796565267-672140911) · [USDC transfer](https://hashscan.io/testnet/transaction/1796565281.759587107)

**Say**

> Here’s the settled contract call on HashScan. It succeeded, and the actual swap fee was about 0.248 HBAR. If I open the USDC transfer, this row shows my treasury received 0.124243 USDC. That matches the simulation and clears the minimum I approved. The treasury now holds enough USDC to cover the demo bill.

### 2:05–2:40 · Close with the HCS proof

**Switch** to tab 5, **Hedera Topic 0.0.11763100**. The **Messages** view is already open. Point first to the lower row, sequence **1**, then the upper row, sequence **2**. Pause on the matching decision ID and the transaction ID. [Topic messages on HashScan](https://hashscan.io/testnet/topic/0.0.11763100/messages)

**Say**

> Here’s how a judge can check the order independently. Read these two messages from the bottom up. Message one committed the decision and its replay hash at 2:54:37 Lagos time. The swap settled four seconds later. Message two points back to sequence one and records the swap transaction ID, the output and a hash of the verified receipt.
>
> That’s the full run. You can see why the agents changed the trade size, what I authorized, and exactly what arrived in the treasury.

The workspace reads the archived run from the project’s evidence directory. **Verify saved replay** reruns the planner against the saved observations. Both recording views are read-only.
