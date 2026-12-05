import type { AdversaryProof } from "./adversary-protocol.ts";

export class DiscoveryError extends Error {
  code: "CONFIGURATION" | "RESOLUTION" | "ORIGIN" | "TRANSPORT" | "REPLY";
  httpStatus: number;
  constructor(code: DiscoveryError["code"], message: string, httpStatus = 503) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export type Role = "Strategist" | "Adversary";

export interface ModelReply {
  value: unknown;
  proof?: AdversaryProof;
  model: string;
}
export interface RoleProvider {
  model: string;
  ask(role: Role, context: object): Promise<ModelReply>;
}

const prompts: Record<Role, string> = {
  Strategist: "Propose HBAR swap sizes for a 72-hour treasury rehearsal. holdShortfall is denominated in settlement atomic units. To estimate the tinybars needed, multiply the shortfall by quote.reserveTinybars and divide by quote.reserveSettlement, allowing for fee and slippage. Compare this estimate to maxTradeTinybars. Every proposal must be within maxTradeTinybars, remainingDailyTinybars and available HBAR. Return up to six positive decimal-string tinybar amounts worth evaluating. When holding covers every deadline, or no size is permitted, return amounts: []. Return only a JSON object with keys amounts (array of decimal strings) and reason (one of DEADLINE_GAP, HOLD, COST). You cannot authorize trades.",
  Adversary: "Challenge the proposed treasury actions with a plausible unscheduled invoice. Choose a listed open obligation by zero-based index and a severity in basis points of its nominal amount (0 through 5000). Use zero if no additional challenge is justified. Return only a JSON object with keys obligationIndex (non-negative integer), extraBps (integer), and reason (one of LATE_INVOICE, CONCENTRATION, BASE_SUFFICIENT). The resulting synthetic stress is applied to every candidate. You cannot authorize trades."
};

// LM Studio constrains local generation with a JSON schema. The worker still validates every reply.
const localReplyFields = {
  Strategist: {
    amounts: { type: "array", items: { type: "string", pattern: "^[1-9][0-9]*$" }, maxItems: 6 },
    reason: { type: "string", enum: ["DEADLINE_GAP", "HOLD", "COST"] },
  },
  Adversary: {
    obligationIndex: { type: "integer", minimum: 0 },
    extraBps: { type: "integer", minimum: 0, maximum: 5000 },
    reason: { type: "string", enum: ["LATE_INVOICE", "CONCENTRATION", "BASE_SUFFICIENT"] },
  },
};

export function configuredProvider(env = process.env): RoleProvider | null {
  const key = env.RUNWAY_MODEL_API_KEY;
  const model = env.RUNWAY_MODEL;
  if (!model) return null;
  const url = new URL(env.RUNWAY_MODEL_ENDPOINT ?? "https://api.openai.com/v1/chat/completions");
  const local = url.protocol === "http:" && ["127.0.0.1", "[::1]"].includes(url.hostname);
  if ((!local && url.protocol !== "https:") || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid configured model endpoint");
  }
  if (!local && !key) return null;
  return {
    model,
    async ask(role, context) {
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(local ? 60_000 : 15_000),
        headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json" },
        body: JSON.stringify({
          model, max_completion_tokens: 600,
          response_format: local ? {
            type: "json_schema",
            json_schema: { name: role, strict: true, schema: {
              type: "object", properties: localReplyFields[role],
              required: Object.keys(localReplyFields[role]), additionalProperties: false,
            } },
          } : { type: "json_object" },
          messages: [
            { role: "system", content: prompts[role] },
            { role: "user", content: JSON.stringify(context) }
          ]
        })
      });
      if (!response.ok) throw new Error("Model service unavailable");
      const body = await response.json();
      const content = body.choices?.[0]?.message?.content;
      if (typeof content !== "string" || content.length > 6000) throw new SyntaxError("Invalid model output");
      return { value: JSON.parse(content), model: typeof body.model === "string" ? body.model : model };
    }
  };
}
