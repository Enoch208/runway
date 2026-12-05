import { Card, Reveal, Section, SectionHeader } from "@/components/orv";
import { CAPABILITIES } from "@/content/landing-copy";
import { cn } from "@/lib/utils";

import { CountsRisk, OnePlan, ReadsNotice, RefusesStale, ThreePlans } from "./illustrations";

type Key = keyof typeof CAPABILITIES.cards;

function CapabilityCard({ k, index, wide, Art }: { k: Key; index: number; wide: boolean; Art: () => React.JSX.Element }) {
  const copy = CAPABILITIES.cards[k];
  return (
    <Reveal y={16} delay={index * 0.08} duration={0.8} amount={0.2} className="h-full">
      <Card className="flex h-full flex-col">
        <Reveal scale={0.9} y={0} delay={0.24 + index * 0.08} duration={1} amount={0.3} className={cn("h-[250px] max-[1199.98px]:h-[210px]", wide && "max-[809.98px]:h-[230px]")}>
          <Art />
        </Reveal>
        <div className="flex flex-col gap-2 p-8 max-[1199.98px]:gap-1.5 max-[1199.98px]:p-6">
          <h3 className="t-title-m text-foreground">{copy.title}</h3>
          <p className="t-body-l max-w-[40ch] text-orv-ink-2">{copy.body}</p>
        </div>
      </Card>
    </Reveal>
  );
}

/** §9 row 4: 2 + 3 card grid of what Orvane does. */
export function Capabilities() {
  return (
    <Section id="how">
      <SectionHeader eyebrow={CAPABILITIES.eyebrow} title={CAPABILITIES.title} subtitle={CAPABILITIES.subtitle} />
      <div className="mt-20 flex flex-col gap-6 max-[1199.98px]:mt-16 max-[1199.98px]:gap-4 max-[809.98px]:mt-12">
        <div className="grid grid-cols-2 gap-6 max-[1199.98px]:gap-4 max-[809.98px]:grid-cols-1">
          <CapabilityCard k="notice" index={0} wide Art={ReadsNotice} />
          <CapabilityCard k="risk" index={1} wide Art={CountsRisk} />
        </div>
        <div className="grid grid-cols-3 gap-6 max-[1199.98px]:gap-4 max-[809.98px]:grid-cols-1">
          <CapabilityCard k="plans" index={2} wide={false} Art={ThreePlans} />
          <CapabilityCard k="together" index={3} wide={false} Art={OnePlan} />
          <CapabilityCard k="stale" index={4} wide={false} Art={RefusesStale} />
        </div>
      </div>
    </Section>
  );
}
