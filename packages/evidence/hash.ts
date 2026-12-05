import { createHash } from "node:crypto";

/** JSON primitives, safe integer numbers, arrays in order, and objects sorted by UTF-16 key. */
export function canonicalJSON(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isSafeInteger(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]";
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map(k => JSON.stringify(k) + ":" + canonicalJSON(record[k])).join(",") + "}";
  }
  throw new Error("Unsupported evidence value");
}

export const hashJSON = (value: unknown) => createHash("sha256").update(canonicalJSON(value), "utf8").digest("hex");
