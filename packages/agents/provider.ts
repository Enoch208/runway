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
  Strategist: "You size HBAR-to-settlement swaps for a synthetic 72-hour treasury model. Consider deadlines, pool reserves, transaction costs and the routine limit. Suggest at most six positive integer tinybar input amounts to test in addition to the deterministic candidates. Return an empty list when holding is adequate. Return only a JSON object with keys amounts (array of decimal strings) and reason (one of DEADLINE_GAP, HOLD, COST). You cannot authorize trades.",
  Adversary: "Challenge the proposed treasury actions with a plausible unscheduled invoice. Choose a listed open obligation by zero-based index and a severity in basis points of its nominal amount (0 through 5000). Use zero if no additional challenge is justified. Return only a JSON object with keys obligationIndex (non-negative integer), extraBps (integer), and reason (one of LATE_INVOICE, CONCENTRATION, BASE_SUFFICIENT). The resulting synthetic stress is applied to every candidate. You cannot authorize trades."
};

export function configuredProvider(env = process.env): RoleProvider | null {
  const key = env.RUNWAY_MODEL_API_KEY;
  const model = env.RUNWAY_MODEL;
  if (!key || !model) return null;
  const url = new URL(env.RUNWAY_MODEL_ENDPOINT ?? "https://api.openai.com/v1/chat/completions");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid configured model endpoint");
  }
  return {
    model,
    async ask(role, context) {
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          model, max_completion_tokens: 600,
          response_format: { type: "json_object" },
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
