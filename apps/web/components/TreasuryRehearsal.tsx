import { useEffect, useRef, useState, type FormEvent } from "react";
import { displayUnits } from "@/lib/treasury";
import { AgentRehearsal } from "./AgentRehearsal";
import { PageHeader } from "./PageHeader";
import { Card, Chip, OrvButton } from "./orv";
import type {
  ReadyRehearsal,
  RehearsalComparison,
} from "../../../packages/hedera/src/rehearsal.ts";

const exampleAccount = "0.0.3923";
const accountPattern = /^0\.0\.[1-9][0-9]{0,17}$/;
const hbar = (value: string) => displayUnits(value, 8, 8) + " HBAR";
const usdc = (value: string) => displayUnits(value, 6, 6) + " test USDC";
const utc = (value: string) =>
  new Date(value).toISOString().replace("T", " ").slice(0, 19) + " UTC";
const actionLabel = {
  NOOP: "Hold reserves",
  SWAP: "Propose a swap",
  ESCALATE: "Escalate for review",
};
const plainCode = (code: string) => code.toLowerCase().replaceAll("_", " ");

function DeadlineCard({
  title,
  plan,
}: {
  title: string;
  plan: RehearsalComparison;
}) {
  return (
    <Card radius={12} className="flex min-w-0 flex-col gap-3 p-5">
      <h3 className="t-title-m">{title}</h3>
      <p className="tnum text-xs dim">{utc(plan.dueAt)}</p>
      <strong className="text-xl">{actionLabel[plan.decision]}</strong>
      <p className="text-sm">{plan.reason}</p>
      <dl className="text-sm">
        <div className="log-row">
          <dt>Gap if holding</dt>
          <dd>{usdc(plan.baselineShortfallUnits)}</dd>
        </div>
        {plan.decision === "SWAP" &&
          plan.inputTinybars !== null &&
          plan.minOutputUnits !== null && (
            <>
              <div className="log-row">
                <dt>Proposed input</dt>
                <dd>{hbar(plan.inputTinybars)}</dd>
              </div>
              {plan.routerExpectedOutputUnits !== null && (
                <div className="log-row">
                  <dt>Router quote for this size</dt>
                  <dd>{usdc(plan.routerExpectedOutputUnits)}</dd>
                </div>
              )}
              <div className="log-row">
                <dt>Minimum output</dt>
                <dd>{usdc(plan.minOutputUnits)}</dd>
              </div>
            </>
          )}
      </dl>
      {plan.decision === "SWAP" &&
        plan.modeledMinOutputUnits !== null &&
        plan.modeledMinOutputUnits !== plan.minOutputUnits && (
          <p className="dim text-xs">
            The planner rounded proceeds down to{" "}
            {usdc(plan.modeledMinOutputUnits)} when checking invoice coverage.
          </p>
        )}
      {plan.decision === "ESCALATE" && plan.reasonCodes.length > 0 && (
        <p className="dim text-xs">
          Planner checks · {plan.reasonCodes.map(plainCode).join(", ")}
        </p>
      )}
    </Card>
  );
}

function RehearsalResult({ report }: { report: ReadyRehearsal }) {
  const { snapshot, quote } = report;
  const [expired, setExpired] = useState(
    () => Date.now() >= Date.parse(quote.expiresAt),
  );
  useEffect(() => {
    const remaining = Date.parse(quote.expiresAt) - Date.now();
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, remaining),
    );
    return () => window.clearTimeout(timer);
  }, [quote.expiresAt]);

  return (
    <>
      <Card radius={12} className="editor p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="t-title-m">Observed balances and quote</h2>
          <Chip tone={expired ? "neutral" : "success"} dot>
            {expired ? "Historical quote" : "Fresh quote"}
          </Chip>
        </div>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs dim">Native balance</dt>
            <dd className="tnum font-medium">
              {hbar(snapshot.native.balanceTinybar!)}
            </dd>
          </div>
          <div>
            <dt className="text-xs dim">Settlement balance</dt>
            <dd className="tnum font-medium">
              {usdc(snapshot.settlement.balanceUnits!)}
            </dd>
          </div>
          <div>
            <dt className="text-xs dim">
              SaucerSwap V1 quote for {hbar(quote.inputTinybar)}
            </dt>
            <dd className="tnum font-medium">
              {usdc(quote.expectedOutputUnits)}
            </dd>
          </div>
        </dl>
        <div className="border-t border-border pt-3 text-xs dim">
          <a
            href={
              "https://testnet.mirrornode.hedera.com/api/v1/blocks/" +
              quote.blockNumber
            }
            className="text-action"
            rel="noreferrer"
            target="_blank"
          >
            Testnet block {quote.blockNumber}
          </a>
          <span>
            {" "}
            · Observed {utc(quote.observedAt)} · Expires {utc(quote.expiresAt)}
          </span>
        </div>
      </Card>
      <section
        aria-label="Invoice deadline comparison"
        className="flex flex-col gap-3"
      >
        <h2 className="t-title-m">One invoice, two deadlines</h2>
        <p className="text-sm dim">
          Illustrative invoice of <b>{usdc(report.invoice.amountUnits)}</b>.{" "}
          {report.invoice.sizing} Both deadlines use the same{" "}
          {report.assumptions.horizonHours}-hour planning window.
        </p>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <DeadlineCard title="Due next week" plan={report.nextWeek} />
          <DeadlineCard title="Due tomorrow" plan={report.tomorrow} />
        </div>
        <details className="detail">
          <summary>Inspect rehearsal assumptions</summary>
          <p className="my-3">{report.assumptions.description}</p>
          <dl>
            <div className="log-row">
              <dt>Per-swap cap</dt>
              <dd>{hbar(report.assumptions.policy.maxTradeTinybars)}</dd>
            </div>
            <div className="log-row">
              <dt>Minimum native reserve</dt>
              <dd>{hbar(report.assumptions.policy.minGasTinybars)}</dd>
            </div>
            <div className="log-row">
              <dt>Modeled gas</dt>
              <dd>{hbar(report.assumptions.gasTinybars)}</dd>
            </div>
            <div className="log-row">
              <dt>Planner version</dt>
              <dd>{report.engineVersion}</dd>
            </div>
          </dl>
        </details>
      </section>
    </>
  );
}

export function TreasuryRehearsal() {
  const [accountId, setAccountId] = useState(exampleAccount);
  const [report, setReport] = useState<ReadyRehearsal | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  function clearRun() {
    request.current?.abort();
    setBusy(false);
    setReport(null);
    setError("");
  }

  async function run(event: FormEvent) {
    event.preventDefault();
    clearRun();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const query = new URLSearchParams({ accountId: accountId.trim() });
      const response = await fetch("/api/testnet/rehearsal?" + query, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (
        !response.ok ||
        data.status !== "READY" ||
        data.accountId !== accountId.trim()
      ) {
        const detail = Array.isArray(data.reasons)
          ? data.reasons
              .map((reason: string) =>
                /^[A-Z_0-9]+$/.test(reason) ? plainCode(reason) : reason,
              )
              .join(" · ")
          : data.error;
        setError(
          detail
            ? "Rehearsal unavailable. " + detail
            : "Rehearsal unavailable. Try another fresh read.",
        );
        return;
      }
      setReport(data);
    } catch {
      if (!controller.signal.aborted)
        setError("The testnet read failed. Try again.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Testnet rehearsal"
        description="Read a public Hedera account and see how the treasury planner responds when a payment moves into the next 72 hours."
        actions={
          <Chip tone="info" dot>
            Read-only
          </Chip>
        }
      />
      <Card radius={12} className="editor p-5">
        <form
          onSubmit={run}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <label className="field min-w-0 flex-1">
            Public testnet account
            <input
              className="control tnum"
              type="text"
              required
              maxLength={22}
              value={accountId}
              pattern={accountPattern.source}
              title="Use a numeric account ID such as 0.0.3923."
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                clearRun();
                setAccountId(event.target.value);
              }}
            />
          </label>
          <OrvButton type="submit" pending={busy}>
            {busy ? "Reading testnet…" : "Run rehearsal"}
          </OrvButton>
        </form>
        <p className="text-xs dim">
          {accountId === exampleAccount
            ? "The example uses the public treasury account of the test USDC token."
            : "Use a numeric Hedera testnet account associated with test USDC (0.0.5449)."}
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </Card>
      <span role="status" className="sr-only">
        {busy
          ? "Reading testnet balances and quote."
          : report
            ? "Both deadline decisions are ready."
            : ""}
      </span>
      {report && <RehearsalResult report={report} />}
      {accountPattern.test(accountId) && (
        <AgentRehearsal key={accountId} accountId={accountId} />
      )}
    </>
  );
}
