import { OrvaneMark, Reveal } from "@/components/orv";
import { FOOTER } from "@/content/landing-copy";


const WORDMARK_EASE = [0.22, 1, 0.36, 1] as const;

/** §9 row 10: inverse footer, link columns, live status, giant outlined wordmark (dissolved by the viewport BottomBlur). */
export function Footer() {
  return (
    <footer className="bg-orv-inverse text-white">
      <div className="mx-auto max-w-[1200px] px-6 pt-40 max-[1199.98px]:pt-30 max-[809.98px]:px-4 max-[809.98px]:pt-24">
        <div className="mx-auto max-w-[956px]">
          <div className="grid grid-cols-[392px_1fr_1fr_1fr] gap-10 max-[1199.98px]:grid-cols-[1.4fr_1fr_1fr_1fr] max-[809.98px]:grid-cols-2 max-[809.98px]:gap-8">
            <div className="max-[809.98px]:col-span-2">
              <a href="#top" className="inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-white" aria-label="Back to top">
                <OrvaneMark size={28} />
                <span className="t-wordmark">Runway</span>
              </a>
              <p className="t-body-l mt-6 max-w-[260px] text-white/60">{FOOTER.tagline}</p>
              <p className="t-caption mt-14 text-white/60 max-[809.98px]:mt-6">
                © 2026 Runway
                <br />
                {FOOTER.built}
              </p>
            </div>
            {FOOTER.columns.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <p className="t-caption text-white/50">{col.title}</p>
                <ul className="mt-5 flex flex-col gap-3">
                  {col.links.map((l) => {
                    const external = l.href.startsWith("http");
                    return (
                      <li key={l.label}>
                        <a
                          href={l.href}
                          {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                          className="t-body-s text-white opacity-80 transition-opacity duration-200 ease-orv hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white"
                        >
                          {l.label}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            ))}
          </div>

          <div className="mt-20 flex flex-wrap items-center justify-between gap-4 max-[809.98px]:mt-12">
            <p className="t-body-s text-white/50">{FOOTER.note}</p>
            <span className="t-body-s text-white/70">Local simulation</span>
          </div>

          <div aria-hidden className="relative mt-16 select-none overflow-hidden max-[809.98px]:mt-10">
            <Reveal y={60} duration={1.4} ease={WORDMARK_EASE} amount={0.1}>
              <p
                className="whitespace-nowrap text-center font-medium leading-[0.78] tracking-[-0.06em] text-transparent [-webkit-text-stroke:1px_rgb(255_255_255/0.18)]"
                style={{ fontSize: "clamp(96px, 25.5vw, 296px)" }}
              >
                runway
              </p>
            </Reveal>
          </div>
        </div>
      </div>
    </footer>
  );
}
