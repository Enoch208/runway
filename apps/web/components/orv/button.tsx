import { Slot, Slottable } from "@radix-ui/react-slot";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "link";

const BASE =
  "group/btn relative isolate inline-flex select-none items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-full t-button " +
  "transition-[transform,background-color,color,border-color] duration-150 ease-orv active:scale-[0.98] " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "disabled:pointer-events-none disabled:opacity-40 aria-busy:opacity-80";

const SIZE = { md: "h-10 px-5", sm: "h-9 px-4" } as const;

const VARIANT: Record<Variant, string> = {
  primary: "bg-primary text-primary-foreground",
  secondary: "border border-border bg-card text-foreground",
  link: "h-auto overflow-visible px-0 t-label text-primary hover:underline hover:underline-offset-4",
};

/** Canto's hover move: a 1s spring with a little bounce (Framer `bounce: .2`). */
const GLIDE = "transition-transform duration-1000 [transition-timing-function:var(--orv-spring)] motion-reduce:transition-none";

/**
 * Canto's button layers, rebuilt.
 * - Primary: a gradient 150% as wide as the button (accent → sheen → accent → sheen → accent) anchored
 *   left; on hover it glides to the right anchor, so the light bands sweep across.
 * - Secondary: a vertical surface gradient 200% as tall, which flips on hover, plus a glass highlight
 *   (two inset white shadows) over a 1px border.
 */
function Layers({ variant }: { variant: Variant }) {
  if (variant === "primary") {
    return (
      <span
        aria-hidden
        data-btn-layer="sweep"
        className={cn(
          "pointer-events-none absolute inset-y-0 left-0 -z-10 w-[150%] group-hover/btn:-translate-x-1/3",
          "bg-[linear-gradient(90deg,hsl(var(--primary))_0%,var(--orv-btn-sheen)_19.41%,hsl(var(--primary))_43.62%,var(--orv-btn-sheen)_70.14%,hsl(var(--primary))_100%)]",
          GLIDE,
        )}
      />
    );
  }
  if (variant === "secondary") {
    return (
      <>
        <span
          aria-hidden
          data-btn-layer="vertical"
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 -z-10 h-[200%] group-hover/btn:-translate-y-1/2",
            "bg-[linear-gradient(180deg,hsl(var(--card))_0%,var(--orv-surface-2)_50%,hsl(var(--card))_100%)]",
            GLIDE,
          )}
        />
        <span
          aria-hidden
          data-btn-layer="highlight"
          className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_5.5px_11px_rgb(255_255_255/0.12),inset_0_0.92px_0.92px_rgb(255_255_255/0.2)]"
        />
      </>
    );
  }
  return null;
}

/** Orvane button (DESIGN_SYSTEM §6, Canto anatomy). `asChild` keeps the layers on links too. */
export function OrvButton({
  variant = "primary",
  size = "md",
  pending = false,
  asChild = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: keyof typeof SIZE;
  pending?: boolean;
  asChild?: boolean;
  children: ReactNode;
}) {
  const classes = cn(BASE, variant !== "link" && SIZE[size], VARIANT[variant], className);
  if (asChild) {
    return (
      <Slot className={classes} {...rest}>
        <Layers variant={variant} />
        <Slottable>{children}</Slottable>
      </Slot>
    );
  }
  return (
    <button
      type={rest.type ?? "button"}
      className={classes}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...rest}
    >
      <Layers variant={variant} />
      {pending ? <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" /> : null}
      {children}
    </button>
  );
}
