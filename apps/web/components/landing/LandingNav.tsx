import Link from "next/link";

import { OrvButton, OrvaneMark, Reveal } from "@/components/orv";
import { NAV } from "@/content/landing-copy";

import { StartDemoButton } from "./StartDemoButton";
import { ThemeToggle } from "@/components/Theme";

/** Sticky glass pill, 956 wide, 48 tall, 20px from the top (§6 Nav pill, §7.1 first beat). */
export function LandingNav() {
  return (
    <div className="sticky top-0 z-50 px-6 pt-5 max-[809.98px]:px-4">
      <Reveal trigger="mount" y={-12} duration={0.8} className="mx-auto max-w-[956px]">
        <nav
          aria-label="Primary"
          className="flex h-12 items-center gap-2 rounded-full bg-[var(--orv-glass)] p-1 backdrop-blur-[16px] max-[809.98px]:rounded-[24px]"
        >
          <Link
            href="/"
            className="flex h-10 items-center gap-2 rounded-full pl-3 pr-2 focus-visible:outline-2 focus-visible:outline-ring"
            aria-label="Runway home"
          >
            <OrvaneMark size={24} />
            <span className="t-wordmark">Runway</span>
          </Link>
          <ul className="mx-auto flex items-center gap-1 max-[809.98px]:hidden">
            {NAV.links.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  className="rounded-full px-3 py-2 t-body-s text-orv-ink-2 transition-[background-color,color] duration-200 ease-orv hover:bg-orv-ink-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2 max-[809.98px]:ml-auto">
            <ThemeToggle />
            <OrvButton variant="secondary" asChild className="max-[1199.98px]:hidden">
              <a href={NAV.secondary.href}>{NAV.secondary.label}</a>
            </OrvButton>
            <StartDemoButton source="nav">
              <span className="max-[809.98px]:hidden">{NAV.primary}</span>
              <span className="hidden max-[809.98px]:inline">{NAV.primaryShort}</span>
            </StartDemoButton>
          </div>
        </nav>
      </Reveal>
    </div>
  );
}
