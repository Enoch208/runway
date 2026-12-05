import { createHash } from "node:crypto";

import { canonicalJSON } from "./canonical.ts";
export { canonicalJSON };

export const hashJSON = (value: unknown) => createHash("sha256").update(canonicalJSON(value), "utf8").digest("hex");
