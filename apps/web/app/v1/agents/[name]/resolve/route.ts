import { resolveIdentity } from "../../../../../../../packages/agents/discovered-provider.ts";
import { DiscoveryError } from "../../../../../../../packages/agents/provider.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "no-store" };

/** Public lookup reads Sepolia records. Only an evaluation can attest a service's signature. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ name: string }> },
) {
  const { name } = await context.params;
  try {
    const identity = await resolveIdentity(name);
    return Response.json(
      {
        status: "RESOLVED",
        verification: "RECORDS_ONLY",
        network: "Sepolia",
        identity,
      },
      { headers },
    );
  } catch (err) {
    return Response.json(
      {
        status: "UNAVAILABLE",
        network: "Sepolia",
        error:
          err instanceof DiscoveryError
            ? err.message
            : "Agent discovery unavailable.",
      },
      { headers, status: err instanceof DiscoveryError ? err.httpStatus : 503 },
    );
  }
}
