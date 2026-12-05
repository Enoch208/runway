import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Theme } from "@/components/Theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Runway · Treasury planning", template: "%s · Runway" },
  description:
    "Stress-test treasury obligations and compare bounded liquidity plans on Hedera.",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Theme>{children}</Theme>
      </body>
    </html>
  );
}
