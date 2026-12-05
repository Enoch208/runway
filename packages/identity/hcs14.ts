import { canonicalJSON } from "../evidence/canonical.ts";

// Fixture produced with HOL standards-sdk-go v0.1.20 (see reference/hcs14.go).
const agent = {
  registry: "runway",
  name: "RUNWAY Adversary",
  version: "1.0.0",
  protocol: "rest",
  nativeId: "http://localhost:3000/api/agents/adversary/challenge",
  skills: [7],
};
const canonicalJson = canonicalJSON(agent);
const uaid = "uaid:aid:6Hy3DtRcGER9HX6PbR5276xPT4R8QFaXbi9Wbm6uxXNrZg56CYfAGKbaN2xvAG5K3K" +
  ";uid=adversary;registry=runway;proto=rest;nativeId=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fagents%2Fadversary%2Fchallenge";

/** Offline identity of the local v1 Adversary service. No registry or chain lookup. */
export function previewHcs14Identity() {
  return { status: "LOCAL_ONLY" as const, name: agent.name, uaid, canonicalJson, registryStatus: "NOT_CHECKED" as const };
}
