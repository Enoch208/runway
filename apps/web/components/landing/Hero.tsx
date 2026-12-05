import { Atmosphere, Eyebrow, OrvButton, Reveal, RevealLines, Section } from "@/components/orv";
import { CLIPS_URL, HERO } from "@/content/landing-copy";

import { HeroPreview } from "./HeroPreview";
import { StartDemoButton, useDemoStart } from "./StartDemoButton";

/** Hero (§9 row 2) with the exact on-load sequence from §7.1. */
export function Hero() {
  const demo = useDemoStart();
  return (
    <Section pad="hero" className="pb-0">
      <div className="flex flex-col items-center text-center">
        <div className="flex flex-col items-center gap-6 max-[1199.98px]:gap-5 max-[809.98px]:gap-4">
          <Reveal trigger="mount" y={8} delay={0.1} duration={0.8}>
            <Eyebrow>{HERO.eyebrow}</Eyebrow>
          </Reveal>
          <h1 className="t-display-xl text-foreground">
            <RevealLines trigger="mount" lines={HERO.title} y={16} start={0.2} stagger={0.06} />
          </h1>
          <p className="t-body-l max-w-[544px] text-orv-ink-2 max-[1199.98px]:max-w-[480px]">
            <RevealLines trigger="mount" lines={HERO.subtitle} y={12} start={0.35} stagger={0.1} className="max-[809.98px]:inline" />
          </p>
        </div>

        <div className="mt-8 flex items-center gap-2 max-[1199.98px]:mt-6">
          <Reveal trigger="mount" y={16} delay={0.75} duration={0.8}>
            <StartDemoButton source="hero">
              {HERO.primary}
            </StartDemoButton>
          </Reveal>
          <Reveal trigger="mount" y={16} delay={0.83} duration={0.8}>
            <OrvButton variant="secondary" asChild>
              {CLIPS_URL ? (
                <a href={CLIPS_URL} target="_blank" rel="noreferrer">
                  {HERO.secondaryVideo}
                </a>
              ) : (
                <a href="#how">{HERO.secondaryTour}</a>
              )}
            </OrvButton>
          </Reveal>
        </div>
      </div>

      {demo.existingIncidentId ? (
        <p className="t-caption mt-4 text-center text-orv-ink-2">
          Picking up where you left off.{" "}
          <button
            type="button"
            onClick={() => demo.start("hero", { fresh: true })}
            className="cursor-pointer text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            Start a fresh sandbox
          </button>
        </p>
      ) : null}

      {/* Frame over backdrop: backdrop starts 140px below the frame top and runs 120px past it. */}
      <div className="relative mt-12 pb-[120px] max-[1199.98px]:mt-10 max-[1199.98px]:pb-[96px] max-[809.98px]:mt-8 max-[809.98px]:pb-[64px]">
        <Reveal
          trigger="mount"
          y={0}
          delay={1.15}
          duration={1.2}
          className="orv-hero-backdrop absolute inset-x-0 bottom-0 top-[140px] overflow-hidden max-[1199.98px]:top-[100px] max-[809.98px]:top-[64px]"
        >
          <div data-hero-backdrop className="orv-hero-backdrop h-full w-full overflow-hidden">
            <Atmosphere id="hero-backdrop" priority position="50% 70%" />
          </div>
        </Reveal>
        <Reveal
          trigger="mount"
          y={24}
          scale={0.9}
          delay={0.55}
          duration={1.2}
          className="relative mx-auto w-full max-w-[760px] max-[1199.98px]:w-[79%] max-[809.98px]:w-[92%]"
        >
          <HeroPreview />
        </Reveal>
      </div>
    </Section>
  );
}
