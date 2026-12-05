import { readTestnetQuote } from './quote.ts';

async function run(args: string[]) {
  const [command = 'quote', ...rest] = args;
  if (command === 'quote' && rest.length <= 1) return readTestnetQuote(rest[0]);
  if (command === 'snapshot' && rest.length === 1) {
    const { readTestnetSnapshot } = await import('./snapshot.ts');
    return readTestnetSnapshot(rest[0]);
  }
  if ((command === 'execute' && rest.length === 3) || (command === 'reconcile' && rest.length === 1)) {
    const { dedicatedAccount, execute, checkRequestId, reconcile } = await import('./execute.ts');
    const { Journal } = await import('./journal.ts');
    checkRequestId(rest[0]);
    const account = dedicatedAccount();
    const journal = new Journal();
    try {
      if (command === 'execute') return await execute(journal,account,rest[0],rest[1],rest[2]);
      const attempt = journal.get(account,rest[0]);
      if (!attempt) throw new Error('No local request with that ID for this treasury');
      return await reconcile(journal,attempt);
    } finally { journal.db.close(); }
  }
  throw new Error('Usage: swap quote [inputTinybar] | snapshot <public-account-id> | execute <requestId> <inputTinybar> <minOutputUnits> | reconcile <requestId>');
}

try {
  const result = await run(process.argv.slice(2));
  console.log(JSON.stringify(result,null,2));
  if ('status' in result && result.status !== 'RECONCILED') process.exitCode = 2;
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Swap command failed');
  process.exitCode = 1;
}
