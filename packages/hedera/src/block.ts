export interface MirrorBlock {
  number: number;
  hash: string;
  timestamp: { to: string };
}

export function nanoseconds(consensus: string | null) {
  if (!consensus || !/^\d{1,11}\.\d{1,9}$/.test(consensus)) return null;
  const [seconds, nanos] = consensus.split('.');
  return BigInt(seconds) * 1_000_000_000n + BigInt(nanos.padEnd(9, '0'));
}

export function isoTime(consensus: string | null) {
  const nanos = nanoseconds(consensus);
  return nanos === null ? null : new Date(Number(nanos / 1_000_000n)).toISOString();
}
