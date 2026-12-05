import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type ChipTone = "success" | "warning" | "danger" | "info" | "neutral";

const TONE: Record<ChipTone, string> = {
  success: "bg-orv-success-bg text-orv-success-ink",
  warning: "bg-orv-warning-bg text-orv-warning-ink",
  danger: "bg-orv-danger-bg text-orv-danger",
  info: "bg-orv-info-bg text-orv-info-ink",
  neutral: "bg-orv-ink-4 text-orv-neutral-ink",
};

/**
 * Status chip (mono, uppercase, leading dot) or floating chip (illustrations, rotated).
 * Status is never color alone: the text always states it (DESIGN_SYSTEM §2.2).
 */
export function Chip({
  tone = "neutral",
  variant = "status",
  rotate,
  dot = false,
  icon,
  className,
  children,
}: {
  tone?: ChipTone;
  variant?: "status" | "floating";
  rotate?: number;
  dot?: boolean;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      data-tone={tone}
      data-variant={variant}
      style={rotate === undefined ? undefined : { transform: `rotate(${rotate}deg)` }}
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full",
        variant === "status"
          ? "h-6 gap-1.5 px-2 t-mono-eyebrow text-[11px]"
          : "h-8 gap-1.5 px-3 t-label text-[13px] ring-1 ring-inset ring-current/10",
        TONE[tone],
        className,
      )}
    >
      {dot ? <span aria-hidden className="size-1.5 rounded-full bg-current" /> : null}
      {icon}
      {children}
    </span>
  );
}
