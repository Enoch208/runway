import { canonicalSource } from "../../../../../../../packages/agents/risk-pack.ts";
import { createRiskPaymentRequired } from "../../../../../../../packages/payments/index.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "no-store" };

// Only the configured public URL appears in the offer. Proxy and Host headers are untrusted.
export async function GET(request: Request) {
  if (
    request.headers.has("payment-signature") ||
    request.headers.has("x-payment")
  ) {
    return Response.json(
      { error: "Settlement is disabled while Hedera is read-only." },
      { status: 503, headers },
    );
  }
  try {
    const resource = canonicalSource(
      process.env.RUNWAY_X402_PUBLIC_RESOURCE_URL ?? "",
    ).href;
    const challenge = await createRiskPaymentRequired(resource);
    return Response.json(
      {
        mode: "READ_ONLY",
        message:
          "These are payment terms for a synthetic invoice-stress pack. Purchasing is paused.",
      },
      {
        status: 402,
        headers: { ...headers, "payment-required": challenge },
      },
    );
  } catch {
    return Response.json(
      { error: "Verified Hedera testnet payment terms are unavailable." },
      { status: 503, headers },
    );
  }
}
