import type { PlannerInput, PlannerResult } from '../../domain/index.ts';
import { hashJSON } from '../../evidence/hash.ts';
import { expectedSwapOutput } from '../../simulator/index.ts';
import { abi, address, contractCall, encodeRouterSwap, minimumTestnetOutput, MIRROR, MirrorError, path, ROUTER, routerOutputAtBlock, SWAP_GAS, SWAP_METHOD } from './quote.ts';
import type { RehearsalObservation, SwapCall, SwapPreflight } from './rehearsal-protocol.ts';

type CallEvidence = Pick<SwapPreflight, 'callStartedAt' | 'checkedAt' | 'mirrorError' | 'routerExpectedOutputUnits' | 'returnData'>;

function exactCall(final: RehearsalObservation, valueTinybars: string, expected: bigint): SwapCall {
  const recipient = final.snapshot.evmAddress;
  const minOutputUnits = minimumTestnetOutput(expected).toString();
  const { data, deadlineSeconds } = encodeRouterSwap(minOutputUnits, recipient, final.quote.expiresAt);
  return {
    method: SWAP_METHOD, endpoint: MIRROR + '/contracts/call', block: '0x' + final.quote.blockNumber.toString(16),
    from: recipient, to: address(ROUTER), recipient, path: [...path], valueTinybars, minOutputUnits, deadlineSeconds,
    gas: SWAP_GAS, data,
  };
}

function timelimit(final: RehearsalObservation) {
  // The router's UNIX deadline has second precision, while mirror timestamps include milliseconds.
  return Math.floor(Date.parse(final.quote.expiresAt) / 1000) * 1000;
}

function utc(value: string) {
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== value) throw new Error('INVALID_PREFLIGHT_TIME');
  return time;
}

export function assessSwapPreflight(
  final: RehearsalObservation, input: PlannerInput, plan: PlannerResult, evidence: CallEvidence,
): SwapPreflight {
  const { checkedAt, callStartedAt, mirrorError, routerExpectedOutputUnits, returnData } = evidence;
  const finish = utc(checkedAt);
  const received = utc(final.quote.receivedAt);
  if (finish < received || (callStartedAt !== null &&
      (utc(callStartedAt) < received || utc(callStartedAt) >= timelimit(final) || utc(callStartedAt) > finish))) {
    throw new Error('INVALID_PREFLIGHT_TIME');
  }
  if (mirrorError !== null && mirrorError !== 'TRANSPORT' &&
      (!Number.isInteger(mirrorError) || mirrorError < 300 || mirrorError > 599)) throw new Error('INVALID_MIRROR_ERROR');
  const empty = { ...evidence, call: null, outputUnits: null };
  if (plan.decision !== 'SWAP') {
    if ([callStartedAt, mirrorError, routerExpectedOutputUnits, returnData].some(v => v !== null)) throw new Error('UNEXPECTED_SWAP_CALL');
    return { ...empty, status: 'SKIPPED', reason: plan.decision };
  }
  const size = plan.selected!.inputTinybars;
  const expected = expectedSwapOutput(input, BigInt(size));
  const call = callStartedAt === null ? null : exactCall(final, size, expected);
  if (call && routerExpectedOutputUnits !== String(expected)) throw new Error('UNQUOTED_SWAP_CALL');
  if (returnData !== null && (!call || mirrorError !== null)) throw new Error('UNEXPECTED_RETURN_DATA');
  const result = { ...empty, call };
  if (finish >= timelimit(final)) return { ...result, status: 'EXPIRED', reason: 'QUOTE_EXPIRED' };
  if (mirrorError !== null) {
    const reason = typeof mirrorError === 'number' ? 'MIRROR_HTTP_' + mirrorError : 'MIRROR_UNAVAILABLE';
    return { ...result, status: call && mirrorError === 400 ? 'REJECTED' : 'UNAVAILABLE', reason };
  }
  if (routerExpectedOutputUnits !== String(expected)) {
    if (routerExpectedOutputUnits === null || !/^(0|[1-9]\d*)$/.test(routerExpectedOutputUnits)) throw new Error('MISSING_ROUTER_QUOTE');
    return { ...result, status: 'REJECTED', reason: 'PROPOSAL_QUOTE_MISMATCH' };
  }
  if (!call || returnData === null) throw new Error('MISSING_SWAP_RESULT');
  try {
    const [amounts] = abi.decodeFunctionResult(SWAP_METHOD, returnData);
    if (amounts.length !== 2 || returnData.toLowerCase() !== abi.encodeFunctionResult(SWAP_METHOD, [amounts])) throw new Error();
    const outputUnits = amounts[1].toString();
    if (String(amounts[0]) !== size || amounts[1] < BigInt(call.minOutputUnits) || amounts[1] !== expected) {
      return { ...result, status: 'REJECTED', reason: 'SWAP_AMOUNTS_MISMATCH', outputUnits };
    }
    return { ...result, status: 'PASSED', reason: 'MIRROR_SWAP_RETURNED', outputUnits };
  } catch {
    return { ...result, status: 'REJECTED', reason: 'INVALID_SWAP_RETURN' };
  }
}

export async function readSwapPreflight(
  final: RehearsalObservation, input: PlannerInput, plan: PlannerResult,
  readers = { output: routerOutputAtBlock, call: contractCall },
) {
  const now = () => new Date(Date.now()).toISOString();
  const evidence: CallEvidence = { callStartedAt: null, checkedAt: now(), routerExpectedOutputUnits: null, returnData: null, mirrorError: null };
  if (plan.selected?.kind === 'SWAP' && Date.now() < timelimit(final)) {
    const size = BigInt(plan.selected.inputTinybars);
    try {
      const output = size === BigInt(final.quote.inputTinybar) ? BigInt(final.quote.expectedOutputUnits) :
        await readers.output(size, final.quote.blockNumber);
      evidence.routerExpectedOutputUnits = String(output);
      if (output === expectedSwapOutput(input, size)) {
        const call = exactCall(final, String(size), output);
        const started = Date.now();
        if (started < timelimit(final)) {
          evidence.callStartedAt = new Date(started).toISOString();
          evidence.returnData = await readers.call(call.to, call.data, call.block,
            { from: call.from, value: Number(call.valueTinybars), gas: call.gas });
        }
      }
    } catch (error) {
      evidence.mirrorError = error instanceof MirrorError ? error.status : 'TRANSPORT';
    }
  }
  evidence.checkedAt = now();
  return assessSwapPreflight(final, input, plan, evidence);
}

export function replaySwapPreflight(final: RehearsalObservation, input: PlannerInput, plan: PlannerResult, preflight: SwapPreflight) {
  const { callStartedAt, checkedAt, mirrorError, routerExpectedOutputUnits, returnData } = preflight;
  const expected = assessSwapPreflight(final, input, plan, { callStartedAt, checkedAt, mirrorError, routerExpectedOutputUnits, returnData });
  if (hashJSON(expected) !== hashJSON(preflight)) throw new Error('PREFLIGHT_REPLAY_MISMATCH');
}
