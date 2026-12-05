import type { ReadOnlyPaymentTrace } from "./x402-evidence.ts";
import type { RoleTrace } from "../evidence/index.ts";
import { hashJSON } from "../evidence/hash.ts";
import { HORIZON_MS, units } from "../domain/index.ts";
import type { PlannerInput, PlannerResult, Scenario } from "../domain/index.ts";
import { planTreasury, planObservedRehearsal } from "../optimizer/index.ts";
import { DiscoveryError, type Role, type RoleProvider } from "./provider.ts";

const traceVersion = "roles-v1";
function record(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).sort().join(",") !== [...keys].sort().join(",")) throw new Error("Invalid response fields");
  return value as Record<string, unknown>;
}

async function runRole<T>(role: Role, provider: RoleProvider | null, context: object,
  parse: (value: unknown) => { value: T; summary: string }): Promise<{ trace: RoleTrace; value: T | null; reply: unknown }> {
  const start = performance.now();
  const trace: RoleTrace = {
    role, status: "UNAVAILABLE", model: provider?.model ?? null, version: traceVersion,
    summary: "Model unavailable. Using the deterministic scenario set.", latencyMs: 0,
    inputHash: hashJSON(context), outputHash: null
  };
  if (!provider) return { trace, value: null, reply: null };
  try {
    const reply = await provider.ask(role, context);
    trace.model = reply.model;
    trace.status = "INVALID";
    trace.outputHash = hashJSON(reply.value);
    const parsed = parse(reply.value);
    Object.assign(trace, { status: "OK", summary: parsed.summary });
    if (reply.proof) trace.ensProof = reply.proof;
    return { trace, value: parsed.value, reply: reply.value };
  } catch (err) {
    if (err instanceof DiscoveryError) {
      trace.model = null;
      trace.status = err.code === "REPLY" || err.code === "ORIGIN" ? "INVALID" : "UNAVAILABLE";
      trace.summary = err.message;
      return { trace, value: null, reply: null };
    }
    if (err instanceof SyntaxError) trace.status = "INVALID";
    trace.summary = trace.status === "INVALID" ? "Discarded invalid role output." : "Role call unavailable.";
    return { trace, value: null, reply: null };
  } finally {
    trace.latencyMs = Math.round(performance.now() - start);
  }
}

export function roleContext(input: PlannerInput, baseline: PlannerResult) {
  const now = Date.parse(input.observedAt);
  const obligations = input.obligations.filter(o =>
    o.status !== "SETTLED" && o.status !== "CANCELLED" && Date.parse(o.dueAt) <= now + HORIZON_MS
  ).map(({ amount, reserved, dueAt }) => ({ amount, reserved, dueAt }));
  // Only quantitative fields cross the provider boundary, including for untrusted HTTP input.
  return {
    mode: "SIMULATION", modelHorizonHours: 72, observedAt: input.observedAt,
    hbarTinybars: input.hbarTinybars, settlementFree: input.settlementFree, obligations,
    minSettlementReserve: input.policy.minSettlementReserve, maxTradeTinybars: input.policy.maxTradeTinybars,
    remainingDailyTinybars: (BigInt(input.policy.dailyLimitTinybars) - BigInt(input.policy.spentTodayTinybars)).toString(),
    quote: {
      reserveTinybars: input.quote.reserveTinybars, reserveSettlement: input.quote.reserveSettlement,
      gasTinybars: input.quote.gasTinybars, feeBps: input.quote.feeBps, slippageBps: input.quote.slippageBps
    },
    stresses: input.scenarios.map(({ extraPayment, extraDueAt, mandatory }) => ({ extraPayment, extraDueAt, mandatory })),
    holdShortfall: baseline.baseline.worstShortfall, deterministicChoice: baseline.decision
  };
}

export function parseProposal(input: PlannerInput, value: unknown) {
  const { amounts, reason } = record(value, ["amounts", "reason"]);
  if (typeof reason !== "string" || !["DEADLINE_GAP","HOLD","COST"].includes(reason) || !Array.isArray(amounts) || amounts.length > 6)
    throw new Error("Invalid proposal");
  const sizes = [...new Set(amounts.map(a => {
    const n = units(a, "proposed input");
    if (n === 0n || n > BigInt(input.policy.maxTradeTinybars) || n > BigInt(input.hbarTinybars))
      throw new Error("Proposed amount outside search bounds");
    return n.toString();
  }))];
  return { value: sizes, summary: `${reason} · proposed ${sizes.length} swap size(s).` };
}

export function parseChallenge(input: PlannerInput, obligations: ReturnType<typeof roleContext>['obligations'], value: unknown) {
  const now = Date.parse(input.observedAt);
  const { obligationIndex, extraBps, reason } = record(value, ["obligationIndex", "extraBps", "reason"]);
  if (typeof obligationIndex !== "number" || !Number.isSafeInteger(obligationIndex) || obligationIndex < 0 ||
      typeof extraBps !== "number" || !Number.isInteger(extraBps) || extraBps < 0 || extraBps > 5000 ||
      typeof reason !== "string" || !["LATE_INVOICE","CONCENTRATION","BASE_SUFFICIENT"].includes(reason)) throw new Error("Invalid challenge");
  if (extraBps === 0) return { value: null, summary: "Retained the existing stress cases." };
  const bill = obligations[obligationIndex];
  if (!bill || input.scenarios.length >= 100) throw new Error("Invalid stress case");
  const payment = ((BigInt(bill.amount) * BigInt(extraBps) + 9999n) / 10000n).toString();
  const id = "adversary-invoice-" + hashJSON([bill.dueAt, payment]).slice(0, 12);
  const extraDueAt = new Date(Math.max(now, Date.parse(bill.dueAt))).toISOString();
  if (input.scenarios.some(s => s.id === id || (s.mandatory && s.extraPayment === payment && Date.parse(s.extraDueAt) === Date.parse(extraDueAt))))
    return { value: null, summary: "The existing stress cases already include this invoice." };
  const scenario: Scenario = { id, label: "Adversary invoice stress", mandatory: true, extraPayment: payment, extraDueAt };
  return { value: scenario, summary: `${reason} · tested an extra invoice for ${extraBps / 100}% of obligation ${obligationIndex + 1}.` };
}

export function applyContributions(
  input: PlannerInput, baseline: PlannerResult, sizes: string[], scenario: Scenario | null, plan: typeof planTreasury,
) {
  const evaluatedInput = scenario ? { ...input, scenarios: [...input.scenarios, scenario] } : input;
  const result = sizes.length || scenario ? plan(evaluatedInput, sizes) : baseline;
  const known = new Set(baseline.alternatives.map(c => c.inputTinybars));
  const evaluated = new Set(result.alternatives.map(c => c.inputTinybars));
  return {
    result, evaluatedInput, candidateInputsTinybars: sizes,
    contribution: {
      additionalCandidates: sizes.filter(size => !known.has(size) && evaluated.has(size)).length,
      additionalScenarios: scenario ? 1 : 0,
    },
  };
}

async function evaluateRoles(
  input: PlannerInput, provider: RoleProvider | null, plan: typeof planTreasury,
  inspectRiskPayment?: () => Promise<ReadOnlyPaymentTrace | undefined>,
) {
  const baseline = plan(input);
  const context = roleContext(input, baseline);
  const proposal = await runRole("Strategist", provider, context, value => parseProposal(input, value));
  const sizes = proposal.value ?? [];
  const riskPayment = await inspectRiskPayment?.();
  const challenge = await runRole("Adversary", provider, { ...context, strategistAmounts: sizes },
    value => parseChallenge(input, context.obligations, value));
  const traces = [proposal.trace, challenge.trace];
  return {
    status: traces.every(t => t.status === "OK") ? "AI_EVALUATED" as const : "DEGRADED" as const,
    mode: "SIMULATION" as const, traces,
    replies: { strategist: proposal.reply, adversary: challenge.reply },
    ...(riskPayment ? { riskPayment } : {}),
    ...applyContributions(input, baseline, sizes, challenge.value, plan),
  };
}

export function evaluateObservedRoles(input: PlannerInput, provider: RoleProvider | null) {
  return evaluateRoles(input, provider, planObservedRehearsal);
}

export async function evaluateSimulation(
  input: PlannerInput, provider: RoleProvider | null,
  inspectRiskPayment?: () => Promise<ReadOnlyPaymentTrace | undefined>,
) {
  const { replies, ...analysis } = await evaluateRoles(input, provider, planTreasury, inspectRiskPayment);
  return analysis;
}
