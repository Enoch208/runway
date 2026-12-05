"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useMemo, type ReactNode } from "react";
import {
  Activity,
  Bot,
  CalendarClock,
  ChartNoAxesCombined,
  Layers3,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  ScanLine,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { OrvaneMark, Card, Chip } from "./orv";
import { Payments, Policy, Scenarios, TradeCapEditor } from "./Editors";
import { Decisions, type AgentEvaluation } from "./Decision";
import { Evidence, type LogEntry } from "./Evidence";
import { TreasuryRehearsal } from "./TreasuryRehearsal";
import { PageHeader } from "./PageHeader";
import { AccountMenu, Inspector, SearchViews } from "./WorkspaceTools";
import {
  dateLabel,
  displayUnits,
  makeDemoInput,
  planTreasury,
  withinHorizon,
  type PlannerInput,
} from "@/lib/treasury";

const tabs = [
  { id: "overview", label: "Treasury room", icon: Wallet },
  { id: "payments", label: "Payments", icon: CalendarClock },
  { id: "scenarios", label: "Scenario lab", icon: Layers3 },
  { id: "decision", label: "Decision explorer", icon: ChartNoAxesCombined },
  { id: "rehearsal", label: "Testnet rehearsal", icon: ScanLine },
  { id: "policy", label: "Policy center", icon: ShieldCheck },
  { id: "evidence", label: "Activity & evidence", icon: Activity },
] as const;
type Tab = (typeof tabs)[number]["id"];
const initial = makeDemoInput();
const storageKey = "runway:session:v1";
function fromHash(): Tab {
  const hash = window.location.hash.slice(1);
  return tabs.find((t) => t.id === hash)?.id ?? "overview";
}

function Metric({
  label,
  value,
  sub,
  accent = false,
  children,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={`flex min-h-[132px] flex-col orv-sq orv-sq-12 p-4 ${accent ? "bg-primary text-primary-foreground" : "bg-card text-card-foreground"}`}
    >
      <p className="t-label">{label}</p>
      <p className="tnum mt-2 text-[32px] font-medium leading-none tracking-[-.04em] max-[809.98px]:text-[28px]">
        {value}
      </p>
      <p className={`t-micro mt-1.5 ${accent ? "opacity-90" : "dim"}`}>{sub}</p>
      {children ? <div className="mt-auto pt-3">{children}</div> : null}
    </div>
  );
}

export default function Workspace() {
  const [input, setInput] = useState(initial);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [name, setName] = useState("Operator");
  const [ready, setReady] = useState(false);
  const [revision, setRevision] = useState(1);
  const [tab, setTab] = useState<Tab>("overview");
  const [collapsed, setCollapsed] = useState(false);
  const [inspect, setInspect] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [agents, setAgents] = useState<AgentEvaluation | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const decision = useMemo(() => planTreasury(input), [input]);
  const result = agents?.result ?? decision;
  const effectiveInput = agents?.evaluatedInput ?? input;
  useEffect(() => {
    setTab(fromHash());
    const nav = () => {
      setTab(fromHash());
      setMobileOpen(false);
    };
    window.addEventListener("hashchange", nav);
    try {
      const operator = localStorage.getItem("runway:operator");
      if (operator) setName(operator);
      setCollapsed(localStorage.getItem("runway:rail") === "1");
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw);
        planTreasury(saved.input);
        if (
          saved.input.obligations.length > 12 ||
          saved.input.scenarios.length > 12
        )
          throw Error("Demo limits exceeded");
        setInput(saved.input);
        if (Number.isSafeInteger(saved.revision) && saved.revision > 0)
          setRevision(saved.revision);
        if (Array.isArray(saved.logs))
          setLogs(
            saved.logs
              .filter(
                (v: LogEntry) =>
                  typeof v?.text === "string" &&
                  typeof v?.at === "string" &&
                  Number.isFinite(Date.parse(v.at)),
              )
              .slice(0, 30),
          );
      }
    } catch {
      setMessage(
        "A fresh treasury is loaded because the saved workspace could not be read.",
      );
    }
    setReady(true);
    return () => {
      window.removeEventListener("hashchange", nav);
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ input, logs, revision }),
      );
    } catch {
      setMessage(
        "Browser storage is unavailable. This workspace is available for this session.",
      );
    }
  }, [ready, input, logs, revision]);
  useEffect(() => {
    if (mobileOpen && !drawer.current?.open) drawer.current?.showModal();
    if (!mobileOpen && drawer.current?.open) drawer.current?.close();
  }, [mobileOpen]);
  function collapse() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("runway:rail", next ? "1" : "0");
    } catch {}
  }
  function reset() {
    save(makeDemoInput(), "Demo treasury reset.");
    navigate("overview");
  }
  function event(text: string) {
    setLogs((old) =>
      [{ at: new Date().toISOString(), text }, ...old].slice(0, 30),
    );
  }
  function save(next: PlannerInput, text: string) {
    try {
      planTreasury(next);
      request.current?.abort();
      setBusy(false);
      setAgents(null);
      setInput(next);
      setRevision((x) => x + 1);
      setMessage(text);
      event(text);
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Invalid simulation inputs.");
      return false;
    }
  }
  async function evaluate() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Evaluation failed.");
      if (!controller.signal.aborted) {
        setAgents(data);
        event(
          data.status === "DEGRADED"
            ? "Specialist evaluation degraded. Deterministic results retained."
            : "Specialist evaluation completed.",
        );
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setMessage(e instanceof Error ? e.message : "Evaluation unavailable.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function navigate(target: Tab) {
    setMobileOpen(false);
    setMessage("");
    setTab(target);
    window.location.hash = target;
  }
  const due = withinHorizon(input);
  const first = due[0];
  const selected = result.selected;
  const nav = (compact = false) => (
    <>
      <div className="rail-brand">
        <Link
          href="/"
          aria-label="Runway home"
          className="flex items-center gap-3"
        >
          <OrvaneMark size={20} />
          {!compact && <b>Runway</b>}
        </Link>
        <button
          className="rail-mobile-close"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        >
          <X size={18} />
        </button>
      </div>
      <nav aria-label="Workspace navigation" className="rail-nav">
        {tabs.map((t) => (
          <a
            href={"#" + t.id}
            key={t.id}
            aria-current={tab === t.id ? "page" : undefined}
            title={t.label}
            onClick={(e) => {
              e.preventDefault();
              navigate(t.id);
            }}
          >
            <t.icon size={16} />
            <span className={compact ? "sr-only" : ""}>{t.label}</span>
          </a>
        ))}
      </nav>
      {tab !== "rehearsal" && (
        <button
          className="rail-agent"
          aria-label="Agent inspector"
          onClick={() => {
            setMobileOpen(false);
            setInspect(true);
          }}
        >
          <Bot size={16} />
          {!compact && "Ask Runway"}
        </button>
      )}
      <div className="rail-account">
        <AccountMenu name={name} compact={compact} reset={reset} />
        <SearchViews views={tabs} navigate={(id) => navigate(id as Tab)} />
        <button
          className="rail-toggle collapse-control"
          onClick={collapse}
          aria-label={compact ? "Expand navigation" : "Collapse navigation"}
        >
          {compact ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>
    </>
  );
  const decisionPanel = (
    <Decisions
      input={effectiveInput}
      result={result}
      agents={agents}
      busy={busy}
      evaluate={evaluate}
      full={tab === "decision"}
    />
  );
  return (
    <div className="work-shell">
      <a className="skip" href="#work-content">
        Skip to treasury
      </a>
      <aside className={`rail ${collapsed ? "is-compact" : ""}`}>
        {nav(collapsed)}
      </aside>
      <dialog
        className="mobile-sheet"
        ref={drawer}
        aria-label="Workspace menu"
        onClose={() => setMobileOpen(false)}
        onClick={(e) => {
          if (e.target === drawer.current) setMobileOpen(false);
        }}
      >
        <aside className="mobile-rail">{nav()}</aside>
      </dialog>
      <div className="work-frame">
        <header className="workspace-bar">
          <button
            className="mobile-menu-button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={16} />
          </button>
          {tab !== "rehearsal" && (
            <button
              className="agent-toggle"
              aria-label={
                inspect ? "Hide agent inspector" : "Show agent inspector"
              }
              aria-expanded={inspect}
              onClick={() => setInspect((v) => !v)}
            >
              <PanelRightOpen size={16} />
            </button>
          )}
        </header>
        <main id="work-content" className="work-main">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 p-6 max-[809.98px]:p-4">
            {message && (
              <div role="status" className="notice">
                {message}
                <button
                  onClick={() => setMessage("")}
                  aria-label="Dismiss message"
                >
                  <X size={14} />
                </button>
              </div>
            )}
            {tab === "overview" && (
              <>
                <header className="flex flex-wrap items-end justify-between gap-4">
                  <div className="flex flex-col gap-3">
                    <h1 className="t-title-l">
                      Treasury coverage for the next 72 hours
                    </h1>
                    <div className="flex gap-2">
                      <Chip tone="info" dot>
                        Simulation
                      </Chip>
                      <Chip
                        tone={
                          result.decision === "ESCALATE" ? "warning" : "success"
                        }
                      >
                        {result.decision === "ESCALATE"
                          ? "Operator review"
                          : result.decision === "SWAP"
                            ? "Swap selected"
                            : "Hold selected"}
                      </Chip>
                    </div>
                  </div>
                  <p className="tnum text-[12px] dim">
                    Rev {revision} · scenario time{" "}
                    {dateLabel(input.observedAt, true)} UTC
                  </p>
                </header>
                <section
                  aria-label="Treasury impact"
                  className="treasury-impact grid grid-cols-4 gap-3 max-[1199.98px]:grid-cols-2"
                >
                  <Metric
                    accent
                    label="Worst funding gap"
                    value={displayUnits(result.baseline.worstShortfall)}
                    sub="Test units before intervention"
                  />
                  <Metric
                    label="Spendable reserve"
                    value={displayUnits(input.settlementFree)}
                    sub="Free settlement units"
                  />
                  <Metric
                    label="Trade cap"
                    value={displayUnits(input.policy.maxTradeTinybars, 8)}
                    sub="HBAR per modeled swap"
                  >
                    <TradeCapEditor input={input} save={save} />
                  </Metric>
                  <Metric
                    label="Earliest deadline"
                    value={first ? dateLabel(first.dueAt) : "—"}
                    sub={
                      first ? first.label : "No open payments in the horizon"
                    }
                  />
                </section>
                {decisionPanel}
                <div className="grid grid-cols-2 gap-6 max-[1099.98px]:grid-cols-1">
                  <Card radius={12} className="p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="t-title-m">Upcoming payments</h2>
                      <button
                        className="text-action"
                        onClick={() => navigate("payments")}
                      >
                        Manage payments
                      </button>
                    </div>
                    {due.map((o) => (
                      <div className="log-row" key={o.id}>
                        <span>{o.label}</span>
                        <b>{displayUnits(o.amount)} units</b>
                      </div>
                    ))}
                    {!due.length && (
                      <p className="empty">No open payments within 72 hours.</p>
                    )}
                  </Card>
                  <Card radius={12} className="p-5">
                    <h2 className="t-title-m">Modeled outcome</h2>
                    <div className="log-row">
                      <span>Selected plan shortfall</span>
                      <b>
                        {selected
                          ? displayUnits(selected.worstShortfall) + " units"
                          : "No feasible plan"}
                      </b>
                    </div>
                    <div className="log-row">
                      <span>Native holdings</span>
                      <b>{displayUnits(input.hbarTinybars, 8)} HBAR</b>
                    </div>
                    <div className="log-row">
                      <span>Snapshot</span>
                      <span>Synthetic · seed {input.provenance.seed}</span>
                    </div>
                  </Card>
                </div>
              </>
            )}
            {tab !== "overview" && tab !== "rehearsal" && (
              <div className="flex justify-end">
                <Chip tone="info" dot>
                  Simulation
                </Chip>
              </div>
            )}
            {tab === "payments" && <Payments input={input} save={save} />}
            {tab === "policy" && <Policy input={input} save={save} />}
            {tab === "scenarios" && <Scenarios input={input} save={save} />}
            {tab === "rehearsal" && <TreasuryRehearsal />}
            {tab === "decision" && (
              <>
                <PageHeader
                  title="Decision explorer"
                  description="Each alternative starts from the same balances and is checked against the same scenarios."
                />
                {decisionPanel}
              </>
            )}
            {tab === "evidence" && (
              <Evidence
                key={revision}
                input={input}
                localBundle={agents?.bundle ?? null}
                localPreview={agents?.hcs}
                events={logs}
              />
            )}
          </div>
        </main>
      </div>
      {inspect && tab !== "rehearsal" && (
        <Inspector
          result={result}
          agents={agents}
          busy={busy}
          close={() => setInspect(false)}
          evaluate={evaluate}
          expand={() => {
            setInspect(false);
            navigate("decision");
          }}
        />
      )}
    </div>
  );
}
