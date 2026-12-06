import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { formatUnits } from 'ethers';
import { parseEnv } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { reserveEvaluationProvider } from '../../../apps/api/evaluation-provider.ts';
import { hashJSON } from '../../evidence/hash.ts';
import { dedicatedAccount, dedicatedKey, reconcile, submitExactSwap } from './execute.ts';
import { Journal } from './journal.ts';
import { readSwapOutcome } from './swap-receipt.ts';
import { evaluateTestnetRehearsal } from './rehearsal-evaluation.ts';
import type { RehearsalArtifact } from './rehearsal-protocol.ts';
import { verifyRehearsalArtifact } from './rehearsal-replay.ts';
import { parseMandate, type TreasuryMandate } from './treasury-mandate.ts';
import { initTreasuryLedger, publishMessage } from './treasury-consensus.ts';
import { exactRequest, assertAssent, checkedIntent, checkCurrent, decisionMessage, executionMessage, validateTopic, type ExactRequest } from './treasury-swap.ts';

const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
const readMandate = (file: string) => parseMandate(JSON.parse(readFileSync(file, 'utf8')));
function localKey() {
  if (!process.env.RUNWAY_HEDERA_PRIVATE_KEY) {
    const file = process.env.RUNWAY_HEDERA_SIGNER_FILE || '.env.treasury-signer';
    const mode = statSync(file);
    if (!mode.isFile() || (mode.mode & 0o077) !== 0 || mode.uid !== process.getuid?.()) throw new Error('Keep the dedicated signer file owned by your user with mode 600.');
    const env = parseEnv(readFileSync(file, 'utf8'));
    process.env.RUNWAY_HEDERA_PRIVATE_KEY = env.RUNWAY_HEDERA_PRIVATE_KEY;
    process.env.RUNWAY_HEDERA_KEY_TYPE = env.RUNWAY_HEDERA_KEY_TYPE;
  }
  return dedicatedKey();
}
async function prompt(instruction: string, expected: string) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Approval requires your interactive terminal.');
  const io = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const typed = await io.question(instruction + '\n' + expected + '\n> ');
    if (typed !== expected) throw new Error('Canceled before signing.');
    return typed;
  } finally { io.close(); }
}

async function prepare(journal: Journal, m: TreasuryMandate) {
  if (m.paused || m.accountId !== dedicatedAccount()) throw new Error('Mandate paused or dedicated public account pin mismatch.');
  const prior = journal.invoiceAttempt(m.accountId,m.invoiceId);
  if (prior && prior.status !== 'FAILED') throw new Error('This invoice already has a swap attempt. Inspect its original transaction: ' + prior.transactionId);
  const generation = randomUUID();
  journal.db.prepare('INSERT INTO treasury_heads VALUES(?,?) ON CONFLICT(account) DO UPDATE SET digest=excluded.digest').run(m.accountId,generation);
  const result = await evaluateTestnetRehearsal({ accountId: m.accountId, deadline: 'operator', maxTradeTinybars: m.maxTradeTinybars },
    reserveEvaluationProvider, undefined, { mandate: m, spentBeforeTinybars: String(journal.rollingSpend(m.accountId)) });
  if (result.status !== 'READY') throw new Error('Treasury observations unavailable: ' + result.reasons.join(', '));
  const { artifact } = result;
  console.log('Agent decision at testnet block ' + artifact.final.quote.blockNumber);
  print({ roles: artifact.roles.traces.map(t => ({ role: t.role, status: t.status, summary: t.summary })),
    decision: artifact.augmented.decision, reason: artifact.augmented.reason, simulation: artifact.preflight.status });
  const request = exactRequest(artifact, m);
  journal.db.exec('BEGIN IMMEDIATE');
  try {
    journal.db.prepare('INSERT INTO treasury_decisions(digest,account,request,artifact) VALUES(?,?,?,?)')
      .run(request.digest,m.accountId,JSON.stringify(request),JSON.stringify(artifact));
    if (journal.db.prepare('UPDATE treasury_heads SET digest=? WHERE account=? AND digest=?').run(request.digest,m.accountId,generation).changes !== 1) throw new Error('A later planning request superseded this decision.');
    journal.db.exec('COMMIT');
  } catch (e) { journal.db.exec('ROLLBACK'); throw e; }
  print(request);
  const { swap } = request.terms;
  console.log([
    'Hedera TESTNET · SaucerSwap V1 · HBAR → test USDC',
    'Treasury ' + m.accountId + ' · recipient ' + swap.recipient + ' · router ' + swap.routerId,
    'Invoice ' + m.invoiceId + ': ' + formatUnits(m.invoiceUnits, 6) + ' test USDC due ' + m.dueAt,
    'Spend ' + formatUnits(swap.inputTinybars, 8) + ' test HBAR · receive at least ' + formatUnits(swap.minOutputUnits, 6) + ' test USDC',
    'Swap fee ceiling ' + formatUnits(swap.maxFeeTinybars, 8) + ' HBAR · HCS topic ' + m.topicId + ' · two fees capped at 0.1 HBAR each',
    'Expires ' + swap.expiresAt + ' · decision ' + request.digest,
  ].join('\n'));
  return { artifact, request };
}

function saved(journal: Journal, digest: string) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Use the full recorded decision digest.');
  const row = journal.db.prepare('SELECT * FROM treasury_decisions WHERE digest=? AND account=?').get(digest,dedicatedAccount());
  if (!row) throw new Error('No such local decision for this account.');
  const request: ExactRequest = JSON.parse(String(row.request));
  const artifact: RehearsalArtifact = JSON.parse(String(row.artifact));
  verifyRehearsalArtifact(artifact, request.terms.swap.replayDigest);
  if (hashJSON(request.terms) !== digest || request.digest !== digest || !artifact.mandate ||
      request.terms.swap.accountId !== dedicatedAccount() || hashJSON(artifact.mandate) !== hashJSON(request.terms.mandate)) throw new Error('Invalid local decision.');
  return { artifact, request, approved: row.approved === 1 };
}

async function complete(journal: Journal, request: ExactRequest, file: string, recover: boolean) {
  const { mandate } = request.terms;
  const attempt = journal.get(mandate.accountId,request.digest);
  if (!attempt || attempt.approvalDigest !== request.digest) throw new Error('There is no matching swap attempt. No swap was resubmitted.');
  let swap = await reconcile(journal, attempt);
  for (let i=0; i<6 && ['SUBMITTING','SDK_CONFIRMED'].includes(swap.status); i++) {
    await delay(1000);
    swap = await reconcile(journal, swap);
  }
  print({ swapStatus: swap.status, transactionId: swap.transactionId, explorer: 'https://hashscan.io/testnet/transaction/' + swap.mirrorId, evidence: swap.evidence });
  if (swap.status !== 'RECONCILED') throw new Error('Use status or finish with this decision digest to reconcile this original ID.');
  const anchor = await publishMessage(journal, request.digest,'decision',mandate.accountId,mandate.topicId,decisionMessage(request),null,() => {});
  const verified = await readSwapOutcome(swap);
  if (verified?.status !== 'RECONCILED' || Object.entries(verified.evidence).some(([k,v]) => swap.evidence[k] !== v)) throw new Error('Receipt could not be independently confirmed.');
  const payload = executionMessage(request,anchor,swap);
  const existing = journal.db.prepare("SELECT tx FROM treasury_messages WHERE digest=? AND kind='execution'").get(request.digest);
  const guard = () => {
    if (hashJSON(readMandate(file)) !== hashJSON(mandate) || process.env.RUNWAY_HEDERA_REVIEW_PAUSED && !['0','false'].includes(process.env.RUNWAY_HEDERA_REVIEW_PAUSED)) throw new Error('Evidence publication paused or mandate changed.');
  };
  if (!existing && recover) await prompt('The swap settled. Publish its execution receipt hash on the approved HCS topic (maximum 0.1 test HBAR)?', 'PUBLISH ' + request.digest);
  const key = existing ? null : localKey();
  if (key) await validateTopic(mandate.topicId,key.publicKey.toStringRaw());
  const record = await publishMessage(journal,request.digest,'execution',mandate.accountId,mandate.topicId,payload,key,guard);
  print({ status:'RECONCILED_AND_RECORDED', decisionDigest: request.digest, decisionAnchor: anchor, executionAnchor: record, explorer: swap.evidence.explorer });
}

async function run() {
  const [command, file, digest, ...extra] = process.argv.slice(2);
  if (!file || extra.length || !['check','run','status','finish'].includes(command) || (['status','finish'].includes(command) !== !!digest)) {
    throw new Error('Usage: treasury check|run <mandate.json> or treasury status|finish <mandate.json> <decision-digest>');
  }
  const m = readMandate(file);
  if (m.accountId !== dedicatedAccount()) throw new Error('Public account pin and mandate differ.');
  const journal = new Journal();
  try {
    initTreasuryLedger(journal);
    if (digest) {
      const { request, artifact, approved } = saved(journal,digest);
      if (command === 'finish') {
        if (!approved) throw new Error('This decision was never authorized.');
        return await complete(journal,request,file,true);
      }
      const attempt = journal.get(m.accountId,request.digest);
      print({ request, artifact, approved, swap: attempt?.approvalDigest === digest ? await reconcile(journal,attempt) : null,
        hcs: journal.db.prepare('SELECT kind,tx FROM treasury_messages WHERE digest=?').all(digest) });
      return;
    }
    const { artifact, request } = await prepare(journal,m);
    if (command === 'check') return;
    const guard = () => {
      checkCurrent(request,artifact,readMandate(file),journal);
      if (journal.db.prepare('SELECT digest FROM treasury_heads WHERE account=?').get(m.accountId)?.digest !== request.digest) throw new Error('A newer decision superseded this request.');
    };
    guard();
    const typed = await prompt('To authorize the displayed testnet swap and two HCS messages (up to 0.1 test HBAR each), paste the exact line below before expiry. An HCS fee can be charged even if the swap later stops.', 'APPROVE ' + request.digest);
    assertAssent(request,typed);
    guard();
    if (journal.db.prepare('UPDATE treasury_decisions SET approved=1 WHERE digest=? AND approved=0').run(request.digest).changes !== 1) throw new Error('Approval already consumed.');
    const key = localKey();
    await Promise.all([validateTopic(m.topicId,key.publicKey.toStringRaw()), checkedIntent(request,artifact,key.publicKey.toStringRaw(),0n)]);
    const anchor = await publishMessage(journal,request.digest,'decision',m.accountId,m.topicId,decisionMessage(request),key,guard);
    guard();
    const intent = await checkedIntent(request,artifact,key.publicKey.toStringRaw(),BigInt(anchor.feeTinybar));
    guard();
    await submitExactSwap(journal,intent,key,guard);
    await complete(journal,request,file,false);
  } finally { journal.db.close(); }
}
try { await run(); } catch (e) { console.error(e instanceof Error ? e.message : 'Treasury command failed'); process.exitCode = 1; }
