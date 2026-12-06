import { useEffect, useRef, useState, type FormEvent } from "react";
import { displayUnits, parseAmount, type PlannerResult } from "@/lib/treasury";
import type { ApprovalReview, ReviewBlocker } from "../../../packages/hedera/src/approval-review.ts";
import type {
  RehearsalArtifact,
  RehearsalRequest,
} from "../../../packages/hedera/src/rehearsal-protocol.ts";
import { Card, Chip, OrvButton } from "./orv";

const hbar = (amount: string) => displayUnits(amount, 8, 8) + " HBAR";
const usdc = (amount: string) => displayUnits(amount, 6, 6) + " test USDC";
const roleReasons = {
  VALIDATED: "Validated role outputs applied",
  INPUTS_CHANGED:
    "Market or account inputs changed after the role calls. The planner used the refreshed observations.",
  MODEL_UNAVAILABLE:
    "Model unavailable. The planner used its base candidates and scenarios.",
  QUOTA_UNAVAILABLE:
    "Model quota unavailable. The planner used its base candidates and scenarios.",
  ROLE_FAILURE: "At least one role returned an unavailable or invalid reply.",
};

const preflightReasons: Record<string, string> = {
  MIRROR_SWAP_RETURNED:
    "The mirror simulated the selected swap and returned its quoted output.",
  NOOP: "Holding reserves requires no router call.",
  ESCALATE: "The planner referred this decision for review.",
  PROPOSAL_QUOTE_MISMATCH:
    "The exact-size router quote differed from the planner estimate.",
  SWAP_AMOUNTS_MISMATCH:
    "The simulated amounts failed the selected swap's bounds.",
  QUOTE_EXPIRED:
    "The quote expired during evaluation. Start a fresh rehearsal.",
  INVALID_SWAP_RETURN: "The router returned an unreadable swap result.",
  MIRROR_UNAVAILABLE: "The testnet mirror could not complete the read.",
};

function choice(plan: PlannerResult) {
  if (plan.decision === "SWAP" && plan.selected)
    return "Swap " + hbar(plan.selected.inputTinybars);
  return plan.decision === "ESCALATE" ? "Escalate for review" : "Hold reserves";
}

function download(artifact: RehearsalArtifact) {
  const file = new Blob([JSON.stringify(artifact, null, 2) + "\n"], {
    type: "application/json",
  });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "runway-rehearsal-" + artifact.digest.slice(0, 12) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const reviewReasons: Record<ReviewBlocker, string> = {
  INVALID_REPLAY: "The decision replay failed verification.",
  PUBLIC_EXAMPLE_ACCOUNT: "This account is a public demo account.",
  OPERATOR_ACCOUNT_REQUIRED: "No dedicated treasury account is configured for this review.",
  OPERATOR_ACCOUNT_MISMATCH: "The rehearsal account differs from the configured treasury.",
  NETWORK_MISMATCH: "The operator configuration must use Hedera testnet.",
  POLICY_PAUSED: "The treasury policy or operator review is paused.",
  POLICY_CHANGED: "The spending policy has changed. Rehearse again.",
  SUPERSEDED: "A newer rehearsal supersedes these terms.",
  ROLES_NOT_VALIDATED: "The planner could not apply validated agent contributions.",
  NO_SELECTED_SWAP: "The planner selected no swap for this scenario.",
  SIMULATION_NOT_PASSED: "The exact swap needs a successful simulation.",
  QUOTE_EXPIRED: "The quote has expired. Run a fresh rehearsal to review current terms.",
  OBSERVATION_IN_FUTURE: "The observations are ahead of the review clock.",
  ALREADY_ACKNOWLEDGED: "The operator has already reviewed these terms.",
  REVIEW_INVALIDATED: "This local review is no longer valid.",
  REVIEW_NOT_PREPARED: "Prepare the replay on the operator host first.",
  REVIEW_DIGEST_MISMATCH: "The supplied review digest differs from these terms.",
  REVIEW_NONCE_MISMATCH: "The local review nonce differs from the prepared request.",
};

function SwapReview({ review }: { review: ApprovalReview }) {
  const terms = review.terms;
  const expires = terms ? Date.parse(terms.expiresAt) : null;
  const [expired, setExpired] = useState(() => expires !== null && Date.now() >= expires);
  useEffect(() => {
    if (expires === null || expired) return;
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, expires - Date.now()));
    return () => window.clearTimeout(timer);
  }, [expires, expired]);
  const blockers = expired && !review.blockers.includes("QUOTE_EXPIRED")
    ? [...review.blockers, "QUOTE_EXPIRED" as const] : review.blockers;
  return (
    <section aria-label="Swap approval review" className="grid gap-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="t-title-m">Swap approval review</h4>
        <Chip tone={blockers.length ? "warning" : "neutral"}>
          {blockers.length ? "Review blocked" : "Ready for local review"}
        </Chip>
      </div>
      <p className="text-sm dim">Hedera testnet · Illustrative invoice · Signing disabled</p>
      {blockers.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {blockers.map((reason) => <li key={reason}>{reviewReasons[reason]}</li>)}
        </ul>
      )}
      {terms && (
        <dl className="grid gap-1 break-all text-sm">
          <div className="log-row"><dt>Maximum network fee</dt><dd>{hbar(terms.maxFeeTinybars)}</dd></div>
          <div className="log-row"><dt>Review expires (UTC)</dt><dd>{terms.expiresAt}</dd></div>
          <div><dt>Review SHA-256</dt><dd><code>{review.reviewDigest}</code></dd></div>
        </dl>
      )}
      {blockers.length === 0 && (
        <p className="text-sm">Download the replay and open it on the operator host to acknowledge the exact terms before expiry.</p>
      )}
    </section>
  );
}

type ReviewedRehearsal = { artifact: RehearsalArtifact; approvalReview: ApprovalReview };

function AgentResult({ artifact, approvalReview }: ReviewedRehearsal) {
  const { roles, baseline, augmented, preflight, final } = artifact;
  const call = preflight.call;
  const roleLabel = roles.applied ? "Agent-assisted" : "Planner only";
  return (
    <section
      className="grid gap-4 border-t border-border pt-4"
      aria-label="Agent rehearsal result"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="t-title-m">Decision and dry-run</h3>
        <Chip tone={roleLabel === "Agent-assisted" ? "success" : "warning"}>
          {roleLabel}
        </Chip>
      </div>
      <p className="text-sm dim">
        Invoice of {usdc(artifact.invoice.amountUnits)} due {artifact.dueAt}.
        Evaluated at testnet block {final.quote.blockNumber}.
      </p>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-3">
          <dt className="t-label">Planner baseline</dt>
          <dd>{choice(baseline)}</dd>
        </div>
        <div className="rounded-lg border border-border p-3">
          <dt className="t-label">Final selection</dt>
          <dd>{choice(augmented)}</dd>
        </div>
      </dl>
      <p className="text-sm">{augmented.reason}</p>
      <div className="grid gap-1 text-sm">
        {roles.traces.map((trace) => (
          <p key={trace.role}>
            <b>{trace.role}</b> · {trace.model ?? "No model"} · {trace.summary}
          </p>
        ))}
        <p className="dim">{roleReasons[roles.reason]}</p>
        {roles.applied && (
          <p className="dim">
            {roles.additionalCandidates} additional swap sizes ·{" "}
            {roles.additionalScenarios} additional stress cases
          </p>
        )}
      </div>
      <div>
        <h4 className="t-label">
          Contract-call simulation · {preflight.status.toLowerCase()}
        </h4>
        <p className="mt-1 text-sm">
          {preflightReasons[preflight.reason] ??
            preflight.reason.replaceAll("_", " ")}
        </p>
        {call && (
          <dl className="my-2 text-sm">
            <div className="log-row">
              <dt>Swap input</dt>
              <dd>{hbar(call.valueTinybars)}</dd>
            </div>
            <div className="log-row">
              <dt>Minimum receive</dt>
              <dd>{usdc(call.minOutputUnits)}</dd>
            </div>
            {preflight.outputUnits !== null && (
              <div className="log-row">
                <dt>Simulated output</dt>
                <dd>{usdc(preflight.outputUnits)}</dd>
              </div>
            )}
          </dl>
        )}
        {call && (
          <details className="detail">
            <summary>Inspect exact router call</summary>
            <dl className="mt-2 grid gap-1 break-all text-xs">
              <dt>Router</dt>
              <dd>{call.to}</dd>
              <dt>Sender</dt>
              <dd>{call.from}</dd>
              <dt>Recipient</dt>
              <dd>{call.recipient}</dd>
              <dt>Method</dt>
              <dd>{call.method}</dd>
              <dt>Gas limit</dt>
              <dd>{call.gas}</dd>
              <dt>Deadline (UTC)</dt>
              <dd>{new Date(call.deadlineSeconds * 1000).toISOString()}</dd>
              <dt>Calldata</dt>
              <dd>
                <code>{call.data}</code>
              </dd>
            </dl>
          </details>
        )}
      </div>
      <SwapReview review={approvalReview} key={artifact.digest} />
      <div className="flex flex-wrap items-center gap-3">
        <OrvButton
          variant="secondary"
          size="sm"
          onClick={() => download(artifact)}
        >
          Download replay
        </OrvButton>
        <span className="break-all text-xs dim">
          SHA-256 · {artifact.digest}
        </span>
      </div>
    </section>
  );
}

export function AgentRehearsal({ accountId }: { accountId: string }) {
  const [deadline, setDeadline] =
    useState<RehearsalRequest["deadline"]>("tomorrow");
  const [cap, setCap] = useState("0.1");
  const [result, setResult] = useState<ReviewedRehearsal | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  function reset() {
    request.current?.abort();
    setResult(null);
    setError("");
    setBusy(false);
  }

  async function run(event: FormEvent) {
    event.preventDefault();
    reset();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const maxTradeTinybars = parseAmount(cap, 8);
      if (BigInt(maxTradeTinybars) > 10_000_000n)
        throw new Error("The rehearsal cap is 0.1 HBAR.");
      const body: RehearsalRequest = { accountId, deadline, maxTradeTinybars };
      const response = await fetch("/api/testnet/rehearsal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: controller.signal,
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || result.status !== "READY") {
        throw new Error(
          result.error ??
            result.reasons?.join(", ") ??
            "Agent rehearsal unavailable. Try a fresh read.",
        );
      }
      if (
        result.artifact?.schema !== "runway.testnet-rehearsal.v1" ||
        result.artifact.request.accountId !== accountId ||
        result.artifact.request.deadline !== deadline ||
        result.artifact.policy.maxTradeTinybars !== maxTradeTinybars ||
        result.artifact.executionAuthority !== false ||
        result.approvalReview?.executionAuthority !== false ||
        result.approvalReview.replayDigest !== result.artifact.digest
      )
        throw new Error("The returned rehearsal does not match these inputs.");
      setResult({ artifact: result.artifact, approvalReview: result.approvalReview });
    } catch (err) {
      if (!controller.signal.aborted)
        setError(
          err instanceof Error ? err.message : "Agent rehearsal failed.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <Card radius={12} className="editor p-5">
      <h2 className="t-title-m">Agent-assisted rehearsal</h2>
      <p className="text-sm dim">
        Start with fresh testnet data. The Strategist proposes sizes, the
        Adversary challenges coverage, and the planner selects an action. A
        selected swap runs as an unsigned mirror simulation.
      </p>
      <form onSubmit={run} className="grid items-end gap-3 sm:grid-cols-3">
        <label className="field">
          Invoice deadline
          <select
            className="control"
            value={deadline}
            onChange={(event) => {
              reset();
              setDeadline(event.target.value as RehearsalRequest["deadline"]);
            }}
          >
            <option value="tomorrow">Tomorrow</option>
            <option value="nextWeek">Next week</option>
          </select>
        </label>
        <label className="field">
          Maximum swap (HBAR)
          <input
            className="control"
            value={cap}
            required
            type="text"
            maxLength={12}
            inputMode="decimal"
            onChange={(event) => {
              reset();
              setCap(event.target.value);
            }}
          />
        </label>
        <OrvButton type="submit" pending={busy}>
          {busy ? "Evaluating…" : "Run with agents"}
        </OrvButton>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <span role="status" className="sr-only">
        {busy
          ? "Evaluating proposals and checking the selected action."
          : result
            ? "Agent rehearsal ready."
            : ""}
      </span>
      {result && <AgentResult {...result} />}
    </Card>
  );
}
