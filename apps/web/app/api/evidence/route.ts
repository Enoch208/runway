import { readSmallJson } from "../../../../api/request.ts";
import { createBundle } from "../../../../../packages/evidence/index.ts";
import { previewDecisionCommitment } from "../../../../../packages/evidence/hcs.ts";
import type { PlannerInput } from "../../../../../packages/domain/index.ts";

export async function POST(request: Request) {
  try {
    const { input, includeHcsPreview } = (await readSmallJson(request)) as {
      input: PlannerInput; includeHcsPreview?: boolean;
    };
    if (
      !Array.isArray(input?.scenarios) ||
      input.scenarios.length > 12 ||
      !Array.isArray(input.obligations) ||
      input.obligations.length > 12
    ) {
      return Response.json(
        {
          error:
            "A public simulation supports up to 12 obligations and 12 scenarios.",
        },
        { status: 400 },
      );
    }
    const bundle = createBundle(input);
    const result = includeHcsPreview === true ? { bundle, hcs: previewDecisionCommitment(bundle) } : bundle;
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "Unable to build evidence from these simulation inputs." },
      { status: 400 },
    );
  }
}
