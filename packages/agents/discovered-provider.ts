import { resolveAdversary } from "../identity/index.ts";
import { allowedEndpoint, postToEndpoint } from "./https-endpoint.ts";
import {
  acceptRoleReply,
  createRequest,
  type Identity,
} from "./adversary-protocol.ts";
import { DiscoveryError, type RoleProvider } from "./provider.ts";

export interface DiscoveryConfig {
  name: string;
  origin: string;
}

const resolutionErrors: Record<string, string> = {
  ENS_RPC_CONFIG: "Configure a trusted Sepolia HTTPS RPC for the ENS worker.",
  ENS_RPC_UNAVAILABLE: "The Sepolia RPC is unavailable.",
  ENS_INVALID_NAME: "The configured ENS name is invalid.",
  ENS_WRONG_CHAIN:
    "The configured RPC is on the wrong network. Select Ethereum Sepolia.",
  ENS_STALE_BLOCK:
    "The Sepolia RPC returned a block outside the freshness window.",
  ENS_WRONG_DEPLOYMENT:
    "The Sepolia resolver did not identify itself as ENSv2.",
  ENS_RESOLVER_MISSING: "The ENS name has no resolver.",
  ENS_ENDPOINT_MISSING: "The ENS name has no RUNWAY Adversary endpoint record.",
  ENS_RECORDS_MISSING:
    "The ENS name has neither a signing address nor a RUNWAY endpoint.",
  ENS_SIGNER_MISSING: "The ENS name has no Ethereum signing address.",
  ENS_ENDPOINT_INVALID:
    "The ENS endpoint record needs a direct public HTTPS URL.",
  ENS_RECORD_UNSUPPORTED: "The resolver does not support the required records.",
  ENS_OFFCHAIN_UNSUPPORTED:
    "The worker requires records that resolve on Sepolia.",
};

export async function resolveIdentity(
  name: string,
  resolve: (name: string) => Promise<Identity> = resolveAdversary,
) {
  try {
    return await resolve(name);
  } catch (err) {
    const code = err instanceof Error ? err.message.split(":", 1)[0] : "";
    const message = Object.hasOwn(resolutionErrors, code)
      ? resolutionErrors[code]
      : "The Sepolia name or its required records could not be resolved.";
    const status =
      code === "ENS_INVALID_NAME" ? 400 : code.endsWith("_MISSING") ? 404 : 503;
    throw new DiscoveryError("RESOLUTION", message, status);
  }
}

export async function discover(
  config: DiscoveryConfig,
  resolve: (name: string) => Promise<Identity> = resolveAdversary,
) {
  if (!config.origin)
    throw new DiscoveryError(
      "CONFIGURATION",
      "Configure the approved HTTPS origin for the ENS Adversary.",
    );
  const identity = await resolveIdentity(config.name, resolve);
  try {
    const url = allowedEndpoint(identity.endpoint, config.origin);
    return { identity, url };
  } catch {
    throw new DiscoveryError(
      "ORIGIN",
      "The resolved endpoint is outside the approved HTTPS origin.",
    );
  }
}

/** ENS mode replaces only the Adversary. Resolution or authentication failure stops that call. */
export function discoveredProvider(
  config: DiscoveryConfig,
  local: RoleProvider | null,
  resolve = resolveAdversary,
  post = postToEndpoint,
): RoleProvider {
  return {
    model: local?.model ?? "unconfigured",
    async ask(role, context) {
      if (role === "Strategist") {
        if (!local) throw new Error("Strategist provider unavailable");
        return local.ask(role, context);
      }
      const { identity, url } = await discover(config, resolve);
      const req = createRequest(identity, context);
      let raw: unknown;
      try {
        raw = await post(url, req);
      } catch {
        throw new DiscoveryError(
          "TRANSPORT",
          "The resolved Adversary endpoint could not return a reply.",
        );
      }
      try {
        return acceptRoleReply(identity, req.challenge, raw);
      } catch {
        throw new DiscoveryError(
          "REPLY",
          "Rejected the reply from the resolved Adversary. Its identity, signature, lifetime or content was invalid.",
        );
      }
    },
  };
}
