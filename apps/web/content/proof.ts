export const PROOF = [
  {
    title: "Dated liquidity",
    statement: "Cash moves through each obligation deadline in order.",
    source: "packages/simulator/index.ts",
  },
  {
    title: "Policy checks",
    statement:
      "Swaps must fit the trade cap, remaining daily allowance and minimum gas reserve.",
    source: "packages/simulator/index.ts",
  },
  {
    title: "Fixed-point amounts",
    statement:
      "The engine uses integer token quantities throughout its calculations.",
    source: "packages/domain/index.ts",
  },
  {
    title: "Alternative plans",
    statement:
      "Holding cash and candidate swap sizes face the same mandatory scenarios.",
    source: "packages/optimizer/index.ts",
  },
  {
    title: "Reproducible replay",
    statement:
      "The local bundle contains the inputs and candidate proposals needed to repeat the decision.",
    source: "packages/evidence/index.ts",
  },
  {
    title: "Escalation",
    statement:
      "If none of the evaluated plans fits the constraints, the planner escalates.",
    source: "packages/optimizer/index.ts",
  },
];
