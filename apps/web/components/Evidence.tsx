import { useState } from "react";
import { OrvButton, Card, Chip } from "./orv";
import { RiskPaymentSupport } from "./RiskPaymentSupport";
import { AgentIdentity } from "./AgentIdentity";
import { PageHeader } from "./PageHeader";
import { displayUnits, type PlannerInput } from "@/lib/treasury";
import type { LocalBundle } from "../../../packages/evidence/index.ts";
type Quote = {
  status: "QUOTED";
  inputHbar: string;
  outputUnits: string;
  outputDecimals: number;
  assetSymbol: string;
  observedAt: string;
  expiresAt: string;
  sourceUrl: string;
};
export type LogEntry = { at: string; text: string };

export function Evidence({
  input,
  localBundle,
  events,
}: {
  input: PlannerInput;
  localBundle: LocalBundle | null;
  events: LogEntry[];
}) {
  const [baseBundle, setBaseBundle] = useState<LocalBundle | null>(null);
  const bundle = localBundle ?? baseBundle;
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState("");
  const [err, setErr] = useState("");
  async function download() {
    setLoading("bundle");
    setErr("");
    try {
      let data = bundle;
      if (!data) {
        const response = await fetch("/api/evidence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input }),
        });
        const json = await response.json();
        if (!response.ok) throw Error(json.error ?? "Evidence unavailable.");
        data = json as LocalBundle;
        setBaseBundle(data);
      }
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "runway-" + data.digest.slice(0, 12) + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Evidence unavailable.");
    } finally {
      setLoading("");
    }
  }
  async function liveQuote() {
    setLoading("quote");
    setQuote(null);
    setErr("");
    try {
      const response = await fetch("/api/testnet/quote", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || data.status !== "QUOTED")
        throw Error(data.error ?? "Testnet quote unavailable.");
      setQuote(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Testnet quote unavailable.");
    } finally {
      setLoading("");
    }
  }
  return (
    <>
      <PageHeader
        title="Activity & evidence"
        description="Replay local decisions and inspect the independent Hedera testnet feed."
      />
      <Card radius={12} className="editor p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="t-title-m">Decision certificate</h2>
          <Chip>Local only</Chip>
        </div>
        <p className="text-sm dim">
          Download the synthetic inputs, candidate results and SHA-256 digest.
          The certificate can be replayed with the repository CLI.
        </p>
        {bundle && <code className="hash">{bundle.digest}</code>}
        <div>
          <OrvButton
            size="sm"
            disabled={Boolean(loading)}
            pending={loading === "bundle"}
            onClick={download}
          >
            Download evidence
          </OrvButton>
        </div>
      </Card>
      <Card radius={12} className="editor p-5">
        <div className="flex flex-wrap gap-2 items-center">
          <h2 className="t-title-m">SaucerSwap quote</h2>
          <Chip tone="info">Hedera testnet</Chip>
        </div>
        <p className="text-sm dim">
          Read the current testnet quote separately from the synthetic planner
          inputs.
        </p>
        {quote && (
          <div className="text-sm">
            <p>
              {quote.inputHbar} HBAR →{" "}
              <b>
                {displayUnits(
                  quote.outputUnits,
                  quote.outputDecimals,
                  quote.outputDecimals,
                )}{" "}
                {quote.assetSymbol}
              </b>
            </p>
            <p className="dim">
              Observed {quote.observedAt} · valid until {quote.expiresAt}
            </p>
            <a
              href={quote.sourceUrl}
              className="text-action"
              target="_blank"
              rel="noreferrer"
            >
              Open source
            </a>
          </div>
        )}
        <div>
          <OrvButton
            size="sm"
            variant="secondary"
            disabled={Boolean(loading)}
            pending={loading === "quote"}
            onClick={liveQuote}
          >
            Read testnet quote
          </OrvButton>
        </div>
      </Card>
      <RiskPaymentSupport />
      <AgentIdentity />
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      <Card radius={12} className="editor p-5">
        <h2 className="t-title-m">Workspace activity</h2>
        {events.length === 0 ? (
          <p className="text-sm dim">
            The initial fixture is loaded. Changes appear here.
          </p>
        ) : (
          <ol className="text-sm">
            {events.map((e, i) => (
              <li className="log-row" key={e.at + i}>
                <span>{e.text}</span>
                <time>{new Date(e.at).toISOString().slice(11, 19)} UTC</time>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  );
}
