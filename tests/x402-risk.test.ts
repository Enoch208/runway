import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test, type TestContext } from "node:test";
import { makeDemoInput } from "../packages/domain/index.ts";
import { createBundle, verifyBundle } from "../packages/evidence/index.ts";
import { evaluateSimulation } from "../packages/agents/evaluate.ts";
import {
  inspectRiskPayment,
  sameRiskResource,
} from "../packages/agents/x402-risk.ts";
import { paymentHeader } from "../packages/agents/https-endpoint.ts";
import { sourceIdForEndpoint } from "../packages/governance/index.ts";

const url = "https://risk.example/api/risk/x402/invoice-stress";
const terms = { asset: "0.0.0", payTo: "0.0.12345", maxPriceAtomic: "1000" };
const config = { endpoint: url, governance: false, ...terms };
const input = makeDemoInput();
const feePayer = "0.0.7162784";
const approval = {
  chainId: 11155111,
  blockNumber: "450",
  blockHash: "0x" + "ab".repeat(32),
  sourceId: sourceIdForEndpoint(url),
  registry: "0x" + "32".repeat(20),
  account: "0x" + "54".repeat(20),
  approved: true,
};

function env(t: TestContext, values: Record<string, string | undefined>) {
  const original = Object.fromEntries(
    Object.keys(values).map((k) => [k, process.env[k]]),
  );
  function assign(vars: Record<string, string | undefined>) {
    for (const [key, value] of Object.entries(vars)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  assign(values);
  t.after(() => assign(original));
}

test("only HTTP 402 with a single bounded v2 challenge counts as a quote", () => {
  assert.equal(
    paymentHeader({
      statusCode: 402,
      headersDistinct: { "payment-required": ["terms"] },
    }),
    "terms",
  );
  for (const status of [200, 301, 403, 500])
    assert.throws(() =>
      paymentHeader({
        statusCode: status,
        headersDistinct: { "payment-required": ["terms"] },
      }),
    );
  for (const values of [[], [""], ["terms", "second"], ["a".repeat(16385)]])
    assert.throws(() =>
      paymentHeader({
        statusCode: 402,
        headersDistinct: { "payment-required": values },
      }),
    );
  assert.throws(() =>
    paymentHeader({
      statusCode: 402,
      headersDistinct: { "x-payment-required": ["legacy"] },
    }),
  );
});

test("the Adversary checks a real resource-handler challenge with zero spend and no added scenario", async (t) => {
  env(t, {
    RUNWAY_X402_PUBLIC_RESOURCE_URL: url,
    RUNWAY_X402_PAY_TO: terms.payTo,
    RUNWAY_X402_RESOURCE_URL: url,
    RUNWAY_X402_ALLOWED_PAY_TO: terms.payTo,
    RUNWAY_X402_ASSET: terms.asset,
    RUNWAY_X402_PRICE_ATOMIC: "500",
    RUNWAY_X402_MAX_PRICE_ATOMIC: "1000",
  });
  const { GET } =
    await import("../apps/web/app/api/risk/x402/invoice-stress/route.ts");
  let supportReads = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (resource: string | URL | Request, init?: RequestInit) => {
      assert.equal(
        String(resource),
        "https://api.testnet.blocky402.com/supported",
      );
      assert.equal((init?.method ?? "GET").toUpperCase(), "GET");
      supportReads++;
      return Response.json({
        kinds: [
          {
            x402Version: 2,
            scheme: "exact",
            network: "hedera:testnet",
            extra: { feePayer, assetTransferMethods: ["cryptoTransfer"] },
          },
        ],
        signers: { "hedera:*": [feePayer] },
        extensions: [],
      });
    },
  );
  let header = "";
  let resourceGets = 0;
  const getHeader = async (endpoint: URL) => {
    assert.equal(endpoint.href, url);
    resourceGets++;
    const response = await GET(
      new Request("https://ignored.example/route", {
        headers: { host: "spoof.example" },
      }),
    );
    assert.equal(response.status, 402);
    assert.equal(response.headers.has("payment-response"), false);
    assert.equal("invoiceStressBps" in (await response.json()), false);
    header = response.headers.get("payment-required")!;
    assert.equal(
      JSON.parse(Buffer.from(header, "base64").toString()).resource.url,
      url,
    );
    return header;
  };
  const base = await evaluateSimulation(input, null);
  const evaluated = await evaluateSimulation(input, null, () =>
    inspectRiskPayment(input, config, { getHeader }),
  );
  assert.deepEqual(evaluated.result, base.result);
  assert.deepEqual(evaluated.evaluatedInput, input);
  const trace = evaluated.riskPayment;
  assert.ok(trace?.status === "QUOTED");
  assert.equal(trace.assessment.decision, "WITHIN_CAP");
  assert.equal(trace.assessment.feePayer, feePayer);
  assert.equal(trace.spentAtomic, "0");
  assert.equal(
    trace.paymentRequiredSha256,
    createHash("sha256").update(header, "ascii").digest("hex"),
  );
  assert.equal(resourceGets, 1);
  assert.ok(supportReads > 0);
  const bundle = createBundle(input, [], evaluated.traces, undefined, trace);
  assert.ok(verifyBundle(JSON.parse(JSON.stringify(bundle)), bundle.digest));
  assert.throws(() =>
    verifyBundle(
      createBundle(input, [], [], undefined, {
        ...trace,
        policy: { ...trace.policy, maxPriceAtomic: "499" },
      }),
    ),
  );
  assert.throws(() =>
    verifyBundle(
      createBundle(input, [], [], undefined, {
        ...trace,
        policy: { ...trace.policy, payTo: "0.0.678" },
      }),
    ),
  );
  const overflow = "9223372036854775808";
  for (const invalid of [
    { ...trace, policy: { ...trace.policy, maxPriceAtomic: overflow } },
    { ...trace, assessment: { ...trace.assessment, feePayer: "0.0." + overflow } },
  ]) {
    assert.throws(() => verifyBundle(createBundle(input, [], [], undefined, invalid)));
  }
  process.env.RUNWAY_X402_MAX_PRICE_ATOMIC = "499";
  const over = await inspectRiskPayment(
    input,
    { ...config, maxPriceAtomic: "499" },
    { getHeader },
  );
  assert.ok(
    over?.status === "QUOTED" && over.assessment.decision === "DECLINED",
  );
  assert.equal(over.spentAtomic, "0");
  const before = supportReads;
  for (const key of ["payment-signature", "x-payment"]) {
    const response = await GET(
      new Request(url, { headers: { [key]: "unused-test-value" } }),
    );
    assert.equal(response.status, 503);
    assert.equal(response.headers.has("payment-response"), false);
  }
  assert.equal(supportReads, before);
});

test("skipped, unavailable, and revoked sources make no payment request", async () => {
  let gets = 0;
  const getHeader = async () => {
    gets++;
    return "header";
  };
  assert.equal(
    await inspectRiskPayment(input, { governance: false }, { getHeader }),
    undefined,
  );
  assert.equal(
    (
      await inspectRiskPayment({ ...input, obligations: [] }, config, {
        getHeader,
      })
    )?.status,
    "SKIPPED",
  );
  assert.equal(
    (
      await inspectRiskPayment(
        input,
        { ...config, endpoint: "https://risk.example/data?key=secret" },
        { getHeader },
      )
    )?.status,
    "UNAVAILABLE",
  );
  const governed = { ...config, governance: true };
  const denied = await inspectRiskPayment(input, governed, {
    getHeader,
    readApproval: async () => ({ ...approval, approved: false }),
  });
  assert.equal(denied?.status, "DENIED");
  assert.ok(verifyBundle(createBundle(input, [], [], undefined, denied)));
  assert.equal(
    (
      await inspectRiskPayment(input, governed, {
        getHeader,
        readApproval: async () => ({
          ...approval,
          sourceId: sourceIdForEndpoint(url + "/other"),
        }),
      })
    )?.status,
    "UNAVAILABLE",
  );
  assert.equal(gets, 0);
  assert.ok(
    sameRiskResource(url, url.replace("risk.example", "RISK.EXAMPLE:443")),
  );
  assert.equal(sameRiskResource(url, url + "/free"), false);
});

test("bad terms, upstream errors and unsigned success responses never contribute paid data", async () => {
  let gets = 0;
  const trace = await inspectRiskPayment(input, config, {
    getHeader: async () => {
      gets++;
      return paymentHeader({
        statusCode: 200,
        headersDistinct: { "payment-required": ["irrelevant"] },
      });
    },
  });
  assert.equal(trace?.status, "UNAVAILABLE");
  const failed = await inspectRiskPayment(input, config, {
    getHeader: async () => "malformed",
    assess: async () => {
      throw new Error("invalid");
    },
  });
  assert.equal(failed?.status, "UNAVAILABLE");
  assert.equal(gets, 1);
  assert.ok(verifyBundle(createBundle(input, [], [], undefined, trace)));
});

test("public callers cannot select a paid URL or bypass configured governance", async (t) => {
  env(t, {
    RUNWAY_X402_RESOURCE_URL: undefined,
    RUNWAY_RISK_SOURCE_URL: undefined,
    RUNWAY_GOVERNANCE_ACCOUNT: undefined,
    RUNWAY_GOVERNANCE_REGISTRY: undefined,
    RUNWAY_GOVERNANCE_RPC_URL: undefined,
    RUNWAY_ADVERSARY_ENS_NAME: undefined,
    RUNWAY_MODEL: undefined,
  });
  const { POST } = await import("../apps/web/app/api/evaluate/route.ts");
  const call = async () => {
    const response = await POST(
      new Request("http://localhost/api/evaluate", {
        method: "POST",
        body: JSON.stringify({
          input,
          x402ResourceUrl: "https://unselected.example",
        }),
      }),
    );
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await call()).bundle.riskPayment, undefined);
  process.env.RUNWAY_X402_RESOURCE_URL = url;
  process.env.RUNWAY_RISK_SOURCE_URL = url;
  const both = await call();
  assert.equal(both.bundle.riskPayment?.status, "UNAVAILABLE");
  assert.equal(both.bundle.riskSource, undefined);
  assert.deepEqual(both.evaluatedInput, input);
});
