import { isUtf8 } from "node:buffer";
import {
  decodePaymentRequiredHeader,
  encodePaymentRequiredHeader,
  readLimitedText,
} from "@x402/core/http";
import {
  PaymentRequiredV2Schema,
  PaymentRequirementsV2Schema,
} from "@x402/core/schemas";
import { z } from "zod";
import { canonicalSource } from "../agents/risk-pack.ts";

const network = "hedera:testnet";
const nativeHbar = "0.0.0";
const supportedUrl = "https://api.testnet.blocky402.com/supported";
const maxTimeoutSeconds = 60;
const maxInt64 = (1n << 63n) - 1n;
const atomic = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,18})$/, { abort: true })
  .refine((v) => BigInt(v) <= maxInt64);
const positiveAtomic = atomic.refine((v) => v !== "0");
const account = z
  .string()
  .regex(/^0\.0\.[1-9][0-9]{0,18}$/, { abort: true })
  .refine((v) => BigInt(v.slice(4)) <= maxInt64);
const identifier = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[!-~]+$/);

const offerSchema = PaymentRequirementsV2Schema.extend({
  asset: identifier,
  payTo: identifier,
  amount: positiveAtomic,
  maxTimeoutSeconds: z.int().positive(),
  extra: z.record(z.string(), z.unknown()),
}).strict();

const challengeSchema = PaymentRequiredV2Schema.extend({
  accepts: z.tuple([offerSchema]),
  resource: PaymentRequiredV2Schema.shape.resource.strict(),
  extensions: z.strictObject({}).optional(),
}).strict();

const kindSchema = z.object({
  x402Version: z.int(),
  scheme: z.string(),
  network: z.string(),
  extra: z.unknown().optional(),
});
const supportedSchema = z.object({
  kinds: z.array(kindSchema),
  signers: z.object({ "hedera:*": z.array(account).min(1) }),
});
const hederaCapability = z.strictObject({
  feePayer: account,
  assetTransferMethods: z.array(z.string()).optional(),
  executors: z.array(z.string()).optional(),
});
const cryptoTransferExtra = z.strictObject({
  feePayer: account,
  assetTransferMethod: z.literal("cryptoTransfer").optional(),
});

function checkTrustedResource(resourceUrl: string) {
  if (canonicalSource(resourceUrl).href !== resourceUrl)
    throw new Error("Expected a canonical configured HTTPS resource URL.");
}

export async function readTestnetFeePayer() {
  const res = await fetch(supportedUrl, {
    method: "GET",
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(5_000),
  });
  if (
    res.status !== 200 ||
    !/^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type") ?? "")
  ) {
    await res.body?.cancel();
    throw new Error(
      "Blocky402 did not return a successful JSON capability response.",
    );
  }
  const supported = supportedSchema.parse(
    JSON.parse(await readLimitedText(res, 16_384)),
  );
  const kinds = supported.kinds.filter(
    (k) => k.x402Version === 2 && k.scheme === "exact" && k.network === network,
  );
  if (kinds.length !== 1)
    throw new Error("Expected one exact v2 Hedera testnet capability.");
  const { feePayer, assetTransferMethods } = hederaCapability.parse(
    kinds[0].extra,
  );
  if (assetTransferMethods && !assetTransferMethods.includes("cryptoTransfer"))
    throw new Error("The facilitator does not advertise cryptoTransfer.");
  if (feePayer !== supported.signers["hedera:*"][0])
    throw new Error("The advertised Hedera fee payer and signer disagree.");
  return feePayer;
}

function configuredAsset() {
  if (process.env.RUNWAY_X402_ASSET !== nativeHbar)
    throw new Error(
      "RUNWAY_X402_ASSET must select native testnet HBAR (0.0.0).",
    );
  return nativeHbar;
}

/** The resource server supplies its own canonical public URL from trusted configuration. */
export async function createRiskPaymentRequired(
  resourceUrl: string,
): Promise<string> {
  checkTrustedResource(resourceUrl);
  const asset = configuredAsset();
  const amount = positiveAtomic.parse(process.env.RUNWAY_X402_PRICE_ATOMIC);
  const payTo = account.parse(process.env.RUNWAY_X402_PAY_TO);
  const feePayer = await readTestnetFeePayer();
  return encodePaymentRequiredHeader({
    x402Version: 2,
    resource: {
      url: resourceUrl,
      description: "RUNWAY synthetic invoice-stress pack",
      mimeType: "application/json",
    },
    accepts: [
      {
        scheme: "exact",
        network,
        asset,
        amount,
        payTo,
        maxTimeoutSeconds,
        extra: { feePayer },
      },
    ],
  });
}

// In valid JSON every colon outside a string denotes one object member.
// Parsing collapses duplicate keys, so a lower count after encoding is ambiguous.
function memberCount(json: string) {
  return json.replace(/"(?:\\.|[^"\\])*"/gs, "").split(":").length - 1;
}

function parseChallenge(header: string) {
  if (typeof header !== "string" || !header.length || header.length > 8192)
    throw new Error("Invalid PAYMENT-REQUIRED header length.");
  const bytes = Buffer.from(header, "base64");
  if (bytes.toString("base64") !== header || !isUtf8(bytes))
    throw new Error("Expected canonical base64 containing UTF-8 JSON.");
  const decoded = decodePaymentRequiredHeader(header);
  if (
    memberCount(bytes.toString("utf8")) !== memberCount(JSON.stringify(decoded))
  )
    throw new Error("Duplicate JSON member in PAYMENT-REQUIRED.");
  return challengeSchema.parse(decoded);
}

export type RiskPaymentAssessment = {
  decision: "WITHIN_CAP" | "DECLINED";
  reason: string;
  network: string;
  asset: string;
  amount: string;
  payTo: string;
  feePayer: string;
};

/** Inspect the unsigned offer against the worker's independently configured URL, payee and cap. */
export async function assessRiskPaymentRequired(
  resourceUrl: string,
  header: string,
): Promise<RiskPaymentAssessment> {
  checkTrustedResource(resourceUrl);
  const asset = configuredAsset();
  const allowedPayTo = account.parse(process.env.RUNWAY_X402_ALLOWED_PAY_TO);
  const cap = atomic.parse(process.env.RUNWAY_X402_MAX_PRICE_ATOMIC);
  const {
    resource,
    accepts: [offer],
  } = parseChallenge(header);
  if (resource.url !== resourceUrl || resource.mimeType !== "application/json")
    throw new Error(
      "Challenge does not identify the configured JSON resource.",
    );
  const feePayer = identifier.optional().parse(offer.extra.feePayer) ?? "";
  const terms = {
    network: offer.network,
    asset: offer.asset,
    amount: offer.amount,
    payTo: offer.payTo,
    feePayer,
  };
  const decline = (reason: string): RiskPaymentAssessment => ({
    ...terms,
    decision: "DECLINED",
    reason,
  });
  if (offer.network !== network || offer.scheme !== "exact")
    return decline("The offer requires an unsupported network or scheme.");
  if (offer.asset !== asset)
    return decline("The asset is outside worker policy.");
  if (offer.payTo !== allowedPayTo)
    return decline("The payee is outside worker policy.");
  if (BigInt(offer.amount) > BigInt(cap))
    return decline("The exact amount exceeds the per-request cap.");
  if (offer.maxTimeoutSeconds > maxTimeoutSeconds)
    return decline("The settlement timeout exceeds worker policy.");
  account.parse(feePayer);
  if (!cryptoTransferExtra.safeParse(offer.extra).success)
    return decline("The offer contains unsupported Hedera transfer terms.");
  if (feePayer !== (await readTestnetFeePayer()))
    return decline(
      "The fee payer differs from the facilitator's current signer.",
    );
  return {
    ...terms,
    decision: "WITHIN_CAP",
    reason: "The exact testnet offer meets the configured per-request policy.",
  };
}
