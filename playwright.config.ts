import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3136";
export default defineConfig({
  testDir: "./tests/browser",
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    channel: process.env.RUNWAY_TEST_BROWSER || undefined,
    reducedMotion: "reduce",
    trace: "retain-on-failure"
  },
  webServer: {
    command: "pnpm --filter @runway/web exec next start --hostname 127.0.0.1 --port 3136",
    url: baseURL,
    env: {
      RUNWAY_ADVERSARY_SERVICE_URL: "", RUNWAY_HCS14_PROFILE_ACCOUNT_ID: "", RUNWAY_HCS14_PROFILE_TOPIC_ID: "",
      RUNWAY_MODEL: "", RUNWAY_MODEL_API_KEY: "",
      RUNWAY_ADVERSARY_ENS_NAME: "", RUNWAY_ADVERSARY_MESSAGE_KEY: "", RUNWAY_RISK_SOURCE_URL: "", RUNWAY_X402_RESOURCE_URL: ""
    },
    timeout: 30_000
  }
});
