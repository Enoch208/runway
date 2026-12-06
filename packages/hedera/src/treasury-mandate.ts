import { units } from '../../domain/index.ts';
import { MAX_INPUT, POOL } from './quote.ts';
import { isTestnetAccountId } from './snapshot.ts';

export interface TreasuryMandate {
  accountId: string;
  topicId: string;
  invoiceId: string;
  invoiceUnits: string;
  dueAt: string;
  maxTradeTinybars: string;
  reservedTinybars: string;
  reservedUsdcUnits: string;
  paused: boolean;
}

export const HCS_FEE_CAP = 10_000_000n;
const fields: (keyof TreasuryMandate)[] = ['accountId', 'topicId', 'invoiceId', 'invoiceUnits', 'dueAt', 'maxTradeTinybars', 'reservedTinybars', 'reservedUsdcUnits', 'paused'];

/** A local operator instruction. The public rehearsal route does not accept mandates. */
export function parseMandate(value: unknown): TreasuryMandate {
  const m = value as TreasuryMandate;
  if (!m || typeof m !== 'object' || Object.keys(m).length !== fields.length || !fields.every(k => Object.hasOwn(m, k)) ||
      typeof m.accountId !== 'string' || !isTestnetAccountId(m.accountId) || ['0.0.1390','0.0.3923',POOL].includes(m.accountId) ||
      typeof m.topicId !== 'string' || !isTestnetAccountId(m.topicId) || typeof m.invoiceId !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]{0,49}$/.test(m.invoiceId) || typeof m.paused !== 'boolean' ||
      typeof m.dueAt !== 'string' || !Number.isFinite(Date.parse(m.dueAt)) ||
      new Date(m.dueAt).toISOString() !== m.dueAt ||
      units(m.invoiceUnits,'invoice') === 0n || units(m.maxTradeTinybars,'trade cap') > MAX_INPUT) {
    throw new Error('Invalid treasury mandate. Check the dedicated testnet account, topic, invoice, UTC deadline and swap cap.');
  }
  units(m.reservedTinybars,'HBAR reserved for other uses');
  units(m.reservedUsdcUnits,'USDC reserved for other uses');
  return m;
}
