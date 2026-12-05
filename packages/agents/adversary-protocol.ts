import { randomUUID } from "node:crypto";
import { ensNormalize, getAddress, verifyMessage, Wallet } from "ethers";
import { z } from "zod";
import { canonicalJSON, hashJSON } from "../evidence/index.ts";
import type { AdversaryIdentity } from "../identity/index.ts";
import type { RoleProvider } from "./provider.ts";

const protocol = "runway.adversary.v1";
export const SEPOLIA = 11155111;
const ttl = 45_000;
const units = z.string().regex(/^(0|[1-9][0-9]{0,38})$/);
const timestamp = z.iso.datetime();
const bps = z.int().min(0).max(10000);
const contextSchema = z.strictObject({
  mode: z.literal("SIMULATION"),
  modelHorizonHours: z.literal(72),
  observedAt: timestamp,
  hbarTinybars: units,
  settlementFree: units,
  minSettlementReserve: units,
  maxTradeTinybars: units,
  remainingDailyTinybars: z.string().regex(/^-?(0|[1-9][0-9]{0,38})$/),
  quote: z.strictObject({
    reserveTinybars: units,
    reserveSettlement: units,
    gasTinybars: units,
    feeBps: bps,
    slippageBps: bps,
  }),
  obligations: z
    .array(z.strictObject({ amount: units, reserved: units, dueAt: timestamp }))
    .max(12),
  stresses: z
    .array(
      z.strictObject({
        extraPayment: units,
        extraDueAt: timestamp,
        mandatory: z.boolean(),
      }),
    )
    .max(12),
  // Up to twelve obligations and one scenario payment can add to a 40-digit shortfall.
  holdShortfall: z.string().regex(/^(0|[1-9][0-9]{0,39})$/),
  deterministicChoice: z.enum(["SWAP", "NOOP", "ESCALATE"]),
  strategistAmounts: z.array(units).max(6),
});

const challengeSchema = z.strictObject({
  protocol: z.literal(protocol),
  chainId: z.literal(SEPOLIA),
  role: z.literal("Adversary"),
  name: z.string().min(1).max(255),
  endpoint: z.string().min(1).max(2048),
  blockNumber: z.string().regex(/^[1-9][0-9]{0,18}$/),
  blockHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  nonce: z.uuid(),
  expiresAt: z.int(),
  inputHash: z.string().regex(/^[0-9a-f]{64}$/),
});
const requestSchema = z.strictObject({
  challenge: challengeSchema,
  context: contextSchema,
});
const valueSchema = z.strictObject({
  obligationIndex: z.int().min(0).max(11),
  extraBps: z.int().min(0).max(5000),
  reason: z.enum(["LATE_INVOICE", "CONCENTRATION", "BASE_SUFFICIENT"]),
});
const modelSchema = z.string().trim().min(1).max(160);
const signedReplySchema = z.strictObject({
  value: valueSchema,
  model: modelSchema,
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
});

export type Identity = AdversaryIdentity;
type Challenge = z.infer<typeof challengeSchema>;
export interface AdversaryProof {
  challenge: Challenge;
  signer: string;
  signature: string;
}

export function createRequest(
  identity: Identity,
  context: object,
  now = Date.now(),
) {
  const challenge = challengeSchema.parse({
    protocol,
    chainId: identity.chainId,
    role: "Adversary",
    name: identity.name,
    endpoint: identity.endpoint,
    blockNumber: identity.blockNumber,
    blockHash: identity.blockHash,
    nonce: randomUUID(),
    expiresAt: now + ttl,
    inputHash: hashJSON(context),
  });
  return { challenge, context: contextSchema.parse(context) };
}

function checkLifetime(challenge: Challenge, now: number) {
  const remaining = challenge.expiresAt - now;
  if (remaining <= 0 || remaining > ttl + 5000)
    throw new Error("Expired or invalid challenge lifetime");
}

function signingText(challenge: Challenge, model: string, value: unknown) {
  return canonicalJSON({ ...challenge, model, outputHash: hashJSON(value) });
}

export function parseServiceRequest(
  data: unknown,
  service: { name: string; endpoint: string },
  now = Date.now(),
) {
  const req = requestSchema.parse(data);
  const c = req.challenge;
  checkLifetime(c, now);
  if (
    c.name !== ensNormalize(service.name) ||
    c.endpoint !== service.endpoint ||
    c.inputHash !== hashJSON(req.context)
  ) {
    throw new Error("Challenge does not address this service or context");
  }
  return req;
}

export async function signRoleReply(
  req: ReturnType<typeof parseServiceRequest>,
  provider: RoleProvider,
  key: Pick<Wallet, "signMessage">,
) {
  const reply = await provider.ask("Adversary", req.context);
  const model = modelSchema.parse(reply.model);
  const value = valueSchema.parse(reply.value);
  if (value.extraBps && value.obligationIndex >= req.context.obligations.length)
    throw new Error("Invalid challenge target");
  checkLifetime(req.challenge, Date.now());
  const signature = await key.signMessage(
    signingText(req.challenge, model, value),
  );
  return { model, value, signature };
}

export function verifyProof(
  proof: AdversaryProof,
  inputHash: string,
  model: string,
  outputHash: string,
) {
  const challenge = challengeSchema.parse(proof.challenge);
  if (challenge.inputHash !== inputHash)
    throw new Error("Adversary input digest mismatch");
  const message = canonicalJSON({ ...challenge, model, outputHash });
  if (
    getAddress(verifyMessage(message, proof.signature)) !==
    getAddress(proof.signer)
  )
    throw new Error("Unexpected Adversary signer");
}

export function acceptRoleReply(
  identity: Identity,
  challenge: Challenge,
  raw: unknown,
  now = Date.now(),
) {
  const { model, value, signature } = signedReplySchema.parse(raw);
  checkLifetime(challenge, now);
  if (
    identity.chainId !== challenge.chainId ||
    identity.blockNumber !== challenge.blockNumber ||
    identity.blockHash !== challenge.blockHash ||
    identity.name !== challenge.name ||
    identity.endpoint !== challenge.endpoint
  ) {
    throw new Error("Challenge does not match the resolved ENS identity");
  }
  const proof = { challenge, signer: identity.signer, signature };
  verifyProof(proof, challenge.inputHash, model, hashJSON(value));
  return { model, value, proof };
}

/** A dedicated identity wallet without a chain provider. Only message signatures leave the service. */
export function serviceSigner(key: string) {
  const wallet = new Wallet(key);
  return {
    address: wallet.address,
    signMessage: (text: string) => wallet.signMessage(text),
  };
}
