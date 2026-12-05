import { z } from "zod";

const maxInt64 = (1n << 63n) - 1n;
export const atomic = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,18})$/, { abort: true })
  .refine((v) => BigInt(v) <= maxInt64);
export const positiveAtomic = atomic.refine((v) => v !== "0");
export const account = z
  .string()
  .regex(/^0\.0\.[1-9][0-9]{0,18}$/, { abort: true })
  .refine((v) => BigInt(v.slice(4)) <= maxInt64);
