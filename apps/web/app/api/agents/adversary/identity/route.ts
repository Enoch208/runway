import { readAdversaryIdentity } from "../../../../../../../packages/identity/report.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "cache-control": "no-store" };
  try {
    const report = await readAdversaryIdentity();
    return Response.json(report, { status: report.binding.status === "UNAVAILABLE" ? 503 : 200, headers });
  } catch {
    return Response.json({ error: "The configured Adversary identity is unavailable." }, { status: 503, headers });
  }
}
