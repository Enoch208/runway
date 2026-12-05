import { useState } from "react";

import { Icon, Tick02Icon } from "@/components/icon";
import { Card, Reveal, Section, SectionHeader } from "@/components/orv";
import { SAFETY } from "@/content/landing-copy";
import { cn } from "@/lib/utils";

import { StartDemoButton } from "./StartDemoButton";

/** §9 row 8: three guarantees, the middle one inverted (replaces Canto's pricing). */
export function Safety() {
  const [agent, setAgent] = useState(false);
  return (
    <Section id="safety">
      <SectionHeader eyebrow={SAFETY.eyebrow} title={SAFETY.title} />

      <Reveal y={12} delay={0.2} duration={0.8} amount={0.5} className="mt-14 flex flex-wrap items-center justify-center gap-3 max-[809.98px]:mt-10">
        <span className="t-label text-orv-ink-2">{SAFETY.switch.label}</span>
        <span className={cn("t-label", !agent ? "text-foreground" : "text-orv-ink-2")}>{SAFETY.switch.ui}</span>
        <button
          type="button"
          role="switch"
          aria-checked={agent}
          aria-label="Show the agent's call"
          onClick={() => setAgent((v) => !v)}
          className="relative h-6 w-10 rounded-full bg-orv-ink-4 transition-colors duration-200 ease-orv focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span
            aria-hidden
            className={cn(
              "absolute left-[3px] top-[3px] size-[18px] rounded-full bg-foreground transition-transform duration-200 ease-orv",
              agent && "translate-x-4",
            )}
          />
        </button>
        <span className={cn("t-label", agent ? "text-foreground" : "text-orv-ink-2")}>{SAFETY.switch.agent}</span>
        <code key={String(agent)} className="orv-swap rounded-full bg-card px-3 py-1.5 font-mono text-[12px] text-primary">
          {agent ? SAFETY.calls.agent : SAFETY.calls.ui}
        </code>
      </Reveal>

      <div className="mt-11 grid grid-cols-3 gap-6 max-[1199.98px]:gap-4 max-[809.98px]:grid-cols-1">
        {SAFETY.cards.map((c, i) => {
          const inverse = i === 1;
          return (
            <Reveal key={c.title} y={16} delay={i * 0.08} duration={0.8} amount={0.2} className="h-full">
              <Card tone={inverse ? "inverse" : "surface"} className="flex h-full flex-col p-6">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="t-title-m">{c.title}</h3>
                  {"chip" in c ? (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-white px-2 py-1 font-mono text-[11px] uppercase tracking-[0.01em] text-[#0A7A70]">{c.chip}</span>
                  ) : null}
                </div>
                <p className={cn("t-body-s mt-3", inverse ? "text-white/65" : "text-orv-ink-2")}>{c.body}</p>
                <ul className="mt-6 flex flex-col gap-3">
                  {c.items.map((item) => (
                    <li key={item} className="t-body-m flex items-center gap-3">
                      <Icon icon={Tick02Icon} size={16} className={cn("shrink-0", inverse ? "text-orv-sheen" : "text-primary")} />
                      {item}
                    </li>
                  ))}
                </ul>
                {"cta" in c ? (
                  <div className="mt-auto pt-8">
                    <StartDemoButton source="safety" className="w-full">
                      {c.cta}
                    </StartDemoButton>
                  </div>
                ) : null}
              </Card>
            </Reveal>
          );
        })}
      </div>

      <p className="t-body-s mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-orv-ink-2">
        {SAFETY.trust.map((t, i) => (
          <span key={t} className="flex items-center gap-3">
            {i > 0 ? <span aria-hidden className="size-1 rounded-full bg-orv-ink-3" /> : null}
            {t}
          </span>
        ))}
      </p>
    </Section>
  );
}
