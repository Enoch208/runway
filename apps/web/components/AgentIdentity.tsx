import { useState } from "react";
import { Card, Chip, OrvButton } from "./orv";

type Resolution =
  | { status: "NOT_CONFIGURED" }
  | { status: "UNAVAILABLE"; error: string }
  | {
      status: "RESOLVED";
      identity: {
        name: string;
        endpoint: string;
        signer: string;
        blockNumber: string;
      };
    };

export function AgentIdentity() {
  const [result, setResult] = useState<Resolution | null>(null);
  const [busy, setBusy] = useState(false);
  async function resolve() {
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch("/api/agents/adversary/resolve", {
        cache: "no-store",
      });
      setResult(await response.json());
    } catch {
      setResult({
        status: "UNAVAILABLE",
        error: "Unable to reach the discovery service.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card radius={12} className="editor p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="t-title-m">Adversary identity</h2>
        <Chip tone="info">ENSv2 · Sepolia</Chip>
      </div>
      <p className="text-sm dim">
        Check the endpoint and signing address published for the treasury’s
        Adversary.
      </p>
      <div aria-live="polite" className="text-sm break-words">
        {result?.status === "NOT_CONFIGURED" && (
          <p>RUNWAY has no agent name configured.</p>
        )}
        {result?.status === "UNAVAILABLE" && <p>{result.error}</p>}
        {result?.status === "RESOLVED" && (
          <>
            <p>
              <strong>{result.identity.name}</strong> · resolved at block{" "}
              {result.identity.blockNumber}
            </p>
            <p>Service · {result.identity.endpoint}</p>
            <p>
              Signer ·{" "}
              <a
                className="text-action"
                target="_blank"
                rel="noreferrer"
                href={`https://sepolia.etherscan.io/address/${result.identity.signer}`}
              >
                {result.identity.signer}
              </a>
            </p>
            <p className="dim">
              Run a specialist evaluation to request a signed reply.
            </p>
          </>
        )}
      </div>
      <div>
        <OrvButton
          size="sm"
          variant="secondary"
          disabled={busy}
          pending={busy}
          onClick={resolve}
        >
          Check ENS records
        </OrvButton>
      </div>
    </Card>
  );
}
