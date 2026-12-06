import { reserveEvaluationProvider } from '../../../../../api/evaluation-provider.ts';
import { readSmallJson } from '../../../../../api/request.ts';
import { prepareApprovalReview } from '../../../../../../packages/hedera/src/approval-review.ts';
import { parseRehearsalRequest } from '../../../../../../packages/hedera/src/rehearsal-decision.ts';
import { evaluateTestnetRehearsal } from '../../../../../../packages/hedera/src/rehearsal-evaluation.ts';
import { readTestnetRehearsal } from '../../../../../../packages/hedera/src/rehearsal.ts';
import { isTestnetAccountId } from '../../../../../../packages/hedera/src/snapshot.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const accountId = query.get('accountId');
  const headers = { 'cache-control': 'no-store' };
  if (query.size !== 1 || !isTestnetAccountId(accountId)) {
    return Response.json({ status: 'INVALID_REQUEST', error: 'Supply one numeric testnet accountId, such as 0.0.1293.' }, { status: 400, headers });
  }
  const result = await readTestnetRehearsal(accountId);
  return Response.json(result, { status: result.status === 'READY' ? 200 : 503, headers });
}

let active = 0;

export async function POST(request: Request) {
  const headers = { 'cache-control': 'no-store' };
  if (active >= 2) return Response.json({ status: 'UNAVAILABLE', reasons: ['EVALUATOR_BUSY'], executionAuthority: false }, { status: 429, headers });
  active++;
  try {
    let input;
    try {
      if (new URL(request.url).search) throw new Error('Unexpected query');
      input = parseRehearsalRequest(await readSmallJson(request, 1024));
    } catch {
      return Response.json({ status: 'INVALID_REQUEST', error: 'Supply a numeric accountId, tomorrow or nextWeek deadline, and optional maxTradeTinybars from "0" to "10000000".' }, { status: 400, headers });
    }
    const result = await evaluateTestnetRehearsal(input, reserveEvaluationProvider);
    if (result.status !== 'READY') return Response.json(result, { status: 503, headers });
    return Response.json({ ...result, approvalReview: prepareApprovalReview(result.artifact) }, { headers });
  } finally {
    active--;
  }
}
