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
