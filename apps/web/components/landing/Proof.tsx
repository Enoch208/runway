import {
  Analytics01Icon,
  CheckmarkCircle02Icon,
  Database01Icon,
  GitForkIcon,
  Icon,
  SecurityCheckIcon,
  StopCircleIcon,
} from "@/components/icon";
import { Card, Reveal, Section, SectionHeader } from "@/components/orv";
import { PROOF_COPY } from "@/content/landing-copy";
import { PROOF } from "@/content/proof";
const ICONS = [Analytics01Icon, StopCircleIcon, Database01Icon, CheckmarkCircle02Icon, SecurityCheckIcon, GitForkIcon];

import { STATS } from "@/content/landing-copy";

/** §9 row 7: six sourced proof cards + a stat row (replaces Canto's customer results). */
export function Proof() {
  return (
    <Section id="proof">
      <SectionHeader eyebrow={PROOF_COPY.eyebrow} title={PROOF_COPY.title} subtitle={PROOF_COPY.subtitle} />
      <div className="mt-20 grid grid-cols-3 gap-6 max-[1199.98px]:mt-16 max-[1199.98px]:gap-4 max-[809.98px]:mt-12 max-[809.98px]:grid-cols-1">
        {PROOF.map((p, i) => (
          <Reveal key={p.title} y={16} delay={(i % 3) * 0.08} duration={0.8} amount={0.2}>
            <Card className="flex h-[280px] flex-col p-6 max-[1199.98px]:h-[260px] max-[809.98px]:h-auto">
              <div className="flex items-center gap-2.5 text-orv-ink-2">
                <Icon icon={ICONS[i]!} size={20} />
                <h3 className="t-title-m">{p.title}</h3>
              </div>
              <p className="t-body-l mt-6 text-foreground">{p.statement}</p>
              <div className="mt-auto pt-6">
                <p className="t-label text-foreground">Source</p>
                <p title={p.source} className="mt-1 font-mono text-[12px] leading-[1.4] text-orv-ink-2">
                  {p.source.split("/").map((part, j, all) => (
                    <span key={j}>
                      {part}
                      {j < all.length - 1 ? (
                        <>
                          /<wbr />
                        </>
                      ) : null}
                    </span>
                  ))}
                </p>
              </div>
            </Card>
          </Reveal>
        ))}
      </div>
      <dl className="mt-20 grid grid-cols-4 max-[1199.98px]:mt-16 max-[809.98px]:grid-cols-2 max-[809.98px]:gap-y-8">
        {STATS.map((s, i) => (
          <Reveal key={s.label} y={16} delay={i * 0.08} duration={0.8} amount={0.5} className="flex flex-col items-center gap-2 px-4 text-center">
            <dd className="t-display-m tnum text-foreground">{s.value}</dd>
            <dt className="t-body-l order-last text-orv-ink-2">{s.label}</dt>
          </Reveal>
        ))}
      </dl>
    </Section>
  );
}
