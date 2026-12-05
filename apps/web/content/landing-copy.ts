import { makeDemoInput, planTreasury, displayUnits } from "@/lib/treasury";
const demo = makeDemoInput();
const plan = planTreasury(demo);
export const CLIPS_URL: string | null = null;
export const NAV = {
  links: [
    { label: "Product", href: "#product" },
    { label: "Safety", href: "#safety" },
    { label: "Proof", href: "#proof" },
  ],
  secondary: { label: "How it works", href: "#how" },
  primary: "Start the demo",
  primaryShort: "Start demo",
};
export const HERO = {
  eyebrow: "Treasury planning on Hedera",
  title: ["Fund what’s next.", "Keep cash ready."],
  subtitle: [
    "Runway stress-tests upcoming payments, compares liquidity plans",
    "and shows how much your treasury can cover at each deadline.",
  ],
  primary: "Start the demo",
  secondaryVideo: "Watch the demo",
  secondaryTour: "See how it works",
};
export const BUILT_ON = {
  label: "Built with",
  items: [
    "Hedera Testnet",
    "SaucerSwap",
    "TypeScript",
    "Next.js",
    "React",
    "SHA-256",
  ],
};
export const CAPABILITIES = {
  eyebrow: "What Runway handles",
  title: ["One treasury.", "Five decisions."],
  subtitle:
    "Follow the obligation from the first deadline to a replayable decision.",
  cards: {
    notice: {
      title: "Schedule a payment",
      body: "Give each obligation an amount, a settlement currency and a deadline.",
    },
    risk: {
      title: "Find the shortfall",
      body: "See how much spendable cash remains after earlier payments and earmarked reserves.",
    },
    plans: {
      title: "Compare the alternatives",
      body: "Compare holding cash with bounded swaps using the same stress cases.",
    },
    together: {
      title: "Challenge the assumptions",
      body: "Add an urgent invoice or change a spending limit. The planner evaluates the new inputs.",
    },
    stale: {
      title: "Inspect the evidence",
      body: "Export the exact inputs, decision and digest for independent replay.",
    },
  },
};
export const SIGNATURE = {
  quote:
    "The same treasury can cover contributor payroll and still fall short when a second invoice arrives. A stricter spending cap changes which actions are feasible.",
  who: "An emergency invoice",
  role: "72-hour synthetic scenario",
  chip: "Funding gap",
  stats: [
    {
      value: displayUnits(plan.baseline.worstShortfall),
      label: "Worst shortfall before action",
    },
    {
      value: plan.selected ? displayUnits(plan.selected.worstShortfall) : "—",
      label: "Selected plan shortfall",
    },
    { value: String(plan.candidateCount), label: "Plans compared" },
  ],
  source: "Computed from the synthetic treasury fixture · settlement units",
};
export const PRODUCT = {
  eyebrow: "The product",
  title: ["One workspace for", "each treasury decision."],
  subtitle: "Explore the inputs, alternatives and evidence.",
  cta: "Open in the demo",
};
export const PROOF_COPY = {
  eyebrow: "Proof",
  title: ["Replay the decision.", "Inspect the inputs."],
  subtitle:
    "Each part of the simulation has a traceable source in the repository.",
};
export const STATS = [
  { label: "Scheduled obligations", value: String(demo.obligations.length) },
  { label: "Test units available", value: displayUnits(demo.settlementFree) },
  { label: "Candidates evaluated", value: String(plan.candidateCount) },
  { label: "Hours modeled", value: "72" },
];
export const SAFETY = {
  eyebrow: "Safety",
  title: ["Bound every swap.", "Keep the choice visible."],
  switch: { label: "Compare planner inputs", ui: "Treasury", agent: "Policy" },
  calls: { ui: "settlementFree", agent: "maxTradeTinybars" },
  cards: [
    {
      title: "Cash coverage",
      body: "Each deadline has its own payment currency and remaining cash balance.",
      items: [
        "Dated obligations",
        "Earmarked reserves",
        "Arrears carried forward",
      ],
    },
    {
      title: "Spending limits",
      chip: "Policy",
      body: "Hard limits can turn a feasible swap into an escalation.",
      items: [
        "Per-trade cap",
        "Daily spending allowance",
        "Minimum gas reserve",
      ],
      cta: "Try a smaller cap",
    },
    {
      title: "Decision replay",
      body: "A local decision bundle records how the modeled choice was reached.",
      items: [
        "Synthetic data labeled",
        "Ranked alternatives included",
        "SHA-256 digest",
      ],
    },
  ],
  trust: [
    "Synthetic treasury inputs",
    "Read-only testnet quotes",
    "No signing in the web demo",
  ],
} as const;
export const TRY_IT = {
  eyebrow: "Try it now",
  title: ["Change a deadline.", "Compare the plans."],
  body: "Start with a synthetic treasury and two dated obligations. Edit payments, change policy and replay the result.",
  primary: "Start the demo",
  secondary: "See how it works",
};
export const FOOTER = {
  tagline: "Fund the next payment. Plan for what follows.",
  note: "Synthetic treasury and obligations. The workspace labels separate live testnet reads.",
  built: "Built for ETHGlobal Agentic Markets 2026.",
  columns: [
    {
      title: "Product",
      links: [
        { label: "How it works", href: "#how" },
        { label: "The product", href: "#product" },
        { label: "Safety", href: "#safety" },
      ],
    },
    {
      title: "Evidence",
      links: [
        { label: "Proof", href: "#proof" },
        { label: "The scenario", href: "#signature" },
        { label: "Try it", href: "#try" },
      ],
    },
    {
      title: "Resources",
      links: [
        { label: "Hedera docs", href: "https://docs.hedera.com" },
        {
          label: "The hackathon",
          href: "https://ethglobal.com/events/agenticmarkets",
        },
      ],
    },
  ],
};
