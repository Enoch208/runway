import { useState } from "react";
import type { AdversaryIdentityReport } from "../../../packages/identity/report.ts";
import { Card, Chip, OrvButton } from "./orv";

export function HederaAgentIdentity() {
  const [result, setResult] = useState<AdversaryIdentityReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function check() {
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const response = await fetch("/api/agents/adversary/identity", { cache: "no-store" });
      const report: AdversaryIdentityReport = await response.json();
      if (report.schema !== "runway.agent-identity.v1" || (!response.ok && report.binding.status !== "UNAVAILABLE"))
        throw new Error();
      setResult(report);
    } catch {
      setError("The identity service is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2) + "\n"], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "runway-adversary-identity.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Card radius={12} className="editor p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="t-title-m">Hedera agent identity</h2>
        <Chip tone="info">HCS-14 · Testnet</Chip>
      </div>
      <p className="text-sm dim">Inspect the Adversary’s Universal Agent ID and check its published profile.</p>
      <div aria-live="polite" className="text-sm break-words">
        {result && <>
          <p><b>{result.subject.name}</b></p>
          <code className="hash">{result.subject.uaid}</code>
          {result.binding.status === "NOT_CONFIGURED" && <p>Local identifier · No RUNWAY testnet profile configured.</p>}
          {result.binding.status === "UNAVAILABLE" && <p>{result.binding.reason}</p>}
          {result.binding.status === "VERIFIED_PROFILE_BINDING" && <>
            <p>Profile binding verified · {result.checkedAt}</p>
            <a className="text-action" target="_blank" rel="noreferrer"
              href={result.binding.evidence.accountUrl}>
              Account {result.binding.accountId}
            </a>
            {" · "}
            <a className="text-action" target="_blank" rel="noreferrer"
              href={result.binding.evidence.topicUrl}>
              Profile topic {result.binding.topicId}
            </a>
            {" · "}
            <a className="text-action" target="_blank" rel="noreferrer" href={result.binding.evidence.blockUrl}>
              Block {result.binding.evidence.blockNumber}
            </a>
            <p className="dim">Profile SHA-256</p>
            <code className="hash">{result.binding.evidence.profileSha256}</code>
          </>}
        </>}
        {error && <p className="error">{error}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <OrvButton size="sm" variant="secondary" pending={busy} disabled={busy} onClick={check}>Check Hedera identity</OrvButton>
        {result && <OrvButton size="sm" variant="secondary" onClick={download}>Download identity report</OrvButton>}
      </div>
    </Card>
  );
}
