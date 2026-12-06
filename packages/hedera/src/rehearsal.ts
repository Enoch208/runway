import { HORIZON_MS, type PlannerInput, type PlannerResult } from '../../domain/index.ts';
import { planObservedRehearsal } from '../../optimizer/index.ts';
import { expectedSwapOutput } from '../../simulator/index.ts';
import {
  checkFresh, MAX_INPUT, minimumTestnetOutput, MirrorError, QUOTE_TTL, readTestnetQuote, routerOutputAtBlock, SLIPPAGE_BPS, type TestnetQuote,
} from './quote.ts';
import { isTestnetAccountId, readTestnetSnapshot, type TestnetSnapshot } from './snapshot.ts';

export interface RehearsalComparison {
  dueAt: string;
  decision: PlannerResult['decision'];
  reason: string;
  reasonCodes: string[];
  /** Amounts in atomic units, zero for a hold, null on escalation. */
  inputTinybars: string | null;
  /** Proposed minimum with the testnet reader's slippage limit. */
  minOutputUnits: string | null;
  /** The simulator rounds proceeds down when testing coverage. */
  modeledMinOutputUnits: string | null;
  /** Direct SaucerSwap output for the selected size before the modeled slippage haircut. */
  routerExpectedOutputUnits: string | null;
  baselineShortfallUnits: string;
}

interface RehearsalBase {
  kind: 'READ_ONLY_REHEARSAL';
  network: 'hedera:testnet';
  accountId: string;
  executionAuthority: false;
}

export interface ReadyRehearsal extends RehearsalBase {
  status: 'READY';
  snapshot: TestnetSnapshot;
  quote: TestnetQuote;
  invoice: { classification: 'ILLUSTRATIVE'; label: string; amountUnits: string; sizing: string };
  assumptions: {
    horizonHours: number; gasTinybars: string; poolFeeBps: number; slippageBps: number;
    policy: PlannerInput['policy']; description: string;
  };
  engineVersion: string;
  nextWeek: RehearsalComparison;
  tomorrow: RehearsalComparison;
}

export interface UnavailableRehearsal extends RehearsalBase {
  status: 'UNAVAILABLE';
  reasons: string[];
  snapshot: TestnetSnapshot | null;
  quote: TestnetQuote | null;
}

export type TestnetRehearsal = ReadyRehearsal | UnavailableRehearsal;

const dayMs = 24 * 60 * 60 * 1000;
export const REHEARSAL_MAX_FEE_TINYBARS = '200000000'; // Illustrative 2 HBAR fee allowance, denominated in tinybars.
const poolFeeBps = 30;
export const rehearsalPolicy: PlannerInput['policy'] = Object.freeze({
  version: 'testnet-rehearsal-v1', paused: false, maxTradeTinybars: MAX_INPUT.toString(),
  dailyLimitTinybars: '100000000', spentTodayTinybars: '0', minGasTinybars: '100000000',
  minSettlementReserve: '0', maxSlippageBps: Number(SLIPPAGE_BPS), quoteMaxAgeMs: QUOTE_TTL,
  horizonYieldBps: 0, optionalPenaltyBps: 0,
});

export function illustrativeInvoice(snapshot: TestnetSnapshot, quote: TestnetQuote): ReadyRehearsal['invoice'] {
  // Scale a hypothetical bill to the public account, leaving half the reference quote to raise.
  const gap = (BigInt(quote.minOutputUnits) + 1n) / 2n;
  return {
    classification: 'ILLUSTRATIVE', label: 'Illustrative supplier invoice',
    amountUnits: (BigInt(snapshot.settlement.balanceUnits!) + gap).toString(),
    sizing: 'The example adds half the minimum output for 0.1 HBAR to the observed test USDC balance, rounding up to the nearest 0.000001 test USDC.',
  };
}

type ProjectedInvoice = Omit<ReadyRehearsal['invoice'], 'classification'> & { classification: 'ILLUSTRATIVE' | 'OPERATOR_SUPPLIED' };

export function projection(snapshot: TestnetSnapshot, quote: TestnetQuote, invoice: ProjectedInvoice, dueAt: string, policy = rehearsalPolicy): PlannerInput {
  return {
    mode: 'SIMULATION', observedAt: quote.observedAt,
    provenance: {
      classification: 'TESTNET_REHEARSAL', seed: 0,
      source: 'Hedera testnet block ' + quote.blockNumber + ', account ' + snapshot.accountId + (invoice.classification === 'ILLUSTRATIVE' ? ', illustrative invoice and policy' : ', operator-supplied invoice and policy'),
    },
    hbarTinybars: snapshot.native.balanceTinybar!, settlementFree: snapshot.settlement.balanceUnits!,
    quote: {
      observedAt: quote.observedAt, reserveTinybars: quote.poolReserveTinybar, reserveSettlement: quote.poolReserveTokenUnits,
      feeBps: poolFeeBps, slippageBps: Number(SLIPPAGE_BPS), gasTinybars: REHEARSAL_MAX_FEE_TINYBARS,
    },
    policy, obligations: [{ id: 'invoice', label: invoice.label, amount: invoice.amountUnits, reserved: '0', dueAt }],
    scenarios: [{ id: 'scheduled', label: invoice.classification === 'ILLUSTRATIVE' ? 'Illustrative invoice only' : 'Operator invoice', mandatory: true, extraPayment: '0', extraDueAt: quote.observedAt }],
  };
}

function comparison(plan: PlannerResult, dueAt: string, inHorizon: boolean, routerOutput: bigint | null): RehearsalComparison {
  const shortfall = plan.baseline.worstShortfall;
  let reason = plan.reason;
  let reasonCodes = plan.baseline.reasons;
  if (!inHorizon && plan.decision === 'NOOP') {
    reason = 'The invoice is due after the 72-hour planning horizon. There is no payment to fund inside this window.';
    reasonCodes = ['OUTSIDE_HORIZON'];
  } else if (plan.decision === 'ESCALATE') {
    // Report the limits on the smallest candidate that would otherwise cover the gap.
    const covering = plan.alternatives.filter(a => BigInt(a.minOutput) >= BigInt(shortfall))
      .reduce<PlannerResult['selected']>((best, a) => !best || BigInt(a.inputTinybars) < BigInt(best.inputTinybars) ? a : best, null);
    reasonCodes = [...new Set([...reasonCodes, ...(covering?.policyReasons ?? [])])];
  }
  return {
    dueAt, decision: plan.decision, reason, reasonCodes, baselineShortfallUnits: shortfall,
    inputTinybars: plan.selected?.inputTinybars ?? null, modeledMinOutputUnits: plan.selected?.minOutput ?? null,
    minOutputUnits: routerOutput === null ? plan.selected?.minOutput ?? null : minimumTestnetOutput(routerOutput).toString(),
    routerExpectedOutputUnits: routerOutput?.toString() ?? null,
  };
}

export function snapshotIssues(snapshot: TestnetSnapshot) {
  const reasons = new Set<string>();
  if (snapshot.accountStatus !== 'ACTIVE') reasons.add('ACCOUNT_' + snapshot.accountStatus);
  const { native, settlement, blockSource } = snapshot;
  if (native.balanceTinybar === null) reasons.add(native.source.reason ?? 'HBAR_BALANCE_UNAVAILABLE');
  if (settlement.balanceUnits === null) reasons.add(settlement.source.reason ?? 'SETTLEMENT_BALANCE_UNAVAILABLE');
  if (settlement.association === 'ASSOCIATED') {
    if (!['UNFROZEN', 'NOT_APPLICABLE'].includes(settlement.freezeStatus ?? '') ||
        !['GRANTED', 'NOT_APPLICABLE'].includes(settlement.kycStatus ?? '')) reasons.add('TOKEN_USE_RESTRICTED_OR_UNKNOWN');
  } else {
    reasons.add(settlement.association === 'NOT_ASSOCIATED' ? 'TOKEN_NOT_ASSOCIATED' : 'ASSOCIATION_UNAVAILABLE');
  }
  for (const source of [blockSource, native.source, settlement.source]) {
    if (source.freshness === 'STALE' || source.freshness === 'CLOCK_SKEW') reasons.add(source.freshness);
    if (!source.reason && source.freshness === 'UNKNOWN') reasons.add('OBSERVATION_TIME_UNKNOWN');
    if (source.observedAt && (source.consensusTimestamp !== blockSource.consensusTimestamp || source.observedAt !== blockSource.observedAt)) {
      reasons.add('BLOCK_MISMATCH');
    }
  }
  return reasons;
}

const readers = { snapshot: readTestnetSnapshot, quote: readTestnetQuote, output: routerOutputAtBlock };

function quoteFailure(error: unknown) {
  return error instanceof MirrorError ? 'QUOTE_MIRROR_HTTP_' + error.status :
    error instanceof Error && ['QUOTE_EXPIRED', 'INSUFFICIENT_LIQUIDITY'].includes(error.message) ? error.message : 'QUOTE_OR_MODEL_UNAVAILABLE';
}

export async function readRehearsalObservations(accountId: string, read = readers) {
  if (!isTestnetAccountId(accountId)) throw new Error('Use a numeric Hedera testnet account ID.');
  const base = { kind: 'READ_ONLY_REHEARSAL', network: 'hedera:testnet', executionAuthority: false, accountId } as const;
  let snapshot: TestnetSnapshot | null = null;
  let quote: TestnetQuote | null = null;
  const unavailable = (reasons: Iterable<string>): UnavailableRehearsal =>
    ({ ...base, status: 'UNAVAILABLE', reasons: [...reasons], snapshot, quote });
  try {
    snapshot = await read.snapshot(accountId);
  } catch {
    return unavailable(['SNAPSHOT_UNAVAILABLE']);
  }
  const issues = snapshotIssues(snapshot);
  const { blockNumber, blockHash, blockSource } = snapshot;
  if (blockNumber === null || !Number.isSafeInteger(blockNumber) || blockNumber < 0 || !blockHash || !blockSource.consensusTimestamp) {
    issues.add(blockSource.reason ?? 'BLOCK_UNAVAILABLE');
    return unavailable(issues);
  }
  const pin = { number: blockNumber, hash: blockHash, timestamp: { to: blockSource.consensusTimestamp } };
  try {
    quote = await read.quote(MAX_INPUT.toString(), pin);
    if (quote.blockNumber !== blockNumber || quote.blockHash !== blockHash || quote.observedAt !== blockSource.observedAt) {
      issues.add('BLOCK_MISMATCH');
    }
    checkFresh(quote.observedAt);
    if (issues.size) return unavailable(issues);

    return { ...base, status: 'READY', snapshot, quote } as const;
  } catch (error) {
    issues.add(quoteFailure(error));
    return unavailable(issues);
  }
}

export async function readTestnetRehearsal(accountId: string, read = readers): Promise<TestnetRehearsal> {
  const base = await readRehearsalObservations(accountId, read);
  if (base.status === 'UNAVAILABLE') return base;
  const { snapshot, quote } = base;
  const blockNumber = quote.blockNumber;
  const unavailable = (reasons: string[]): UnavailableRehearsal => ({ ...base, status: 'UNAVAILABLE', reasons });
  try {
    const invoice = illustrativeInvoice(snapshot, quote);
    const observed = Date.parse(quote.observedAt);
    const nextWeekDue = new Date(observed + 7 * dayMs).toISOString();
    const tomorrowDue = new Date(observed + dayMs).toISOString();
    const input = projection(snapshot, quote, invoice, nextWeekDue);
    if (expectedSwapOutput(input, BigInt(quote.inputTinybar)).toString() !== quote.expectedOutputUnits) {
      return unavailable(['POOL_MODEL_MISMATCH']);
    }
    const nextWeek = planObservedRehearsal(input);
    const tomorrow = planObservedRehearsal({ ...input, obligations: [{ ...input.obligations[0], dueAt: tomorrowDue }] });
    let proposedOutput: bigint | null = null;
    if (tomorrow.selected?.kind === 'SWAP') {
      const amount = BigInt(tomorrow.selected.inputTinybars);
      const actual = amount === BigInt(quote.inputTinybar) ? BigInt(quote.expectedOutputUnits) : await read.output(amount, blockNumber);
      if (actual !== expectedSwapOutput(input, amount)) return unavailable(['PROPOSAL_QUOTE_MISMATCH']);
      proposedOutput = actual;
    }
    // Expiry is measured again after the final exact-size router call.
    checkFresh(quote.observedAt);
    return {
      ...base, status: 'READY', snapshot, quote, invoice, engineVersion: tomorrow.engineVersion,
      assumptions: {
        horizonHours: HORIZON_MS / 3_600_000, gasTinybars: REHEARSAL_MAX_FEE_TINYBARS, poolFeeBps, slippageBps: Number(SLIPPAGE_BPS), policy: rehearsalPolicy,
        description: 'Illustrative spending policy and fee allowance. All observed balances are assumed free, with no other invoices, reservations or prior spend.',
      },
      nextWeek: comparison(nextWeek, nextWeekDue, false, null), tomorrow: comparison(tomorrow, tomorrowDue, true, proposedOutput),
    };
  } catch (error) {
    return unavailable([quoteFailure(error)]);
  }
}
