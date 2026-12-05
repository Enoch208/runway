"use client";
import { BottomBlur } from "@/components/BottomBlur";
import { BuiltOnTicker } from "@/components/landing/BuiltOnTicker";
import { Capabilities } from "@/components/landing/Capabilities";
import { Footer } from "@/components/landing/Footer";
import { Hero } from "@/components/landing/Hero";
import { LandingNav } from "@/components/landing/LandingNav";
import { ProductTabs } from "@/components/landing/ProductTabs";
import { Proof } from "@/components/landing/Proof";
import { Safety } from "@/components/landing/Safety";
import { SignatureMoment } from "@/components/landing/SignatureMoment";
import { DemoProvider } from "@/components/landing/StartDemoButton";
import { TryIt } from "@/components/landing/TryIt";

export default function Page() {
  return (
    <DemoProvider>
      <div
        id="top"
        className="min-h-dvh overflow-x-clip bg-background text-foreground"
      >
        <LandingNav />
        <main>
          <Hero />
          <BuiltOnTicker />
          <Capabilities />
          <SignatureMoment />
          <ProductTabs />
          <Proof />
          <Safety />
          <TryIt />
        </main>
        <Footer />
        <BottomBlur />
      </div>
    </DemoProvider>
  );
}
