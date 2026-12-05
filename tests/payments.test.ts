import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import {
  assessRiskPaymentRequired,
  createRiskPaymentRequired,
} from "../packages/payments/index.ts";

const url = "https://runway.example/api/risk/x402/invoice-stress";
const network = "hedera:testnet";
const asset = "0.0.0";
const payTo = "0.0.1111";
const feePayer = "0.0.2222";
const kind = { network, scheme: "exact", x402Version: 2, extra: { feePayer } };
const support = {
  kinds: [kind],
  signers: { "hedera:*": [feePayer] },
  extensions: [],
};
const offer = {
  network,
  scheme: "exact",
  amount: "100",
  asset,
  payTo,
  extra: { feePayer },
  maxTimeoutSeconds: 60,
};
const challenge = {
  x402Version: 2,
  resource: { url, mimeType: "application/json" },
  accepts: [offer],
};

function encode(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64");
}

function offerHeader(changes: Record<string, unknown>) {
  return encode({ ...challenge, accepts: [{ ...offer, ...changes }] });
}

function configure(t: TestContext) {
  const settings = {
    RUNWAY_X402_ASSET: asset,
    RUNWAY_X402_PAY_TO: payTo,
    RUNWAY_X402_ALLOWED_PAY_TO: payTo,
    RUNWAY_X402_PRICE_ATOMIC: "100",
    RUNWAY_X402_MAX_PRICE_ATOMIC: "100",
  };
  for (const [name, value] of Object.entries(settings)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

function mockSupported(t: TestContext, reply = () => Response.json(support)) {
  return t.mock.method(
    globalThis,
    "fetch",
    async (target: string, init: RequestInit) => {
      assert.equal(target, "https://api.testnet.blocky402.com/supported");
      assert.equal(init.method, "GET");
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      assert.equal(init.credentials, "omit");
      assert.equal(init.body, undefined);
      assert.ok(init.signal instanceof AbortSignal);
      return reply();
    },
  );
}

test("the local v2 challenge and worker resolve the fee payer independently", async (t) => {
  configure(t);
  let signer = feePayer;
  const reads = mockSupported(t, () =>
    Response.json({
      ...support,
      kinds: [
        {
          ...kind,
          extra: {
            feePayer: signer,
            assetTransferMethods: ["cryptoTransfer", "transferExecutor"],
          },
        },
      ],
      signers: { "hedera:*": [signer] },
    }),
  );
  delete process.env.RUNWAY_X402_ALLOWED_PAY_TO;
  delete process.env.RUNWAY_X402_MAX_PRICE_ATOMIC;
  const header = await createRiskPaymentRequired(url);
  const decoded = JSON.parse(Buffer.from(header, "base64").toString());
  assert.equal(decoded.x402Version, 2);
  assert.equal(decoded.resource.url, url);
  assert.equal(decoded.resource.mimeType, "application/json");
  assert.deepEqual(decoded.accepts, [offer]);
  assert.deepEqual(Object.keys(decoded).sort(), [
    "accepts",
    "resource",
    "x402Version",
  ]);

  delete process.env.RUNWAY_X402_PRICE_ATOMIC;
  delete process.env.RUNWAY_X402_PAY_TO;
  process.env.RUNWAY_X402_ALLOWED_PAY_TO = payTo;
  process.env.RUNWAY_X402_MAX_PRICE_ATOMIC = "100";
  const result = await assessRiskPaymentRequired(url, header);
  assert.deepEqual(result, {
    decision: "WITHIN_CAP",
    reason: result.reason,
    network,
    asset,
    payTo,
    amount: "100",
    feePayer,
  });
  signer = "0.0.3333";
  assert.equal(
    (await assessRiskPaymentRequired(url, header)).decision,
    "DECLINED",
  );
  assert.equal(reads.mock.callCount(), 3);
});

test("the per-request cap compares exact tinybars across the JavaScript number boundary", async (t) => {
  configure(t);
  const reads = mockSupported(t);
  process.env.RUNWAY_X402_MAX_PRICE_ATOMIC = "9007199254740992";
  assert.equal(
    (
      await assessRiskPaymentRequired(
        url,
        offerHeader({ amount: "9007199254740992" }),
      )
    ).decision,
    "WITHIN_CAP",
  );
  assert.equal(
    (
      await assessRiskPaymentRequired(
        url,
        offerHeader({ amount: "9007199254740993" }),
      )
    ).decision,
    "DECLINED",
  );
  process.env.RUNWAY_X402_MAX_PRICE_ATOMIC = "0";
  assert.equal(
    (await assessRiskPaymentRequired(url, offerHeader({ amount: "1" })))
      .decision,
    "DECLINED",
  );
  assert.equal(reads.mock.callCount(), 1);
});

test("unsupported offers, an unapproved recipient and excessive timeouts decline", async (t) => {
  configure(t);
  const reads = mockSupported(t);
  for (const changes of [
    { network: "hedera:mainnet" },
    { network: "eip155:80002", extra: {} },
    { scheme: "upto" },
    { asset: "0.0.123456" },
    { payTo: "0.0.3333" },
    { maxTimeoutSeconds: 61 },
    { extra: { feePayer, assetTransferMethod: "transferExecutor" } },
    { extra: { feePayer, splits: [] } },
  ]) {
    const result = await assessRiskPaymentRequired(url, offerHeader(changes));
    assert.equal(result.decision, "DECLINED", JSON.stringify(changes));
  }
  assert.equal(reads.mock.callCount(), 0);
  const explicit = offerHeader({
    extra: { feePayer, assetTransferMethod: "cryptoTransfer" },
  });
  assert.equal(
    (await assessRiskPaymentRequired(url, explicit)).decision,
    "WITHIN_CAP",
  );
});

test("malformed, ambiguous and misbound challenges fail before discovery", async (t) => {
  configure(t);
  const reads = mockSupported(t);
  const duplicateAmount = JSON.stringify(challenge).replace(
    '"amount":"100"',
    '"\\u0061mount":"999","amount":"100"',
  );
  for (const header of [
    "",
    "A".repeat(8193),
    "{}",
    encode(challenge) + " ",
    Buffer.from([0xff]).toString("base64"),
    Buffer.from(duplicateAmount).toString("base64"),
    encode({ ...challenge, x402Version: 1 }),
    encode({ ...challenge, accepts: [] }),
    encode({ ...challenge, accepts: [offer, offer] }),
    encode({
      ...challenge,
      resource: { ...challenge.resource, url: url + "/next" },
    }),
    encode({ ...challenge, extensions: { unknown: {} } }),
    encode({ ...challenge, resource: { url, mimeType: "text/html" } }),
    offerHeader({ maxTimeoutSeconds: 0 }),
    offerHeader({ maxTimeoutSeconds: 1.5 }),
    offerHeader({ extra: {} }),
    offerHeader({ extra: { feePayer: "0.0.0" } }),
    offerHeader({ maxAmountRequired: "25" }),
    ...["0", "-1", "01", "1e2", "1.0", "9223372036854775808", 100].map(
      (amount) => offerHeader({ amount }),
    ),
  ]) {
    await assert.rejects(assessRiskPaymentRequired(url, header));
  }
  for (const invalidUrl of [
    "http://runway.example/data",
    "https://x@runway.example/data",
    url + "?x=1",
    url + "/../other",
  ]) {
    await assert.rejects(createRiskPaymentRequired(invalidUrl));
    await assert.rejects(
      assessRiskPaymentRequired(invalidUrl, encode(challenge)),
    );
  }
  assert.equal(reads.mock.callCount(), 0);
});

test("valid JSON with whitespace, escaped strings and colons preserves the offer", async (t) => {
  configure(t);
  mockSupported(t);
  const wire = JSON.stringify(
    {
      ...challenge,
      resource: { ...challenge.resource, description: 'one "quote": two' },
    },
    null,
    2,
  );
  const header = Buffer.from(wire.replace("quote", "\\u0071uote")).toString(
    "base64",
  );
  assert.equal(
    (await assessRiskPaymentRequired(url, header)).decision,
    "WITHIN_CAP",
  );
});

test("missing worker pins and invalid provider configuration fail closed", async (t) => {
  configure(t);
  const reads = mockSupported(t);
  delete process.env.RUNWAY_X402_ALLOWED_PAY_TO;
  await assert.rejects(assessRiskPaymentRequired(url, encode(challenge)));
  process.env.RUNWAY_X402_ALLOWED_PAY_TO = payTo;
  process.env.RUNWAY_X402_MAX_PRICE_ATOMIC = "-1";
  await assert.rejects(assessRiskPaymentRequired(url, encode(challenge)));
  process.env.RUNWAY_X402_ASSET = "0.0.9999";
  await assert.rejects(createRiskPaymentRequired(url));
  process.env.RUNWAY_X402_ASSET = asset;
  process.env.RUNWAY_X402_PAY_TO = "0.0.0";
  await assert.rejects(createRiskPaymentRequired(url));
  process.env.RUNWAY_X402_PAY_TO = payTo;
  process.env.RUNWAY_X402_PRICE_ATOMIC = "01";
  await assert.rejects(createRiskPaymentRequired(url));
  assert.equal(reads.mock.callCount(), 0);
});

test("unsuccessful discovery, ambiguous kinds and inconsistent signers never authorize a quote", async (t) => {
  configure(t);
  let reply: () => Response;
  mockSupported(t, () => reply());
  for (const badResponse of [
    () => Response.json(support, { status: 429 }),
    () => new Response(JSON.stringify(support)),
    () => Response.json({ ...support, padding: "x".repeat(16384) }),
    () => Response.json({ ...support, kinds: [] }),
    () => Response.json({ ...support, kinds: [kind, kind] }),
    () => Response.json({ ...support, kinds: [{ ...kind, x402Version: 1 }] }),
    () =>
      Response.json({
        ...support,
        kinds: [
          {
            ...kind,
            extra: { feePayer, assetTransferMethods: ["transferExecutor"] },
          },
        ],
      }),
    () =>
      Response.json({
        ...support,
        kinds: [{ ...kind, extra: { feePayer, assets: ["0.0.55"] } }],
      }),
    () => Response.json({ ...support, signers: { "hedera:*": ["0.0.3333"] } }),
    () => Response.json({ kinds: [kind] }),
    () => {
      throw new Error("test timeout");
    },
  ]) {
    reply = badResponse;
    await assert.rejects(createRiskPaymentRequired(url));
    await assert.rejects(assessRiskPaymentRequired(url, encode(challenge)));
  }
});

test("recorded public GET body reproduces the capture digest and can be assessed locally", async (t) => {
  configure(t);
  const file = new URL(
    "../evidence/x402-blocky402-testnet.json",
    import.meta.url,
  );
  const { supported } = JSON.parse(readFileSync(file, "utf8"));
  const raw = JSON.stringify(supported.response);
  assert.equal(Buffer.byteLength(raw), supported.bodyBytes);
  assert.equal(
    createHash("sha256").update(raw).digest("hex"),
    supported.sha256,
  );
  mockSupported(t, () => Response.json(supported.response));
  const header = await createRiskPaymentRequired(url);
  const result = await assessRiskPaymentRequired(url, header);
  assert.equal(result.decision, "WITHIN_CAP");
  assert.equal(result.feePayer, "0.0.7162784");
});
