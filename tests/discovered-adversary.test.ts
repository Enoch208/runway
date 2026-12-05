import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeDemoInput } from "../packages/domain/index.ts";
import { evaluateSimulation } from "../packages/agents/evaluate.ts";
import type { RoleProvider } from "../packages/agents/provider.ts";
import { discoveredProvider } from "../packages/agents/discovered-provider.ts";
import {
  allowedEndpoint,
  publicAddress,
} from "../packages/agents/https-endpoint.ts";
import {
  createRequest,
  parseServiceRequest,
  signRoleReply,
  verifyProof,
  acceptRoleReply,
  serviceSigner,
  SEPOLIA,
  type Identity,
} from "../packages/agents/adversary-protocol.ts";
import { POST as challengeRoute } from "../apps/web/app/api/agents/adversary/challenge/route.ts";
import { createBundle, verifyBundle } from "../packages/evidence/index.ts";

const name = "adversary.fixture.eth";
const origin = "https://adversary.example";
const key = serviceSigner("0x" + randomBytes(32).toString("hex"));
const record: Identity = {
  name,
  endpoint: origin + "/v1",
  signer: key.address,
  chainId: SEPOLIA,
  blockNumber: "300",
  blockHash: "0x" + "12".repeat(32),
};
const service: RoleProvider = {
  model: "test-adversary",
  async ask(role) {
    assert.equal(role, "Adversary");
    return {
      model: "test-adversary",
      value: { obligationIndex: 0, extraBps: 4000, reason: "LATE_INVOICE" },
    };
  },
};
const strategist: RoleProvider = {
  model: "test-strategist",
  async ask(role) {
    assert.equal(
      role,
      "Strategist",
      "the local model must never substitute for the ENS Adversary",
    );
    return { model: "test-strategist", value: { amounts: [], reason: "HOLD" } };
  },
};

test("resolve, invoke, verify and replay a signed role; the next run follows a changed record", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "runway-ens-replay-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let current = record;
  const requests: string[] = [];
  const provider = discoveredProvider(
    { name, origin },
    strategist,
    async (selected) => {
      assert.equal(selected, name);
      return current;
    },
    async (url, message) => {
      requests.push(url.href);
      const req = parseServiceRequest(message, current);
      return signRoleReply(req, service, key);
    },
  );
  for (const path of ["/v1", "/v2"]) {
    current = { ...current, endpoint: origin + path };
    const result = await evaluateSimulation(makeDemoInput(), provider);
    assert.equal(result.status, "AI_EVALUATED");
    assert.equal(result.contribution.additionalScenarios, 1);
    const trace = result.traces[1];
    assert.equal(trace.ensProof?.challenge.endpoint, current.endpoint);
    assert.equal(trace.ensProof?.challenge.inputHash, trace.inputHash);
    verifyProof(
      trace.ensProof!,
      trace.inputHash,
      trace.model!,
      trace.outputHash!,
    );
    assert.throws(() =>
      verifyProof(
        trace.ensProof!,
        trace.inputHash,
        trace.model!,
        "0".repeat(64),
      ),
    );
    const bundle = createBundle(
      result.evaluatedInput,
      result.candidateInputsTinybars,
      result.traces,
    );
    assert.ok(verifyBundle(bundle));
    const file = join(dir, "decision.json");
    await writeFile(file, JSON.stringify(bundle));
    const replay = () =>
      spawnSync(
        process.execPath,
        ["packages/evidence/cli.ts", "replay", file],
        { encoding: "utf8" },
      );
    const valid = replay();
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(valid.stdout, /Verified signed Adversary reply/);
    const corrupted = structuredClone(result.traces);
    corrupted[1].ensProof!.challenge.blockNumber = "999";
    await writeFile(
      file,
      JSON.stringify(
        createBundle(
          result.evaluatedInput,
          result.candidateInputsTinybars,
          corrupted,
        ),
      ),
    );
    const invalid = replay();
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /Unexpected Adversary signer/);
  }
  assert.deepEqual(requests, [origin + "/v1", origin + "/v2"]);
});

test("a missing name, unapproved origin, or incorrect signer cannot add a stress case", async () => {
  const evaluate = async (
    resolve: () => Promise<Identity>,
    post: (url: URL, data: object) => Promise<unknown>,
  ) =>
    evaluateSimulation(
      makeDemoInput(),
      discoveredProvider({ name, origin }, strategist, resolve, post),
    );
  const never = async () => {
    throw new Error("unexpected endpoint invocation");
  };
  const missing = await evaluate(async () => {
    throw new Error("missing");
  }, never);
  assert.equal(missing.traces[1].status, "UNAVAILABLE");
  const denied = await evaluate(
    async () => ({ ...record, endpoint: "https://other.example/service" }),
    never,
  );
  assert.equal(denied.traces[1].status, "INVALID");
  const impostor = serviceSigner("0x" + randomBytes(32).toString("hex"));
  const bad = await evaluate(
    async () => record,
    async (_url, data) =>
      signRoleReply(parseServiceRequest(data, record), service, impostor),
  );
  assert.equal(bad.traces[1].status, "INVALID");
  for (const analysis of [missing, denied, bad]) {
    assert.equal(analysis.status, "DEGRADED");
    assert.equal(analysis.contribution.additionalScenarios, 0);
    assert.equal(analysis.traces[1].ensProof, undefined);
  }
});

test("signed replies are bound to the request nonce, context, endpoint, result and lifetime", async () => {
  let checked = false;
  const result = await evaluateSimulation(
    makeDemoInput(),
    discoveredProvider(
      { name, origin },
      strategist,
      async () => record,
      async (_url, data) => {
        const req = parseServiceRequest(data, record);
        const signed = await signRoleReply(req, service, key);
        assert.throws(() =>
          parseServiceRequest(
            { ...req, context: { ...req.context, holdShortfall: "1" } },
            record,
          ),
        );
        assert.throws(() =>
          parseServiceRequest(req, { ...record, endpoint: origin + "/wrong" }),
        );
        assert.throws(() =>
          acceptRoleReply(
            record,
            createRequest(record, req.context).challenge,
            signed,
          ),
        );
        assert.throws(() =>
          acceptRoleReply(
            { ...record, blockNumber: "301" },
            req.challenge,
            signed,
          ),
        );
        assert.throws(() =>
          acceptRoleReply(record, req.challenge, {
            ...signed,
            model: "another-model",
          }),
        );
        assert.throws(() =>
          acceptRoleReply(record, req.challenge, {
            ...signed,
            value: { ...signed.value, extraBps: 123 },
          }),
        );
        assert.throws(() =>
          acceptRoleReply(
            record,
            req.challenge,
            signed,
            req.challenge.expiresAt,
          ),
        );
        checked = true;
        return signed;
      },
    ),
  );
  assert.equal(checked, true);
  assert.equal(result.status, "AI_EVALUATED");
});

test("transport accepts only the configured HTTPS origin and public DNS answers", () => {
  assert.equal(allowedEndpoint(record.endpoint, origin).href, record.endpoint);
  for (const endpoint of [
    "http://adversary.example/v1",
    "https://example.com/v1",
    "https://adversary.example:8443/v1",
    "https://user@adversary.example/v1",
    "https://adversary.example/v1?secret=yes",
    "https://127.0.0.1/v1",
    "https://[::1]/v1",
  ]) {
    assert.throws(() => allowedEndpoint(endpoint, origin));
  }
  for (const host of [
    "127.0.0.1",
    "10.0.1.3",
    "169.254.169.254",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "192.0.2.2",
    "203.0.113.1",
  ]) {
    assert.equal(publicAddress(host), false, host);
  }
  assert.ok(publicAddress("1.1.1.1"));
});

test("the challenge HTTP handler signs a valid model reply and enforces the shared quota", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "runway-ens-service-"));
  const messageKey = "0x" + randomBytes(32).toString("hex");
  const identity = { ...record, signer: serviceSigner(messageKey).address };
  const env = {
    RUNWAY_ADVERSARY_MESSAGE_KEY: messageKey,
    RUNWAY_ADVERSARY_ENS_NAME: name,
    RUNWAY_ADVERSARY_SERVICE_URL: identity.endpoint,
    RUNWAY_MODEL: "test-adversary",
    RUNWAY_MODEL_ENDPOINT: "https://model.example/completions",
    RUNWAY_MODEL_API_KEY: "unit-test",
    RUNWAY_STATE_DIR: dir,
    RUNWAY_MODEL_EVALUATIONS_PER_HOUR: "1",
  };
  const previous = Object.fromEntries(
    Object.keys(env).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, env);
  t.after(async () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(dir, { recursive: true, force: true });
  });
  const model = t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(String(url), env.RUNWAY_MODEL_ENDPOINT);
    const reply = await service.ask("Adversary", {});
    return Response.json({
      model: reply.model,
      choices: [{ message: { content: JSON.stringify(reply.value) } }],
    });
  });
  const invoke = (url: URL, body: object) =>
    challengeRoute(
      new Request(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const provider = discoveredProvider(
    { name, origin },
    strategist,
    async () => identity,
    async (url, message) => {
      assert.equal((await invoke(url, {})).status, 400);
      const response = await invoke(url, message);
      assert.equal(response.status, 200);
      assert.equal((await invoke(url, message)).status, 429);
      return response.json();
    },
  );
  const result = await evaluateSimulation(makeDemoInput(), provider);
  assert.equal(result.status, "AI_EVALUATED");
  assert.equal(result.traces[1].ensProof?.signer, identity.signer);
  assert.equal(model.mock.callCount(), 1);
});
