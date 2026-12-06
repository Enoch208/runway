import type { PlannerInput, PlannerResult } from '../../domain/index.ts';
import type { RoleTrace } from '../../evidence/index.ts';
import type { TreasuryMandate } from './treasury-mandate.ts';
import type { ReadyRehearsal } from './rehearsal.ts';
import type { TestnetSnapshot } from './snapshot.ts';
import type { TestnetQuote } from './quote.ts';

export interface RehearsalRequest {
  accountId: string;
  deadline: 'tomorrow' | 'nextWeek' | 'operator';
  maxTradeTinybars?: string;
}

export interface RehearsalObservation {
  snapshot: TestnetSnapshot;
  quote: TestnetQuote;
}

export interface SwapCall {
  endpoint: string;
  method: 'swapExactETHForTokens';
  block: string;
  from: string;
  to: string;
  recipient: string;
  path: string[];
  valueTinybars: string;
  minOutputUnits: string;
  deadlineSeconds: number;
  gas: number;
  data: string;
}

export interface SwapPreflight {
  status: 'PASSED' | 'REJECTED' | 'EXPIRED' | 'UNAVAILABLE' | 'SKIPPED';
  reason: string;
  checkedAt: string;
  call: SwapCall | null;
  routerExpectedOutputUnits: string | null;
  callStartedAt: string | null;
  /** Error from the exact-size quote or swap call. Numeric values are mirror HTTP statuses. */
  mirrorError: number | 'TRANSPORT' | null;
  returnData: string | null;
  outputUnits: string | null;
}

export interface RehearsalArtifact {
  schema: 'runway.testnet-rehearsal.v1';
  network: 'hedera:testnet';
  executionAuthority: false;
  request: RehearsalRequest;
  initial: RehearsalObservation;
  final: RehearsalObservation;
  mandate?: TreasuryMandate;
  spentBeforeTinybars?: string;
  invoice: Omit<ReadyRehearsal['invoice'], 'classification'> & { classification: 'ILLUSTRATIVE' | 'OPERATOR_SUPPLIED' };
  dueAt: string;
  policy: PlannerInput['policy'];
  roles: {
    status: 'AI_EVALUATED' | 'DEGRADED';
    /** Changed observations invalidate earlier contributions, while preserving their original traces. */
    applied: boolean;
    reason: 'VALIDATED' | 'INPUTS_CHANGED' | 'MODEL_UNAVAILABLE' | 'QUOTA_UNAVAILABLE' | 'ROLE_FAILURE';
    traces: RoleTrace[];
    replies: { strategist: unknown; adversary: unknown };
    candidateInputsTinybars: string[];
    additionalCandidates: number;
    additionalScenarios: number;
  };
  baseline: PlannerResult;
  augmented: PlannerResult;
  preflight: SwapPreflight;
  digest: string;
}

export type RehearsalResponse =
  | { status: 'READY'; artifact: RehearsalArtifact }
  | { status: 'UNAVAILABLE'; reasons: string[]; executionAuthority: false };
