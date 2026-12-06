import type { ReactNode } from "react";

export function Metric({
  label,
  value,
  sub,
  accent = false,
  children,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={`flex min-h-[132px] flex-col orv-sq orv-sq-12 p-4 ${accent ? "bg-primary text-primary-foreground" : "bg-card text-card-foreground"}`}
    >
      <p className="t-label">{label}</p>
      <p className="tnum mt-2 text-[32px] font-medium leading-none tracking-[-.04em] max-[809.98px]:text-[28px]">
        {value}
      </p>
      <p className={`t-micro mt-1.5 ${accent ? "opacity-90" : "dim"}`}>{sub}</p>
      {children ? <div className="mt-auto pt-3">{children}</div> : null}
    </div>
  );
}
