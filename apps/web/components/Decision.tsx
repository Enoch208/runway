import { useState } from "react";
import { OrvButton, Card, Chip } from "./orv";
import {
  dateLabel,
  decisionText,
  displayUnits,
  type CandidateResult,
  type PlannerInput,
  type PlannerResult,
} from "@/lib/treasury";
import type { DecisionCommitmentPreview } from "../../../packages/evidence/hcs.ts";
import type { LocalBundle, RoleTrace } from "../../../packages/evidence/index.ts";

export interface AgentEvaluation {
  status: "DEGRADED" | "AI_EVALUATED";
  result: PlannerResult;
  evaluatedInput: PlannerInput;
  bundle: LocalBundle;
  hcs?: DecisionCommitmentPreview;
  traces: RoleTrace[];
  contribution: { additionalCandidates: number; additionalScenarios: number };
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-orv-ink-2">{label}</dt>
      <dd className="tnum text-[15px] font-medium">{value}</dd>
    </div>
  );
}

export function Decisions({
  input,
  result,
  agents,
  busy,
  evaluate,
  full,
}: {
  input: PlannerInput;
  result: PlannerResult;
  agents: AgentEvaluation | null;
  busy: boolean;
  evaluate: () => void;
  full?: boolean;
}) {
  const [viewId, setViewId] = useState("");
  const source = agents?.bundle.riskSource;
  const payment = agents?.bundle.riskPayment;
  const selected =
    result.alternatives.find((c) => c.id === viewId) ??
    result.selected ??
    result.baseline;
  const top = result.alternatives[0];
  const third =
    result.alternatives.find(
      (c) => c.id !== top.id && c.kind !== "NOOP" && !c.feasible,
    ) ?? result.alternatives.find((c) => c.id !== top.id && c.kind !== "NOOP");
  const cards = [top, result.baseline, ...(third ? [third] : [])].filter(
    (c, i, all) => all.findIndex((x) => x.id === c.id) === i,
  );
  const title = (c: CandidateResult) =>
    c.kind === "NOOP"
      ? "Hold reserves"
      : c.id === result.selected?.id
        ? "Selected swap"
        : "Alternative swap";
  const totalDue = selected.scenarios
    .flatMap((s) => s.deadlines)
    .filter((d) => BigInt(d.due) > 0n);
  const worst = totalDue.reduce(
    (min, d) =>
      d.coverageBps !== null && (min === null || BigInt(d.coverageBps) < min)
        ? BigInt(d.coverageBps)
        : min,
    null as bigint | null,
  );
  return (
    <Card radius={12} className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="t-title-m">Liquidity plans</h2>
        <OrvButton
          size="sm"
          variant="secondary"
          pending={busy}
          onClick={evaluate}
        >
          Compare with agents
        </OrvButton>
      </div>
      <p className="text-[13px] dim">
        <b className="text-foreground">{decisionText(result)}.</b>{" "}
        {result.reason}
      </p>
      <div
        className="grid grid-cols-3 gap-3 max-[1099.98px]:grid-cols-1"
        role="radiogroup"
        aria-label="Compare plans"
      >
        {cards.map((c) => (
          <label
            key={c.id}
            className={`relative flex flex-col gap-4 orv-sq orv-sq-12 border bg-card p-4 has-focus-visible:outline-2 ${selected.id === c.id ? "border-primary shadow-[0_0_0_1px_hsl(var(--primary))]" : "border-border"}`}
          >
            <div className="flex items-center gap-2">
              <input
                type="radio"
                name="plan"
                checked={selected.id === c.id}
                onChange={() => setViewId(c.id)}
              />
              <span className="t-label">{title(c)}</span>
              <Chip
                tone={c.feasible ? "success" : "warning"}
                className="ml-auto"
              >
                {c.feasible ? "Feasible" : "Rejected"}
              </Chip>
            </div>
            <p className="text-[12px] dim -mt-2">
              {c.kind === "NOOP"
                ? "Keep cash and HBAR balances"
                : "Convert HBAR at the modeled quote"}
            </p>
            <div>
              <span className="text-[28px] leading-none font-medium tracking-[-.04em]">
                {displayUnits(c.inputTinybars, 8)}
              </span>
              <span className="ml-2 text-xs dim">HBAR input</span>
              <div className="h-1 rounded-full bg-orv-ink-4 my-2">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width:
                      Math.min(
                        100,
                        Number(
                          (BigInt(c.inputTinybars) * 100n) /
                            (BigInt(input.policy.maxTradeTinybars) || 1n),
                        ),
                      ) + "%",
                  }}
                />
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-3 border-t border-border pt-4">
              <Stat label="Minimum output" value={displayUnits(c.minOutput)} />
              <Stat
                label="Worst shortfall"
                value={displayUnits(c.worstShortfall)}
              />
              <Stat label="Modeled cost" value={displayUnits(c.cost)} />
              <Stat label="Scenarios" value={String(c.scenarios.length)} />
            </dl>
          </label>
        ))}
      </div>
      <details className="detail" open={full || undefined}>
        <summary>Inspect all {result.candidateCount} candidates</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Plan</th>
                <th>HBAR input</th>
                <th>Min. output</th>
                <th>Cost</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {result.alternatives.map((c) => (
                <tr key={c.id}>
                  <td>
                    <button
                      className="text-action"
                      onClick={() => setViewId(c.id)}
                    >
                      {title(c)}
                    </button>
                  </td>
                  <td>{displayUnits(c.inputTinybars, 8, 8)}</td>
                  <td>{displayUnits(c.minOutput, 6, 6)}</td>
                  <td>{displayUnits(c.cost, 6, 6)}</td>
                  <td>{c.feasible ? "Feasible" : c.reasons.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details className="detail" open={full || undefined}>
        <summary>
          Deadline coverage · {title(selected)} ·{" "}
          {displayUnits(selected.inputTinybars, 8)} HBAR
        </summary>
        <p className="text-xs dim mt-2">
          Worst scenario coverage{" "}
          {worst === null ? "n/a" : displayUnits(worst, 2) + "%"}. All amounts
          below are test settlement units.
        </p>
        <dl className="my-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat
            label="Execution loss"
            value={displayUnits(selected.costs.executionLoss)}
          />
          <Stat label="Gas" value={displayUnits(selected.costs.gas)} />
          <Stat
            label="Foregone yield"
            value={displayUnits(selected.costs.foregoneYield)}
          />
          <Stat
            label="Optional penalty"
            value={displayUnits(selected.costs.optionalPenalty)}
          />
        </dl>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Deadline (UTC)</th>
                <th>Due</th>
                <th>Available</th>
                <th>Shortfall</th>
              </tr>
            </thead>
            <tbody>
              {selected.scenarios.flatMap((s) =>
                s.deadlines.map((d) => (
                  <tr key={s.id + d.dueAt}>
                    <td>
                      {input.scenarios.find((x) => x.id === s.id)?.label ??
                        s.id}
                    </td>
                    <td>{dateLabel(d.dueAt, true)}</td>
                    <td>{displayUnits(d.due)}</td>
                    <td>{displayUnits(d.available)}</td>
                    <td>{displayUnits(d.shortfall)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </details>
      {agents && (
        <section aria-live="polite">
          <h3 className="t-label">
            Specialist evaluation ·{" "}
            {agents.status === "DEGRADED" ? "Degraded" : "Complete"}
          </h3>
          <p className="text-xs dim my-2">
            From specialist roles · {agents.contribution.additionalCandidates} additional candidates ·{" "}
            {agents.contribution.additionalScenarios} additional scenarios
          </p>
          <div className="text-sm my-2">
            <b>Supplemental risk source</b> · {source?.status ?? "Not configured"}
            {source?.status === "APPLIED" && <p className="dim">Tested an extra invoice of {source.pack.invoiceStressBps / 100}% against every candidate.</p>}
            {source?.status === "DENIED" && <p className="dim">The governed registry denied this source.</p>}
            {(source?.status === "UNAVAILABLE" || source?.status === "SKIPPED") && <p className="dim">{source.reason}</p>}
            {(source?.status === "APPLIED" || source?.status === "DENIED") &&
              <a className="text-action" target="_blank" rel="noreferrer" href={`https://sepolia.etherscan.io/block/${source.approval.blockHash}`}>
                Finalized Sepolia block {source.approval.blockNumber}
              </a>}
          </div>
          {payment && <div className="text-sm my-2">
            <b>x402 risk data</b> · {payment.status === "QUOTED"
              ? payment.assessment.decision === "WITHIN_CAP" ? "Within cap · read-only" : "Offer declined"
              : payment.status}
            {payment.status === "QUOTED" ? <>
              <p>{payment.assessment.network === "hedera:testnet" && payment.assessment.asset === "0.0.0"
                ? `${payment.assessment.amount} tinybars` : `${payment.assessment.amount} atomic units · ${payment.assessment.asset}`}
                {" · "}{payment.assessment.network} · payee {payment.assessment.payTo}</p>
              <p className="dim">{payment.assessment.reason} Spent 0. The planner used its existing scenarios.</p>
            </> : <p className="dim">{payment.reason}</p>}
          </div>}
          {agents.traces.map((t) => (
            <p className="text-sm my-1" key={t.role}>
              <b>{t.role}</b> · {t.status} · {t.summary}
              {t.ensProof && <span className="block dim">Signed by {t.ensProof.challenge.name} · Sepolia block {t.ensProof.challenge.blockNumber}</span>}
            </p>
          ))}
        </section>
      )}
    </Card>
  );
}
