import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const PAD = {
  // 160 / 120 / 96 between sections (§4.2)
  default: "pb-40 max-[1199.98px]:pb-30 max-[809.98px]:pb-24",
  hero: "pt-20 max-[1199.98px]:pt-16 max-[809.98px]:pt-12",
  logos: "pt-20 pb-40 max-[1199.98px]:pt-16 max-[1199.98px]:pb-30 max-[809.98px]:pt-12 max-[809.98px]:pb-24",
  none: "",
} as const;

/** 1200px container, 24/16px gutters, centered 956px content column (10 of 12 cols). */
export function Section({
  id,
  pad = "default",
  className,
  contentClassName,
  children,
}: {
  id?: string;
  pad?: keyof typeof PAD;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn("relative mx-auto w-full max-w-[1200px] px-6 max-[809.98px]:px-4", PAD[pad], className)}
    >
      <div className={cn("orv-content mx-auto w-full max-w-[956px] max-[809.98px]:max-w-[600px]", contentClassName)}>
        {children}
      </div>
    </section>
  );
}
