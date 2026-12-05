"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Package } from "lucide-react";
import { BOARDS, SNAPSHOT_LABEL, STRATEGIES, type Strategy } from "@/content/hero-data";
import { cn } from "@/lib/utils";

const CANVAS_W = 1200;
const CANVAS_H = 864;
const TICKS = [0, 0.25, 0.5, 0.75, 1];

function useFitScale() {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(760 / CANVAS_W);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // clientWidth is the layout width, unaffected by ancestor transforms (the entrance animation scales the frame).
    const measure = () => setScale(el.clientWidth / CANVAS_W);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, scale };
}

/* ───────────────────────── small parts ───────────────────────── */

function TileShell({ accent = false, className, children }: { accent?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex h-[200px] flex-col orv-sq orv-sq-22 p-6",
        accent
          ? "bg-primary text-primary-foreground shadow-[0_18px_36px_-18px_hsl(var(--primary)/0.75)]"
          : "bg-background text-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="text-[13px] font-medium leading-none tracking-[-0.01em]">{children}</p>;
}

function Value({ children }: { children: React.ReactNode }) {
  return <p className="tnum mt-4 text-[38px] font-medium leading-none tracking-[-0.045em]">{children}</p>;
}

function Sub({ children, accent = false }: { children: React.ReactNode; accent?: boolean }) {
  return <p className={cn("mt-2.5 text-[12px] leading-none tracking-[-0.01em]", accent ? "text-white/75 dark:text-black/65" : "text-orv-ink-2")}>{children}</p>;
}

function MonoTick({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("font-mono text-[10px] uppercase tracking-[0.06em] text-orv-ink-2", className)}>{children}</span>;
}

/* ───────────────────────── KPI tiles ───────────────────────── */

function PaymentsTile({ objective }: { objective: Strategy }) {
  const p = BOARDS[objective];
  return (
    <TileShell accent>
      <Label>Payments under stress</Label>
      <Value>{p.due}</Value>
      <Sub accent>
        Test units · {Math.round(p.fundedPct)}% funded
      </Sub>
      <div aria-hidden className="mt-auto flex h-11 items-stretch gap-[3px]">
        {p.series.map((point, i) => (
          <span
            key={point.invoice}
            className="flex-1 rounded-full bg-current transition-opacity duration-300 ease-orv"
            style={{ opacity: (i + 1) / p.series.length <= p.fundedPct / 100 ? 0.96 : 0.25 }}
          />
        ))}
      </div>
    </TileShell>
  );
}

function CostTile({ objective }: { objective: Strategy }) {
  const p = BOARDS[objective];
  const curve = p.costs;
  const budget = p.maximumCost;
  const gradient = useId();
  const w = 225;
  const h = 46;
  const pts = curve.map((c, i) => [(i / (curve.length - 1)) * w, h - (c / budget) * (h - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1]!;
  return (
    <TileShell>
      <Label>Modeled swap cost</Label>
      <Value>{p.cost}</Value>
      <Sub>
        Test units · {Math.round(p.costPct)}% of cost at cap
      </Sub>
      <svg aria-hidden viewBox={`0 0 ${w} ${h + 6}`} className="mt-auto h-[52px] w-full overflow-visible">
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="hsl(var(--primary))" stopOpacity="0.22" />
            <stop offset="1" stopColor="hsl(var(--primary))" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" x2={w} y1="4" y2="4" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="3 4" />
        <text x={w} y="0" textAnchor="end" className="fill-current font-mono text-[8px] uppercase opacity-50">
          cap
        </text>
        <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${gradient})`} />
        <path d={line} fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={last[0]} cy={last[1]} r="4" fill="hsl(var(--primary))" stroke="hsl(var(--background))" strokeWidth="2" />
      </svg>
    </TileShell>
  );
}

function CapacityTile({ objective }: { objective: Strategy }) {
  const p = BOARDS[objective];
  return (
    <TileShell>
      <Label>HBAR trade cap</Label>
      <Value>{p.tradeCap}</Value>
      <Sub>
        {p.input} HBAR used · {objective}
      </Sub>
      <div aria-hidden className="mt-auto flex flex-col gap-2">
        {p.capacity.map((u) => (
          <div key={u.label} className="grid grid-cols-[14px_1fr_36px] items-center gap-2">
            <MonoTick className="text-[10px] text-foreground">{u.label}</MonoTick>
            <div className="h-[7px] overflow-hidden rounded-full bg-[hsl(var(--primary)/0.12)]">
              <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-orv" style={{ width: `${u.share}%` }} />
            </div>
            <MonoTick className="tnum text-right text-[10px]">
              {Math.round(u.share)}%
            </MonoTick>
          </div>
        ))}
      </div>
    </TileShell>
  );
}

function StressTile({ objective }: { objective: Strategy }) {
  const p = BOARDS[objective];
  return (
    <TileShell>
      <Label>Stress tests passed</Label>
      <Value>
        {p.passed}/{p.series.length}
      </Value>
      <Sub>
        Invoice sizes · 0 to {p.maxInvoice} test units
      </Sub>
      <div aria-hidden className="mt-auto">
        <div className="flex h-[30px] items-end gap-[2px]">
          {p.series.map((point) => {
            return (
              <span
                key={point.invoice}
                className={cn("flex-1 rounded-full transition-colors duration-300 ease-orv", point.full ? "bg-primary" : "bg-orv-warning")}
                style={{ height: `${40 + (point.invoice / p.maxInvoice) * 60}%` }}
              />
            );
          })}
        </div>
        <div className="mt-2 flex">
          {[0, 0.5, 1].map((fraction) => (
            <MonoTick key={fraction} className="flex-1 text-[9px] last:text-right">
              {p.maxInvoice * fraction}
            </MonoTick>
          ))}
        </div>
      </div>
    </TileShell>
  );
}

/* ───────────────────────── chart + donut ───────────────────────── */

function InvoiceChart({ objective, onPick, interactive }: { objective: Strategy; onPick: (o: Strategy) => void; interactive: boolean }) {
  const p = BOARDS[objective];
  const gradient = useId();
  const W = 640;
  const H = 150;
  const yMax = p.maxInvoice;
  const x = (h: number) => (h / p.maxInvoice) * W;
  const y = (v: number) => H - (v / yMax) * H;
  const step = (pts: Array<[number, number]>) =>
    pts.map(([h, v], i) => (i === 0 ? `M${x(h)},${y(v)}` : `H${x(h).toFixed(1)} V${y(v).toFixed(1)}`)).join(" ");
  const arrived = step(p.series.map(point => [point.invoice, point.funded]));
  const promised = step(p.series.map(point => [point.invoice, point.invoice]));
  const end = p.series[p.series.length - 1];
  const plateau = p.series.find(point => point.funded === end.funded)!;
  return (
    <div className="flex h-[284px] flex-col orv-sq orv-sq-22 bg-background p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[15px] font-medium tracking-[-0.02em]">Invoice coverage</p>
          <p className="mt-1.5 text-[12px] text-orv-ink-2">Extra payment funded (solid) vs due (dashed) · test units</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="tnum flex h-7 items-center gap-1 whitespace-nowrap rounded-full bg-orv-ink-4 px-2.5 text-[11px] font-medium">
            <span className={p.passed < p.series.length ? "text-orv-warning" : "text-orv-success"}>{p.passed < p.series.length ? "▼" : "▲"}</span>
            {p.passed}/{p.series.length} covered
          </span>
          <div className="flex gap-1" role={interactive ? "group" : undefined} aria-label={interactive ? "Compare strategies" : undefined}>
            {STRATEGIES.map((o) => {
              const on = o === objective;
              const cls = cn(
                "h-7 whitespace-nowrap rounded-full px-3 text-[11px] font-medium transition-colors duration-200 ease-orv",
                on ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground hover:bg-orv-surface-2",
              );
              return interactive ? (
                <button key={o} type="button" aria-pressed={on} onClick={() => onPick(o)} className={cn(cls, "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring")}>
                  {o}
                </button>
              ) : (
                <span key={o} className={cn(cls, "inline-flex items-center")}>
                  {o}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-1 gap-3">
        <div aria-hidden className="flex flex-col justify-between pb-6 text-right">
          {TICKS.toReversed().map((fraction) => (
            <MonoTick key={fraction} className="leading-none">
              {fraction * yMax}
            </MonoTick>
          ))}
        </div>
        <div className="flex flex-1 flex-col">
          <svg aria-hidden viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[150px] w-full overflow-visible">
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="hsl(var(--primary))" stopOpacity="0.2" />
                <stop offset="1" stopColor="hsl(var(--primary))" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {TICKS.map((v) => (
              <line key={v} x1="0" x2={W} y1={y(v * yMax)} y2={y(v * yMax)} stroke="currentColor" strokeOpacity={v === 0 ? 0.16 : 0.07} />
            ))}
            {TICKS.slice(1, -1).map((hh) => (
              <line key={hh} x1={x(hh * p.maxInvoice)} x2={x(hh * p.maxInvoice)} y1="0" y2={H} stroke="currentColor" strokeOpacity="0.05" />
            ))}
            <path d={`${arrived} H${W} V${H} H0 Z`} fill={`url(#${gradient})`} />
            <path d={promised} fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            <path d={`${arrived} H${W}`} fill="none" stroke="hsl(var(--primary))" strokeWidth="2.25" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            <circle cx={x(plateau.invoice)} cy={y(plateau.funded)} r="4.5" fill="hsl(var(--primary))" stroke="hsl(var(--background))" strokeWidth="2" />
          </svg>
          <div aria-hidden className="mt-2.5 flex justify-between">
            {TICKS.map((t) => (
              <MonoTick key={t}>{t * p.maxInvoice}</MonoTick>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const SHADES = [1, 0.66, 0.4, 0.22];

function SourceSplit({ objective }: { objective: Strategy }) {
  const split = BOARDS[objective].split;
  const total = split.reduce((s, r) => s + r.units, 0);
  const r = 54;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex h-[284px] flex-col orv-sq orv-sq-22 bg-background p-6">
      <p className="text-[15px] font-medium tracking-[-0.02em]">Funding mix</p>
      <p className="mt-1.5 text-[12px] text-orv-ink-2">
        Settlement units · {objective}
      </p>
      <div className="mt-auto flex items-center gap-6">
        <div className="relative size-[136px] shrink-0">
          <svg aria-hidden viewBox="0 0 136 136" className="size-full -rotate-90">
            <circle cx="68" cy="68" r={r} fill="none" stroke="hsl(var(--primary) / 0.1)" strokeWidth="15" />
            {split.map((s, i) => {
              if (!s.units) return null;
              const len = (s.units / total) * c;
              const seg = (
                <circle
                  key={s.name}
                  cx="68"
                  cy="68"
                  r={r}
                  fill="none"
                  stroke={s.name === "Unfunded" ? "var(--orv-ink-3)" : "hsl(var(--primary))"}
                  strokeOpacity={s.name === "Unfunded" ? 1 : SHADES[i] ?? 0.2}
                  strokeWidth="15"
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(0, len - 4)} ${c}`}
                  strokeDashoffset={-offset}
                  className="transition-[stroke-dasharray,stroke-dashoffset] duration-500 ease-orv"
                />
              );
              offset += len;
              return seg;
            })}
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="tnum text-[26px] font-medium leading-none tracking-[-0.04em]">{total.toLocaleString("en-US")}</p>
              <MonoTick className="mt-1 block text-[9px]">Units</MonoTick>
            </div>
          </div>
        </div>
        <ul className="flex flex-1 flex-col">
          {split.map((s, i) => (
            <li key={s.name} className="flex items-center gap-2.5 border-b border-border/70 py-2 text-[12.5px] last:border-0">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: s.name === "Unfunded" ? "var(--orv-ink-3)" : `hsl(var(--primary) / ${SHADES[i] ?? 0.2})` }}
              />
              <span>{s.name}</span>
              <span className="tnum ml-auto font-medium">{s.pct}%</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ───────────────────────── table ───────────────────────── */

const DOT = { Funded: "bg-orv-live", Partial: "bg-orv-warning", Unfunded: "bg-orv-danger" };

function DeadlinesTable({ objective }: { objective: Strategy }) {
  const rows = BOARDS[objective].deadlines;
  return (
    <div className="flex h-[236px] flex-col overflow-hidden orv-sq orv-sq-22 bg-background">
      <div className="flex items-center justify-between px-6 pb-3 pt-5">
        <p className="text-[15px] font-medium tracking-[-0.02em]">Payment deadlines</p>
        <div className="flex items-center gap-3">
          <span className="flex h-7 items-center gap-1.5 rounded-full bg-orv-info-bg px-3 font-mono text-[10px] uppercase tracking-[0.08em] text-orv-info-ink">
            <span aria-hidden className="size-1.5 rounded-full bg-current" /> 72 hours
          </span>
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-orv-ink-2">
            <span aria-hidden className="size-1.5 rounded-full bg-primary" /> {rows.length} checkpoints
          </span>
        </div>
      </div>
      <ul className="flex flex-1 flex-col border-t border-border/70">
        {rows.map((r) => (
          <li key={r.id} className="grid flex-1 grid-cols-[14px_34px_minmax(0,1fr)_120px_86px_64px_96px] items-center gap-3 border-b border-border/70 px-6 text-[13px] last:border-0">
            <span aria-hidden className={cn("size-2 rounded-full", DOT[r.status])} />
            <span aria-hidden className="grid size-[30px] place-items-center rounded-full bg-card text-orv-ink-2 ring-1 ring-border">
              <Package size={14} />
            </span>
            <span className="flex min-w-0 items-baseline gap-2.5">
              <span className="font-medium">{r.amount} units</span>
              <span className="truncate text-orv-ink-2">{r.label}</span>
            </span>
            <span className="justify-self-start rounded-full bg-orv-ink-4 px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-orv-ink-2">
              {r.scenario}
            </span>
            <span className={cn("capitalize", r.status === "Unfunded" ? "font-medium text-orv-danger" : "text-foreground")}>{r.status}</span>
            <span className="tnum text-right font-medium">+{r.hours}h</span>
            <span className="tnum text-right text-orv-ink-2">
              <span className="sr-only">Deadline </span>
              {r.date}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ───────────────────────── frame ───────────────────────── */

export function HeroPreview({ interactive = true }: { interactive?: boolean }) {
  const [objective, setObjective] = useState<Strategy>("Planned");
  const { ref, scale } = useFitScale();
  const p = BOARDS[objective];
  return (
    <div
      ref={ref}
      role="group"
      aria-label={`Synthetic treasury workspace. ${objective} strategy. ${p.due} settlement units due, ${p.gap} unfunded. Modeled cost ${p.cost} units.`}
      className="relative w-full overflow-hidden orv-sq"
      style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
    >
      <div
        className="absolute left-0 top-0 origin-top-left overflow-hidden orv-sq orv-sq-38 bg-card text-card-foreground ring-1 ring-black/[0.05] dark:ring-white/[0.07]"
        style={{ width: CANVAS_W, height: CANVAS_H, transform: `scale(${scale})` }}
      >
        <div className="flex h-14 items-center gap-4 border-b border-border/70 px-7">
          <span aria-hidden className="flex gap-2">
            <span className="size-[13px] rounded-full bg-[#FF5F57]" />
            <span className="size-[13px] rounded-full bg-[#FEBC2E]" />
            <span className="size-[13px] rounded-full bg-[#28C840]" />
          </span>
          <span className="text-[15px] font-medium tracking-[-0.02em]">Treasury workspace</span>
          <span className="ml-auto font-mono text-[12px] uppercase tracking-[0.08em] text-orv-ink-2">{SNAPSHOT_LABEL}</span>
          <span className="flex h-8 items-center gap-2 rounded-full bg-orv-success-bg px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] text-orv-success-ink">
            <span aria-hidden className="size-1.5 rounded-full bg-current" /> Simulation
          </span>
        </div>
        <div className="flex flex-col gap-5 p-6">
          <div className="grid grid-cols-4 gap-5">
            <PaymentsTile objective={objective} />
            <CostTile objective={objective} />
            <CapacityTile objective={objective} />
            <StressTile objective={objective} />
          </div>
          <div className="grid grid-cols-[1fr_380px] gap-5">
            <InvoiceChart objective={objective} onPick={setObjective} interactive={interactive} />
            <SourceSplit objective={objective} />
          </div>
          <DeadlinesTable objective={objective} />
        </div>
      </div>
    </div>
  );
}
