import type { ReactNode } from "react";

/** Header for the app's list pages: eyebrow, title, one line of context, actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="t-title-l text-foreground">{title}</h1>
        {description ? <p className="max-w-[640px] text-[13px] leading-[1.5] text-orv-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** Shared table look for list pages (13px rows, hairline borders). */
export const TABLE = "w-full min-w-[640px] border-collapse text-[13px] tracking-[-0.01em]";
export const THEAD_ROW =
  "text-left text-[12px] text-orv-ink-2 [&>th]:border-b [&>th]:border-border [&>th]:px-3 [&>th]:py-2 [&>th]:font-normal";
export const TBODY = "tnum [&>tr>td]:border-b [&>tr>td]:border-border [&>tr>td]:px-3 [&>tr>td]:py-2";
