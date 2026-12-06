import { readFile } from 'node:fs/promises';
import { LocalReviewStore } from './approval-store.ts';

const [command, filename, ...args] = process.argv.slice(2);
try {
  if (!filename || !(command === 'prepare' && args.length === 0 || command === 'acknowledge' && args.length === 2)) {
    throw new Error('Usage: prepare <replay.json> | acknowledge <replay.json> <review-digest> <nonce>');
  }
  const artifact: unknown = JSON.parse(await readFile(filename, 'utf8'));
  const store = new LocalReviewStore();
  try {
    const result = command === 'prepare' ? store.prepare(artifact) : store.acknowledge(artifact, args[0], args[1]);
    console.log(JSON.stringify(result, null, 2));
    if (result.status === 'BLOCKED') process.exitCode = 2;
  } finally {
    store.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Local review failed');
  process.exitCode = 1;
}
