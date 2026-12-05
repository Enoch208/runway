import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Flat surface. No border, no shadow: separation comes from tone (§1, §5). */
export function Card({
  tone = "surface",
  radius = 24,
  className,
  children,
}: {
  tone?: "surface" | "inverse";
  radius?: 24 | 12;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden",
        radius === 24 ? "orv-sq" : "orv-sq orv-sq-12",
        tone === "surface" ? "bg-card text-card-foreground" : "bg-orv-inverse text-white",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Two-column split panel (copy | visual), radius 24, stacks on mobile. */
export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 overflow-hidden orv-sq bg-card text-card-foreground max-[809.98px]:grid-cols-1",
        className,
      )}
    >
      {children}
    </div>
  );
}
