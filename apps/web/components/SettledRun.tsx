"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { SettledSwap } from "@/lib/settled-swap";
import { displayUnits } from "@/lib/treasury";
import { Atmosphere, Card, Chip, OrvButton } from "./orv";
import { PageHeader } from "./PageHeader";
import { Metric } from "./Metric";
import { InvoiceExperiment } from "./InvoiceExperiment";

const hbar = (raw: string | bigint) => displayUnits(raw, 8, 8);
const usdc = (raw: string) => displayUnits(raw, 6, 6);
const decisionLabels: Record<string, string> = { NOOP: "Hold", ESCALATE: "Escalate", SWAP: "Swap" };

async function loadRun(signal?: AbortSignal): Promise<SettledSwap> {
  const response = await fetch("/api/testnet/settled-swap", { cache: "no-store", signal });
  if (!response.ok) throw new Error("The saved decision could not be verified.");
  return response.json();
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="log-row"><dt>{label}</dt><dd className="tnum text-right font-medium">{value}</dd></div>;
}

export function SettledRun({ approval, experiment }: { approval: boolean; experiment: boolean }) {
  const [run, setRun] = useState<SettledSwap | null>(null);
  const [error, setError] = useState("");
  const [comparisonInput, setComparisonInput] = useState<string | null>(null);
  const [verification, setVerification] = useState<"idle" | "checking" | "verified">("idle");

  useEffect(() => {
    const controller = new AbortController();
    loadRun(controller.signal).then(setRun).catch((e: Error) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, []);

  async function verify() {
    setVerification("checking");
    setError("");
    try {
      const checked = await loadRun();
      if (checked.digest !== run?.digest || checked.decisionId !== run.decisionId) {
        throw new Error("The saved decision changed. Reload the replay.");
      }
      setVerification("verified");
    } catch (e) {
      setVerification("idle");
      setError(e instanceof Error ? e.message : "Replay verification failed.");
    }
  }

  if (!run) return <p role="status" className="t-caption dim">{error || "Reading the settled swap…"}</p>;

  const due = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  }).format(new Date(run.dueAt)) + " Lagos";
  const maxDebit = BigInt(run.selected) + BigInt(run.feeCap) + BigInt(run.messageCap) * BigInt(run.messageCount);
  const comparison = run.alternatives.find(plan => plan.inputTinybars === (comparisonInput ?? run.selected));
  const planNames: Record<string, string> = { "0": "Hold", [run.baseline]: "Original plan", [run.selected]: "Selected plan", [run.cap]: "Trade cap" };
  return <>
    <PageHeader title={experiment ? "Invoice experiment" : approval ? "Recorded approval" : "The treasury decision"}
      description={<>Hedera testnet · Treasury <span className="tnum">{run.account}</span> · {run.invoice}</>}
      actions={<Chip tone="info" dot>Recorded run</Chip>} />

    <div className="flex flex-wrap gap-2" aria-label="Settled swap views">
      <OrvButton asChild size="sm" variant={!approval && !experiment ? "primary" : "secondary"}>
        <a href="#settled" aria-current={!approval && !experiment ? "page" : undefined}>Agent decision</a>
      </OrvButton>
      <OrvButton asChild size="sm" variant={approval ? "primary" : "secondary"}>
        <a href="#settled/approval" aria-current={approval ? "page" : undefined}>Recorded approval</a>
      </OrvButton>
      <OrvButton asChild size="sm" variant={experiment ? "primary" : "secondary"}>
        <a href="#settled/experiment" aria-current={experiment ? "page" : undefined}>Invoice experiment</a>
      </OrvButton>
    </div>

    {!experiment && <><section aria-label={approval ? "Approved trade" : "Treasury before the swap"}
      className="grid grid-cols-3 gap-3 max-[809.98px]:grid-cols-1">
      {approval ? <>
        <Metric accent label="Approved spend" value={hbar(run.selected)} sub="Test HBAR" />
        <Metric label="Minimum receive" value={usdc(run.minimum)} sub="Test USDC" />
        <Metric label="Maximum total debit" value={hbar(maxDebit)} sub="Test HBAR including all fee caps" />
      </> : <>
        <Metric accent label="Demo invoice" value={usdc(run.due)} sub={`Test USDC due ${due}`} />
        <Metric label="USDC before the swap" value={usdc(run.tokenBalance)} sub={`Treasury held ${hbar(run.nativeBalance)} test HBAR`} />
        <Metric label="Trade cap" value={hbar(run.cap)} sub="Test HBAR per swap" />
      </>}
    </section>

    <Card className="grid grid-cols-[1.15fr_1fr] max-[809.98px]:grid-cols-1">
      <section className="flex min-w-0 flex-col gap-3 p-6">
        <h2 className="t-title-m">{approval ? "Approved route" : "How the plan changed"}</h2>
        {approval ? <dl>
          <Fact label="Protocol" value="SaucerSwap V1" />
          <Fact label="Router" value={run.router} />
          <Fact label="Recipient" value={run.account} />
          <Fact label="Settlement asset" value={`USDC · ${run.token}`} />
        </dl> : <>
          <p className="text-[13px] dim">{run.rationale}</p>
          <dl>{run.roles.map(trace => <div className="log-row flex-col gap-1" key={trace.role}>
            <dt className="font-medium">{trace.role}</dt><dd className="dim">{trace.summary}</dd>
          </div>)}</dl>
        </>}
      </section>
      <div className="relative isolate flex min-h-52 items-center justify-center overflow-hidden p-6">
        <div className="absolute inset-0 -z-10">
          <Atmosphere id={approval ? "panel-approval" : "panel-agent"} priority />
        </div>
        <Card radius={12} className="w-full max-w-88 p-5">
          <h3 className="t-label">{approval ? "Settlement" : "Swap size comparison"}</h3>
          <dl>{approval ? <>
            <Fact label="Minimum approved" value={usdc(run.minimum) + " USDC"} />
            <Fact label="Received" value={usdc(run.outcome) + " USDC"} />
          </> : <>
            <Fact label="Baseline plan" value={hbar(run.baseline) + " HBAR"} />
            <Fact label="After stress test" value={hbar(run.selected) + " HBAR"} />
          </>}</dl>
          {!approval && comparison && <div className="mt-4 border-t border-current/15 pt-3">
            <label htmlFor="recorded-alternative" className="t-label">Compare a plan under the same stress</label>
            <select id="recorded-alternative" className="mt-2 block w-full rounded-md border border-current/25 bg-card p-2 text-sm"
              value={comparison.inputTinybars} onChange={event => setComparisonInput(event.target.value)}>
              {run.alternatives.map(plan => {
                const amount = plan.inputTinybars;
                return <option key={amount} value={amount}>{hbar(amount)} HBAR{planNames[amount] ? " · " + planNames[amount] : ""}</option>;
              })}
            </select>
            <p className="t-caption mt-2" role="status">Worst modeled shortfall <strong className="tnum">{usdc(comparison.worstShortfall)} test USDC</strong></p>
          </div>}
        </Card>
      </div>
    </Card>

    <Card radius={12} className="flex min-w-0 flex-col gap-3 p-5">
      {approval ? <>
        <details className="detail"><summary>Show fee caps and decision ID</summary>
          <dl><Fact label="Swap fee cap" value={hbar(run.feeCap) + " test HBAR"} />
            <Fact label="HCS fee cap per message" value={`${hbar(run.messageCap)} test HBAR × ${run.messageCount} messages`} />
            <Fact label="HCS topic" value={run.topic} /></dl>
          <p className="t-label mt-3">Approved decision SHA-256</p><p className="hash">{run.decisionId}</p>
        </details>
        <div className="flex flex-wrap gap-2">
          <OrvButton asChild variant="secondary" size="sm"><a href={run.decisionMessageUrl}>HCS decision <ArrowUpRight size={14} /></a></OrvButton>
          <OrvButton asChild variant="secondary" size="sm"><a href={run.explorer}>View swap on HashScan <ArrowUpRight size={14} /></a></OrvButton>
          <OrvButton asChild variant="secondary" size="sm"><a href={run.executionMessageUrl}>HCS execution <ArrowUpRight size={14} /></a></OrvButton>
        </div>
      </> : <>
        <details className="detail"><summary>Inspect the agent evidence</summary>
          <dl><Fact label="Quote block" value={run.block.toLocaleString("en-US")} />
            <Fact label="Exact router simulation" value={run.simulationStatus} />
            <Fact label="Simulated output" value={usdc(run.simulation) + " test USDC"} />
            <Fact label="Worst shortfall after the trade" value={usdc(run.shortfall) + " test USDC"} /></dl>
          <p className="t-label mt-3">Replay SHA-256</p><p className="hash">{run.digest}</p>
        </details>
        <div className="flex flex-wrap items-center gap-3">
          <OrvButton variant="secondary" size="sm" pending={verification === "checking"} onClick={verify}>Verify saved replay</OrvButton>
          <span role="status" className="t-caption">{verification === "verified" ? "Replay verified" : error}</span>
        </div>
      </>}
    </Card>

    </>}
    {experiment && <section aria-labelledby="post-trade-title" className="grid gap-3">
      <InvoiceExperiment input={run.experiment} />
      <h2 id="post-trade-title" className="t-title-m">What happened after the swap?</h2>
      <p className="t-caption dim">Two read-only runs on the same treasury, each with a fresh testnet quote and the original {hbar(run.cap)} HBAR trade cap.</p>
      <div className="grid grid-cols-2 gap-3 max-[809.98px]:grid-cols-1">
        {run.followups.map(item => <Card key={item.block} radius={12} className="grid content-start gap-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">{item.label}</h3><Chip tone="info">{decisionLabels[item.decision] ?? item.decision}</Chip>
          </div>
          <dl><Fact label="Invoice" value={usdc(item.due) + " test USDC"} />
            <Fact label="Available" value={usdc(item.cash) + " test USDC"} />
            <Fact label="Smallest modeled shortfall within cap" value={usdc(item.bestShortfall) + " test USDC"} /></dl>
          <p className="t-caption dim">{item.reason} {item.rolesApplied ? "Both role outputs passed validation." :
            `Planner fallback. ${item.traces.map(t => t.role + " " + t.status.toLowerCase()).join(", ")}.`}</p>
          <div className="flex flex-wrap items-center gap-3 text-sm underline">
            <a href={item.evidenceUrl}>Decision record</a><a href={item.blockUrl}>Block {item.block.toLocaleString("en-US")}</a>
          </div>
        </Card>)}
      </div>
      <details className="detail">
        <summary>Did the agents help across {run.benchmark.cases} synthetic treasuries?</summary>
        <p className="t-caption my-3">The roles changed {run.benchmark.changed} opening decisions. Both policies saw the same future event at the deadline.</p>
        <dl>{run.benchmark.summaries.map(row => <Fact key={row.arm} label={row.arm === "planner" ? "Planner alone" : "With both roles enabled"}
          value={`${row.missedObligations} missed · ${row.trades} trades · ${displayUnits(row.costUnits, 6, 6)} tokens in modeled costs`} />)}</dl>
        <a className="text-sm underline" href="https://github.com/Enoch208/runway/blob/main/benchmarks/agent-results.json">Inspect every paired outcome</a>
      </details>
    </section>}
  </>;
}
