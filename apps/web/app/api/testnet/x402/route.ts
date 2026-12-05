import { readTestnetFeePayer } from "../../../../../../packages/payments/index.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "no-store" };

export async function GET() {
  try {
    const feePayer = await readTestnetFeePayer();
    return Response.json(
      {
        network: "hedera:testnet",
        scheme: "exact",
        x402Version: 2,
        feePayer,
        observedAt: new Date().toISOString(),
      },
      { headers },
    );
  } catch {
    return Response.json(
      { error: "The exact Hedera testnet capability could not be verified." },
      { status: 503, headers },
    );
  }
}
