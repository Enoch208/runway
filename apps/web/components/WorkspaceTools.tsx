import { useRef, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Expand,
  LogOut,
  Moon,
  PanelRightClose,
  RotateCcw,
  Search,
  Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import { OrvButton, OrvaneMark } from "./orv";
import type { AgentEvaluation } from "./Decision";
import type { PlannerResult } from "@/lib/treasury";

export function AccountMenu({
  name,
  compact,
  reset,
}: {
  name: string;
  compact: boolean;
  reset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { setTheme, resolvedTheme } = useTheme();
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join("");
  return (
    <div
      className="account-select"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={name + ", demo sandbox"}
        aria-expanded={open}
        className="account-trigger"
      >
        <span className="account-avatar">{initials}</span>
        {!compact && (
          <span className="account-copy">
            <b>{name}</b>
            <small>Demo sandbox</small>
          </span>
        )}
      </button>
      {open && (
        <div className="account-popover">
          <p className="account-heading">{name} · simulation</p>
          <button
            onClick={() => {
              setOpen(false);
              reset();
            }}
          >
            <RotateCcw size={15} />
            Reset sandbox
          </button>
          <button
            onClick={() => {
              setTheme(resolvedTheme === "dark" ? "light" : "dark");
              setOpen(false);
            }}
          >
            {resolvedTheme === "dark" ? <Sun size={15} /> : <Moon size={15} />}{" "}
            {resolvedTheme === "dark" ? "Light" : "Dark"} mode
          </button>
          <a href="/">
            <LogOut size={15} />
            Leave demo
          </a>
        </div>
      )}
    </div>
  );
}

export function SearchViews({
  views,
  navigate,
}: {
  views: readonly { id: string; label: string }[];
  navigate: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const items = views.filter((v) =>
    v.label.toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <button
        className="rail-toggle"
        aria-label="Search workspace"
        onClick={() => {
          setQuery("");
          dialog.current?.showModal();
        }}
      >
        <Search size={16} />
      </button>
      <dialog
        className="start-dialog"
        ref={dialog}
        aria-label="Search workspace"
      >
        <label className="field">
          Search workspace
          <input
            className="control"
            autoFocus
            placeholder="Find a view…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="search-matches">
          {items.map((v) => (
            <button
              key={v.id}
              onClick={() => {
                dialog.current?.close();
                navigate(v.id);
              }}
            >
              {v.label}
              <ArrowUpRight size={14} />
            </button>
          ))}
          {!items.length && <p className="empty">No matching view.</p>}
        </div>
        <OrvButton
          variant="secondary"
          size="sm"
          onClick={() => dialog.current?.close()}
        >
          Close
        </OrvButton>
      </dialog>
    </>
  );
}

export function Inspector({
  result,
  agents,
  busy,
  evaluate,
  close,
  expand,
}: {
  result: PlannerResult;
  agents: AgentEvaluation | null;
  busy: boolean;
  evaluate: () => void;
  close: () => void;
  expand: () => void;
}) {
  return (
    <aside className="inspector" aria-label="Agent inspector">
      <header>
        <span>
          <Bot size={16} />
          Runway agents
        </span>
        <button aria-label="Open decision explorer" onClick={expand}>
          <Expand size={15} />
        </button>
        <button aria-label="Close agent inspector" onClick={close}>
          <PanelRightClose size={16} />
        </button>
      </header>
      <div className="inspector-scroll">
        <div className="grid size-10 place-items-center rounded-xl bg-orv-info-bg">
          <OrvaneMark size={19} />
        </div>
        <h2 className="t-title-m mt-4">Compare this decision</h2>
        <p className="text-sm dim mt-2">{result.reason}</p>
        {agents && (
          <div className="mt-6">
            <p className="t-mono-eyebrow text-primary">Specialist traces</p>
            {agents.traces.map((t) => (
              <details key={t.role} open className="my-3 text-sm">
                <summary>
                  {t.role} · {t.status}
                </summary>
                <p className="dim mt-2">{t.summary}</p>
              </details>
            ))}
          </div>
        )}
      </div>
      <div className="inspector-action">
        <OrvButton size="sm" pending={busy} onClick={evaluate}>
          Run specialist evaluation
        </OrvButton>
      </div>
    </aside>
  );
}
