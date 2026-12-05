import { discover } from "../../../../../../../packages/agents/discovered-provider.ts";
import { DiscoveryError } from "../../../../../../../packages/agents/provider.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET() {
  const name = process.env.RUNWAY_ADVERSARY_ENS_NAME;
  if (!name)
    return Response.json(
      { status: "NOT_CONFIGURED", network: "Sepolia" },
      { headers },
    );
  try {
    const { identity } = await discover({
      name,
      origin: process.env.RUNWAY_ADVERSARY_HTTPS_ORIGIN ?? "",
    });
    return Response.json(
      { status: "RESOLVED", network: "Sepolia", identity },
      { headers },
    );
  } catch (err) {
    return Response.json(
      {
        status: "UNAVAILABLE",
        network: "Sepolia",
        name,
        error:
          err instanceof DiscoveryError
            ? err.message
            : "Agent discovery unavailable.",
      },
      { headers, status: err instanceof DiscoveryError ? err.httpStatus : 503 },
    );
  }
}
