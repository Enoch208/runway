import { useId, useRef, useState, type KeyboardEvent } from "react";

import {
  WalletIcon,
  CalendarIcon,
  LayersIcon,
  PolicyIcon,
  ActivityIcon,
  SearchIcon,
  Icon,
  Tick02Icon,
} from "@/components/icon";
import {
  Atmosphere,
  Chip,
  Reveal,
  Section,
  SectionHeader,
} from "@/components/orv";
import { PRODUCT } from "@/content/landing-copy";
import { makeDemoInput, planTreasury, displayUnits } from "@/lib/treasury";
import { cn } from "@/lib/utils";
import { StartDemoButton } from "./StartDemoButton";
const input = makeDemoInput();
const result = planTreasury(input);
type Tab = {
  id: string;
  label: string;
  icon: Parameters<typeof Icon>[0]["icon"];
  image: string;
  body: string;
  checks: [string, string, string];
  Inset: () => React.JSX.Element;
  badge: { kicker: string; value: string; sub: string };
};

/** Small window chrome used inside panel visuals. */
function Mini({
  title,
  chip,
  children,
}: {
  title: string;
  chip?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="w-full overflow-hidden orv-sq orv-sq-18 bg-card text-card-foreground ring-1 ring-black/[0.04] dark:ring-white/[0.06]">
      <div className="flex h-9 items-center gap-2.5 px-3.5">
        <span aria-hidden className="flex gap-1">
          <span className="size-2 rounded-full bg-[#FF5F57]" />
          <span className="size-2 rounded-full bg-[#FEBC2E]" />
          <span className="size-2 rounded-full bg-[#28C840]" />
        </span>
        <span className="text-[11px] font-medium">{title}</span>
        <span className="ml-auto">{chip}</span>
      </div>
      <div className="flex flex-col gap-1.5 px-2.5 pb-2.5">{children}</div>
    </div>
  );
}

function Row({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string | undefined;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-[10px] bg-background px-2.5 py-2 text-[11px]",
        className,
      )}
    >
      {children}
    </div>
  );
}

const definitions = [
  {
    id: "overview",
    label: "Treasury room",
    icon: WalletIcon,
    image: "panel-recovery-room",
    body: "Check spendable reserves, scheduled obligations and the gap before and after intervention.",
    checks: [
      "72-hour horizon",
      "Fixed snapshot clock",
      "Scenario-based comparison",
    ],
    value: displayUnits(input.settlementFree),
    unit: "free settlement units",
  },
  {
    id: "obligations",
    label: "Payments",
    icon: CalendarIcon,
    image: "panel-decision-canvas",
    body: "Manage dated obligations in the settlement currency.",
    checks: ["Add a payment", "Edit a deadline", "Release a canceled reserve"],
    value: String(input.obligations.length),
    unit: "scheduled obligations",
  },
  {
    id: "scenarios",
    label: "Scenario lab",
    icon: LayersIcon,
    image: "panel-forked-futures",
    body: "Change a stress assumption and compare the resulting coverage.",
    checks: ["Emergency invoice", "HBAR drawdown", "Mandatory coverage"],
    value: String(input.scenarios.length),
    unit: "fixture scenarios",
  },
  {
    id: "policy",
    label: "Policy center",
    icon: PolicyIcon,
    image: "panel-approval",
    body: "Set the maximum input for a swap and protect the treasury’s remaining balance.",
    checks: ["Trade cap", "Native gas reserve", "Pause intervention"],
    value: displayUnits(input.policy.maxTradeTinybars, 8),
    unit: "HBAR trade cap",
  },
  {
    id: "evidence",
    label: "Evidence",
    icon: ActivityIcon,
    image: "panel-report",
    body: "Download the planner’s inputs and decision as a replayable local bundle.",
    checks: ["Engine version", "Candidate inputs", "Bundle digest"],
    value: "SHA-256",
    unit: "local commitment",
  },
  {
    id: "decision",
    label: "Decisions",
    icon: SearchIcon,
    image: "panel-agent",
    body: "Inspect why each candidate passed or failed and request a specialist evaluation.",
    checks: ["Ranked candidates", "Policy reasons", "Role availability"],
    value: String(result.candidateCount),
    unit: "candidates compared",
  },
] satisfies Array<{
  id: string;
  label: string;
  icon: Tab["icon"];
  image: string;
  body: string;
  checks: [string, string, string];
  value: string;
  unit: string;
}>;
const TABS: Tab[] = definitions.map((d) => ({
  ...d,
  badge: { kicker: d.label, value: d.value, sub: d.unit },
  Inset: () => (
    <Mini
      title={d.label}
      chip={
        <Chip tone="info" className="h-5 text-[9px]">
          Simulation
        </Chip>
      }
    >
      {d.checks.map((c) => (
        <Row key={c}>
          <Icon icon={Tick02Icon} size={12} />
          {c}
        </Row>
      ))}
    </Mini>
  ),
}));
/** §9 row 6: six tabs, crossfading 2-column panels with coded UI over atmosphere photography. */
export function ProductTabs() {
  const [active, setActive] = useState(0);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const base = useId();
  const tab = TABS[active]!;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (active + delta + TABS.length) % TABS.length;
    setActive(next);
    refs.current[next]?.focus();
  };

  return (
    <Section id="product">
      <SectionHeader
        eyebrow={PRODUCT.eyebrow}
        title={PRODUCT.title}
        subtitle={PRODUCT.subtitle}
      />
      <div
        role="tablist"
        aria-label="Product surfaces"
        onKeyDown={onKey}
        className="mt-20 grid grid-cols-6 gap-2 max-[1199.98px]:mt-16 max-[809.98px]:mt-12 max-[809.98px]:flex max-[809.98px]:overflow-x-auto max-[809.98px]:[mask-image:linear-gradient(90deg,#000_92%,transparent)]"
      >
        {TABS.map((t, i) => (
          <Reveal
            key={t.id}
            y={16}
            delay={i * 0.08}
            duration={0.8}
            amount={0.2}
            className="max-[809.98px]:shrink-0"
          >
            <button
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="tab"
              id={`${base}-tab-${t.id}`}
              aria-selected={i === active}
              aria-controls={`${base}-panel`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              className={cn(
                "flex w-full flex-col items-start gap-3 orv-sq orv-sq-12 p-3.5 text-left transition-colors duration-200 ease-orv",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-[809.98px]:w-[148px]",
                i === active
                  ? "bg-orv-inverse text-white dark:bg-orv-inverse-raised"
                  : "bg-card text-foreground hover:bg-orv-surface-2",
              )}
            >
              <Icon icon={t.icon} size={20} />
              <span className="t-label">{t.label}</span>
            </button>
          </Reveal>
        ))}
      </div>

      <Reveal y={24} duration={0.9} amount={0.2} className="mt-6">
        <div
          role="tabpanel"
          id={`${base}-panel`}
          aria-labelledby={`${base}-tab-${tab.id}`}
          className="grid min-h-[560px] grid-cols-2 overflow-hidden orv-sq bg-card max-[1199.98px]:min-h-[480px] max-[809.98px]:grid-cols-1"
        >
          <div
            key={`copy-${tab.id}`}
            className="orv-swap flex flex-col p-16 max-[1199.98px]:p-10 max-[809.98px]:p-6"
          >
            <h3 className="t-title-l text-foreground">{tab.label}</h3>
            <p className="t-body-l mt-4 text-orv-ink-2">{tab.body}</p>
            <ul className="mt-8 flex flex-col gap-3">
              {tab.checks.map((c) => (
                <li
                  key={c}
                  className="t-body-m flex items-center gap-3 text-foreground"
                >
                  <Icon
                    icon={Tick02Icon}
                    size={16}
                    className="shrink-0 text-primary"
                  />
                  {c}
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-12">
              <StartDemoButton source="product">{PRODUCT.cta}</StartDemoButton>
            </div>
          </div>
          <div
            key={`art-${tab.id}`}
            className="orv-swap relative min-h-[420px] overflow-hidden max-[809.98px]:min-h-[380px]"
          >
            <Atmosphere id={tab.image} className="absolute inset-0" />
            <div className="absolute left-[16%] right-[10%] top-[14%]">
              <tab.Inset />
            </div>
            <div className="absolute bottom-[12%] left-[8%] w-[200px] orv-sq orv-sq-12 bg-orv-inverse/95 p-3 text-white backdrop-blur-md">
              <p className="text-[10px] text-white/70">{tab.badge.kicker}</p>
              <p className="tnum mt-1 text-[22px] font-medium leading-none tracking-[-0.04em]">
                {tab.badge.value}
              </p>
              <p className="mt-1.5 text-[10px] text-white/60">
                {tab.badge.sub}
              </p>
            </div>
          </div>
        </div>
      </Reveal>
    </Section>
  );
}
