import { configuredProvider, type RoleProvider } from '../../packages/agents/provider.ts';
import { discoveredProvider } from '../../packages/agents/discovered-provider.ts';
import { reserveModelEvaluation } from './model-budget.ts';

export type EvaluationProvider =
  | { provider: RoleProvider; reason: null }
  | { provider: null; reason: 'MODEL_UNAVAILABLE' | 'QUOTA_UNAVAILABLE' };

export function reserveEvaluationProvider(): EvaluationProvider {
  let provider: RoleProvider | null;
  try {
    const local = configuredProvider();
    const name = process.env.RUNWAY_ADVERSARY_ENS_NAME;
    provider = name ? discoveredProvider({ name, origin: process.env.RUNWAY_ADVERSARY_HTTPS_ORIGIN ?? '' }, local) : local;
  } catch {
    return { provider: null, reason: 'MODEL_UNAVAILABLE' };
  }
  if (!provider) return { provider: null, reason: 'MODEL_UNAVAILABLE' };
  try {
    if (reserveModelEvaluation()) return { provider, reason: null };
  } catch {
    // A closed or inaccessible budget also disables paid calls.
  }
  return { provider: null, reason: 'QUOTA_UNAVAILABLE' };
}
