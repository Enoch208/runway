import { Atmosphere, Card, Chip, Reveal, Section } from "@/components/orv";
import { SIGNATURE } from "@/content/landing-copy";

/** §9 row 5: the J2 twist told as a split card (replaces Canto's testimonial). */
export function SignatureMoment() {
  return (
    <Section id="signature">
      <Reveal y={24} duration={0.9} amount={0.3}>
        <Card className="grid grid-cols-[344px_1fr] max-[1199.98px]:grid-cols-[260px_1fr] max-[809.98px]:grid-cols-1">
          <div className="relative min-h-[420px] max-[809.98px]:min-h-[260px]">
            <Atmosphere id="story-still" className="absolute inset-0" position="40% 60%" />
          </div>
          <div className="flex flex-col p-10 max-[1199.98px]:p-8 max-[809.98px]:p-6">
            <blockquote className="t-quote text-foreground">{SIGNATURE.quote}</blockquote>
            <div className="mt-10 flex items-start justify-between gap-4 max-[1199.98px]:mt-8">
              <div>
                <p className="t-label text-foreground">{SIGNATURE.who}</p>
                <p className="t-caption mt-1 text-orv-ink-2">{SIGNATURE.role}</p>
              </div>
              <Chip tone="danger" dot>
                {SIGNATURE.chip}
              </Chip>
            </div>
            <dl className="mt-auto grid grid-cols-3 gap-4 pt-10 max-[809.98px]:grid-cols-1">
              {SIGNATURE.stats.map((s) => (
                <div key={s.label} className="flex flex-col gap-2">
                  <dt className="t-micro order-2 text-orv-ink-2">{s.label}</dt>
                  <dd className="t-stat-s tnum order-1 text-foreground">{s.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.01em] text-orv-ink-2">{SIGNATURE.source}</p>
          </div>
        </Card>
      </Reveal>
    </Section>
  );
}
