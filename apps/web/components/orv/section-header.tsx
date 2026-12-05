import { cn } from "@/lib/utils";

import { Reveal, RevealLines } from "./reveal";

export function Eyebrow({ children, className }: { children: string; className?: string }) {
  return <p className={cn("t-mono-eyebrow text-primary", className)}>{children}</p>;
}

/** Eyebrow → two-line h2 → subtitle, 24px apart, revealed on scroll (§6, §7.2). */
export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  align = "center",
  className,
}: {
  eyebrow: string;
  title: readonly string[];
  subtitle?: string;
  align?: "center" | "left";
  className?: string;
}) {
  const center = align === "center";
  return (
    <header className={cn("flex flex-col gap-6", center ? "items-center text-center" : "items-start", className)}>
      <Reveal y={8} duration={0.8} amount={0.5}>
        <Eyebrow>{eyebrow}</Eyebrow>
      </Reveal>
      <h2 className="t-display-l text-foreground">
        <RevealLines lines={title} start={0.1} stagger={0.06} />
      </h2>
      {subtitle ? (
        <Reveal as="p" y={12} delay={0.3} amount={0.5} className={cn("t-body-l text-orv-ink-2 max-w-[544px] max-[1199.98px]:max-w-[480px] max-[809.98px]:max-w-none", center && "mx-auto")}>
          {subtitle}
        </Reveal>
      ) : null}
    </header>
  );
}
