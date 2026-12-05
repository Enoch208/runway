import { createHash } from "node:crypto";
import { base58 } from "@scure/base";
import { canonicalJSON } from "../evidence/canonical.ts";

const localEndpoint = "http://localhost:3000/api/agents/adversary/challenge";

function serviceNativeId(configured: string | undefined) {
  if (configured === undefined || configured === localEndpoint) return localEndpoint;
  // The service owner supplies the public address. Never derive identity from a request Host header.
  const url = URL.canParse(configured) ? new URL(configured) : null;
  if (!url || configured.length > 2048 || url.href !== configured || url.protocol !== "https:" ||
      url.username || url.password || url.port || url.search || url.hash || /[?#]/.test(configured) ||
      !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(url.hostname) ||
      /\.(?:localhost|local|internal|arpa)$/.test(url.hostname))
    throw new Error("Expected a canonical public HTTPS Adversary service URL.");
  return url.href;
}

/** Deterministic REST identity; both reference vectors are reproduced with the pinned official Go SDK. */
export function previewHcs14Identity(serviceUrl?: string) {
  const agent = {
    registry: "runway", name: "RUNWAY Adversary", version: "1.0.0", protocol: "rest",
    nativeId: serviceNativeId(serviceUrl), skills: [7],
  };
  // Go's encoding/json escapes HTML-sensitive characters in its canonical hash input.
  const canonicalJson = canonicalJSON(agent).replace(/[<>&]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  const id = base58.encode(createHash("sha384").update(canonicalJson, "utf8").digest());
  const native = encodeURIComponent(agent.nativeId).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  const uaid = "uaid:aid:" + id + ";uid=adversary;registry=runway;proto=rest;nativeId=" + native;
  return { status: "LOCAL_ONLY" as const, name: agent.name, uaid, canonicalJson, registryStatus: "NOT_CHECKED" as const };
}
