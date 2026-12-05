export const dynamic = "force-dynamic";

/** Team-operated synthetic source for the governed registry demo. */
export function GET() {
  const issued = Date.now();
  return Response.json(
    {
      schema: "runway.invoice-stress.v1",
      classification: "SYNTHETIC",
      observedAt: new Date(issued).toISOString(),
      expiresAt: new Date(issued + 5 * 60_000).toISOString(),
      invoiceStressBps: 2500,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
