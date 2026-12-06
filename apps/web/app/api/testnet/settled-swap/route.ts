import { readSettledSwap } from "@/lib/settled-swap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(readSettledSwap(), { headers: { "Cache-Control": "no-store" } });
}
