"use client";

import { useState } from "react";
import { planObservedRehearsal } from "../../../packages/optimizer/index.ts";
import type { PlannerInput } from "../../../packages/domain/index.ts";
import { decisionText, displayUnits } from "@/lib/treasury";
import { Card } from "./orv";

export function InvoiceExperiment({ input }: { input: PlannerInput }) {
  const [amount, setAmount] = useState("0.20");
  const match = /^(\d{1,9})(?:\.(\d{0,6}))?$/.exec(amount);
  const units = match ? BigInt(match[1]) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0")) : 0n;
  const plan = units > 0n ? planObservedRehearsal({
    ...input, obligations: [{ ...input.obligations[0], amount: units.toString() }],
  }) : null;
  const bestPermitted = plan?.alternatives.find(a => a.policyReasons.length === 0);

  return <Card radius={12} className="grid gap-3 p-5">
    <h3 className="t-title-m">Test your own invoice</h3>
    <p className="t-caption dim">Change the bill while the funded balance ({displayUnits(input.settlementFree, 6, 6)} test USDC), recorded quote and {displayUnits(input.policy.maxTradeTinybars, 8, 8)} HBAR trade cap stay fixed. The deterministic planner tests this single invoice in your browser.</p>
    <label className="field max-w-72">Invoice amount in test USDC
      <input className="control tnum" inputMode="decimal" value={amount} maxLength={16}
        onChange={event => setAmount(event.target.value)} aria-invalid={!plan} />
    </label>
    <output aria-live="polite" className="text-sm">
      {plan ? <><strong>{decisionText(plan)}</strong>{" · "}
        {plan.decision === "SWAP" && plan.selected ? `Sell ${displayUnits(plan.selected.inputTinybars, 8, 8)} test HBAR.`
        : plan.decision === "ESCALATE" && bestPermitted ? `Even the best permitted plan leaves ${displayUnits(bestPermitted.worstShortfall, 6, 6)} test USDC unfunded.`
        : `The available ${displayUnits(input.settlementFree, 6, 6)} test USDC covers the bill.`}</>
        : "Enter a positive amount with up to nine whole digits and six decimal places."}
    </output>
  </Card>;
}
