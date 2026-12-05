import { configuredProvider } from "../../../../../../../packages/agents/provider.ts";
import {
  parseServiceRequest,
  signRoleReply,
  serviceSigner,
} from "../../../../../../../packages/agents/adversary-protocol.ts";
import { readSmallJson } from "../../../../../../api/request.ts";
import { reserveModelEvaluation } from "../../../../../../api/model-budget.ts";

export const runtime = "nodejs";
const headers = { "cache-control": "no-store", link: '</api/agents/adversary/identity>; rel="describedby"' };
let active = 0;

export async function POST(request: Request) {
  const key = process.env.RUNWAY_ADVERSARY_MESSAGE_KEY;
  const name = process.env.RUNWAY_ADVERSARY_ENS_NAME;
  const endpoint = process.env.RUNWAY_ADVERSARY_SERVICE_URL;
  if (!key || !name || !endpoint)
    return Response.json(
      { error: "Adversary service unconfigured." },
      { status: 503, headers },
    );
  if (active >= 2)
    return Response.json(
      { error: "Adversary busy." },
      { status: 429, headers },
    );
  active++;
  try {
    let req;
    try {
      req = parseServiceRequest(await readSmallJson(request), {
        name,
        endpoint,
      });
    } catch {
      return Response.json(
        { error: "Invalid or expired simulation challenge." },
        { status: 400, headers },
      );
    }
    const provider = configuredProvider();
    if (!provider)
      return Response.json(
        { error: "Adversary model unavailable." },
        { status: 503, headers },
      );
    const signer = serviceSigner(key);
    if (!reserveModelEvaluation())
      return Response.json(
        { error: "Model quota exhausted." },
        { status: 429, headers },
      );
    return Response.json(await signRoleReply(req, provider, signer), {
      headers,
    });
  } catch {
    return Response.json(
      { error: "Adversary could not produce a signed reply." },
      { status: 503, headers },
    );
  } finally {
    active--;
  }
}
