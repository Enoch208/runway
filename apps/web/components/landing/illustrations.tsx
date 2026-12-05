import { Chip } from "@/components/orv";
import { cn } from "@/lib/utils";
import {
  makeDemoInput,
  planTreasury,
  displayUnits,
  dateLabel,
} from "@/lib/treasury";
const input = makeDemoInput();
const result = planTreasury(input);
/**
 * Capability-card illustrations: coded UI fragments with floating rotated chips (DESIGN_SYSTEM §6),
 * built from the real notice text and engine numbers. Light/dark come from tokens, so no image variants.
 */

/** Faint concentric arcs that give each illustration depth without decoration. */
function Rings({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full text-foreground",
        className,
      )}
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 400 250"
    >
      {[60, 110, 160, 210, 260].map((r) => (
        <circle
          key={r}
          cx="200"
          cy="250"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.06"
        />
      ))}
    </svg>
  );
}

function Frame({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "relative flex h-full w-full items-center justify-center overflow-hidden",
        className,
      )}
    >
      <Rings />
      {children}
    </div>
  );
}

function Mark({ children }: { children: React.ReactNode }) {
  return (
    <mark className="rounded-[4px] bg-orv-info-bg px-0.5 text-foreground">
      {children}
    </mark>
  );
}

export function ReadsNotice() {
  const item = input.obligations[0];
  return (
    <Frame>
      <div className="relative w-[78%] max-w-[360px] orv-sq orv-sq-12 bg-background p-4 text-left">
        <p className="font-mono text-[10px] uppercase text-orv-ink-2">
          Scheduled payment
        </p>
        <p className="mt-2 text-[13px] leading-[1.5] text-orv-ink-2">
          <Mark>{item.label}</Mark> requires{" "}
          <Mark>{displayUnits(item.amount)}</Mark> settlement units by{" "}
          <Mark>{dateLabel(item.dueAt, true)} UTC</Mark>.
        </p>
        <Chip
          variant="floating"
          tone="info"
          rotate={-6}
          className="absolute -right-6 -top-4"
        >
          Obligation
        </Chip>
        <Chip
          variant="floating"
          rotate={5}
          className="absolute -bottom-4 -left-5"
        >
          Settlement units
        </Chip>
      </div>
    </Frame>
  );
}
export function CountsRisk() {
  return (
    <Frame>
      <div className="relative grid w-[80%] grid-cols-2 gap-2">
        <div className="orv-sq orv-sq-12 bg-primary p-4 text-primary-foreground">
          <small>Funding gap</small>
          <p className="text-2xl">
            {displayUnits(result.baseline.worstShortfall)}
          </p>
        </div>
        <div className="orv-sq orv-sq-12 bg-background p-4">
          <small>Obligations</small>
          <p className="text-2xl">{input.obligations.length}</p>
        </div>
        <Chip
          tone="info"
          variant="floating"
          rotate={-5}
          className="absolute -right-4 -top-4"
        >
          Synthetic scenario
        </Chip>
      </div>
    </Frame>
  );
}
export function ThreePlans() {
  const options = result.alternatives.slice(0, 3);
  const maximum = options.reduce(
    (sum, c) => (BigInt(c.cost) > sum ? BigInt(c.cost) : sum),
    1n,
  );
  return (
    <Frame>
      <div className="relative flex w-[76%] gap-2">
        {options.map((c, i) => (
          <div
            key={c.id}
            className="flex flex-1 flex-col items-center gap-2 text-[11px]"
          >
            <b>{displayUnits(c.cost)}</b>
            <span className="flex h-[88px] w-full items-end rounded-lg bg-background p-1">
              <i
                className="w-full rounded-lg bg-primary/80"
                style={{
                  height: Number((BigInt(c.cost) * 100n) / maximum) + "%",
                }}
              />
            </span>
            <span>Plan {i + 1}</span>
          </div>
        ))}
      </div>
    </Frame>
  );
}
export function OnePlan() {
  return (
    <Frame>
      <div className="relative flex items-center gap-2 orv-sq orv-sq-12 bg-background px-5 py-4">
        <span>Trade cap</span>
        <b>{displayUnits(input.policy.maxTradeTinybars, 8)} HBAR</b>
        <Chip
          tone="info"
          variant="floating"
          rotate={-5}
          className="absolute -top-6 -left-2"
        >
          Policy
        </Chip>
      </div>
    </Frame>
  );
}
export function RefusesStale() {
  return (
    <Frame>
      <div className="relative orv-sq orv-sq-12 bg-background p-5">
        <small>Evidence bundle</small>
        <p className="mt-1 font-mono">SHA-256</p>
        <Chip
          tone="info"
          variant="floating"
          rotate={4}
          className="absolute -right-4 -bottom-4"
        >
          Local replay
        </Chip>
      </div>
    </Frame>
  );
}
