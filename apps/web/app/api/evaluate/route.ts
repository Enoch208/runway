import { discoveredProvider } from "../../../../../packages/agents/discovered-provider.ts";
import { applyRiskSource } from "../../../../../packages/agents/risk-source.ts";
import { configuredProvider } from "../../../../../packages/agents/provider.ts";
import { evaluateSimulation } from "../../../../../packages/agents/evaluate.ts";
import { validateInput, type PlannerInput } from "../../../../../packages/domain/index.ts";
import { createBundle } from "../../../../../packages/evidence/index.ts";
import { reserveModelEvaluation } from "../../../../api/model-budget.ts";
import { readSmallJson } from "../../../../api/request.ts";

export const runtime = "nodejs";
let active = 0;

export async function POST(request: Request) {
  if (active >= 2) return Response.json({ error: "Evaluator busy. Try again shortly." }, { status: 429 });
  active++;
  try {
    let input: PlannerInput;
    try {
      const body = await readSmallJson(request) as { input?: PlannerInput };
      if (!body?.input || !Array.isArray(body.input.obligations) || body.input.obligations.length > 12 ||
          !Array.isArray(body.input.scenarios) || body.input.scenarios.length > 12) throw new Error("Invalid public simulation");
      input = body.input;
      validateInput(input);
    } catch {
      return Response.json({ error: "Supply a valid simulation with up to 12 obligations and 12 stress cases." }, { status: 400 });
    }
    let provider = null;
    try {
      const local = configuredProvider();
      const name = process.env.RUNWAY_ADVERSARY_ENS_NAME;
      const configured = name
        ? discoveredProvider({ name, origin: process.env.RUNWAY_ADVERSARY_HTTPS_ORIGIN ?? "" }, local)
        : local;
      if (configured && reserveModelEvaluation()) provider = configured;
    } catch {
      // Closed budget storage or invalid configuration disables paid calls.
    }
    const source = await applyRiskSource(input, process.env.RUNWAY_RISK_SOURCE_URL);
    const analysis = await evaluateSimulation(source.input, provider);
    const bundle = createBundle(analysis.evaluatedInput, analysis.candidateInputsTinybars, analysis.traces, source.trace);
    return Response.json({ ...analysis, bundle }, { headers: { "cache-control": "no-store" } });
  } finally {
    active--;
  }
}
