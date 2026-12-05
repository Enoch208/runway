import type {
  PlannerInput,
  PlannerResult,
  CandidateResult,
} from "../../../packages/domain/index.ts";
export {
  makeDemoInput,
  planTreasury,
} from "../../../packages/optimizer/index.ts";
export type { PlannerInput, PlannerResult, CandidateResult };

export function displayUnits(
  raw: string | bigint,
  decimals = 6,
  precision = 2,
  group = true,
): string {
  const value = BigInt(raw);
  const scale = 10n ** BigInt(decimals);
  const whole = value / scale;
  const fraction = (value % scale)
    .toString()
    .padStart(decimals, "0")
    .slice(0, precision)
    .replace(/0+$/, "");
  return (
    (group ? whole.toLocaleString("en-US") : whole.toString()) +
    (fraction ? "." + fraction : "")
  );
}

export function parseAmount(value: string, decimals = 6) {
  const [whole, fraction = ""] = value.split(".");
  if (!/^\d+(?:\.\d+)?$/.test(value) || fraction.length > decimals)
    throw new Error(
      `Enter a positive amount with up to ${decimals} decimal places.`,
    );
  return (
    BigInt(whole) * 10n ** BigInt(decimals) +
    BigInt(fraction.padEnd(decimals, "0"))
  ).toString();
}

export function dateLabel(value: string, time = false) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    ...(time ? ({ hour: "2-digit", minute: "2-digit" } as const) : {}),
    timeZone: "UTC",
  }).format(new Date(value));
}

export function openItems(input: PlannerInput) {
  return input.obligations
    .filter((o) => o.status !== "CANCELLED" && o.status !== "SETTLED")
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export function withinHorizon(input: PlannerInput) {
  return openItems(input).filter(
    (o) => Date.parse(o.dueAt) <= Date.parse(input.observedAt) + 72 * 3600000,
  );
}

export function decisionText(result: PlannerResult) {
  if (result.decision === "ESCALATE") return "Escalate to operator";
  if (result.decision === "NOOP") return "Hold current reserves";
  return "Swap HBAR for settlement";
}

export function worstScenario(result: CandidateResult, input: PlannerInput) {
  return result.scenarios
    .filter((s) => input.scenarios.find((x) => x.id === s.id)?.mandatory)
    .reduce(
      (worst, s) =>
        !worst || BigInt(s.worstShortfall) > BigInt(worst.worstShortfall)
          ? s
          : worst,
      undefined as CandidateResult["scenarios"][number] | undefined,
    );
}
