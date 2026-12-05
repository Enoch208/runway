import { useState } from "react";
import { Card, Chip, OrvButton } from "./orv";

type Capability = { feePayer: string; observedAt: string };

export function RiskPaymentSupport() {
  const [result, setResult] = useState<Capability | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function check() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/testnet/x402", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setResult(await response.json());
    } catch {
      setError("Blocky402 testnet support is unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card radius={12} className="editor p-5">
      <div className="flex flex-wrap gap-2 items-center">
        <h2 className="t-title-m">x402 risk data</h2>
        <Chip tone="info">Hedera testnet</Chip>
      </div>
      <p className="text-sm dim">
        Check whether Blocky402 supports exact payments and see which account
        pays the network fee.
      </p>
      <div aria-live="polite">
        {result && (
          <div className="text-sm">
            <p>
              Exact payments · fee payer <b>{result.feePayer}</b>
            </p>
            <p className="dim">Checked {result.observedAt}</p>
            <a
              className="text-action"
              href="https://api.testnet.blocky402.com/supported"
              target="_blank"
              rel="noreferrer"
            >
              Open facilitator response
            </a>
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </div>
      <div>
        <OrvButton
          size="sm"
          variant="secondary"
          pending={busy}
          disabled={busy}
          onClick={check}
        >
          Check payment support
        </OrvButton>
      </div>
    </Card>
  );
}
