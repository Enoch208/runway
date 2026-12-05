import { useEffect, useRef, useState } from "react";

import { Section } from "@/components/orv";
import { BUILT_ON } from "@/content/landing-copy";

const VELOCITY = 40; // px per second (Canto ticker velocity)

/** "Built on" ticker: real tech, text wordmarks, 72px gaps, edge-faded, 40px/s (§7.3). */
export function BuiltOnTicker() {
  const setRef = useRef<HTMLUListElement>(null);
  const [duration, setDuration] = useState(30);

  useEffect(() => {
    const el = setRef.current;
    if (!el) return;
    const measure = () => setDuration(Math.max(8, el.getBoundingClientRect().width / VELOCITY));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const items = (
    <>
      {BUILT_ON.items.map((name) => (
        <li key={name} className="t-title-m shrink-0 whitespace-nowrap text-orv-ink-2">
          {name}
        </li>
      ))}
    </>
  );

  return (
    <Section pad="logos">
      <div className="flex flex-col items-center gap-6">
        <p className="t-caption text-orv-ink-2">{BUILT_ON.label}</p>
        {/* Same markup for every visitor; reduced motion stops the marquee in CSS (no hydration mismatch). */}
        <div
            className="w-full overflow-hidden"
            style={{
              maskImage: "linear-gradient(90deg, transparent 0%, #000 10%, #000 90%, transparent 100%)",
              WebkitMaskImage: "linear-gradient(90deg, transparent 0%, #000 10%, #000 90%, transparent 100%)",
            }}
          >
            <div className="orv-ticker flex w-max" style={{ animationDuration: `${duration}s` }}>
              <ul ref={setRef} className="flex shrink-0 gap-[72px] pr-[72px]">
                {items}
              </ul>
              <ul aria-hidden className="orv-ticker-dup flex shrink-0 gap-[72px] pr-[72px]">
                {items}
              </ul>
            </div>
          </div>
      </div>
    </Section>
  );
}
