import test from "node:test";
import assert from "node:assert/strict";
import { configuredProvider } from "../packages/agents/provider.ts";

test("a local role uses a schema and sends its request only to the configured loopback endpoint", async (t) => {
  const endpoint = "http://127.0.0.1:1234/v1/chat/completions";
  const request = t.mock.method(
    globalThis,
    "fetch",
    async (url: RequestInfo | URL, init: RequestInit = {}) => {
      assert.equal(String(url), endpoint);
      assert.equal(init.redirect, "error");
      assert.equal(new Headers(init.headers).has("authorization"), false);
      const body = JSON.parse(String(init.body));
      assert.equal(body.response_format.type, "json_schema");
      assert.equal(body.response_format.json_schema.name, "Strategist");
      assert.deepEqual(body.response_format.json_schema.schema.required, [
        "amounts",
        "reason",
      ]);
      return Response.json({
        model: "local-test",
        choices: [{ message: { content: '{"amounts":[],"reason":"HOLD"}' } }],
      });
    },
  );
  const provider = configuredProvider({
    RUNWAY_MODEL: "local-test",
    RUNWAY_MODEL_ENDPOINT: endpoint,
  });
  assert.deepEqual((await provider!.ask("Strategist", {})).value, {
    amounts: [],
    reason: "HOLD",
  });
  assert.equal(request.mock.callCount(), 1);
});

test("a remote provider requires HTTPS and a configured key", () => {
  assert.equal(configuredProvider({ RUNWAY_MODEL: "test" }), null);
  for (const endpoint of [
    "http://192.0.2.1/v1",
    "http://127.0.0.1.example/v1",
    "http://127.0.0.1@remote.example/v1",
  ]) {
    assert.throws(
      () =>
        configuredProvider({
          RUNWAY_MODEL: "test",
          RUNWAY_MODEL_ENDPOINT: endpoint,
        }),
      /Invalid configured/,
    );
  }
});
