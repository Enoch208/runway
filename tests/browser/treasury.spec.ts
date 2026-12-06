import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { applyRiskSource } from "../../packages/agents/risk-source.ts";
import { evaluateSimulation } from "../../packages/agents/evaluate.ts";
import { createBundle, verifyBundle } from "../../packages/evidence/index.ts";

test("the archived decision compares all trade sizes and opens the ordered ledger evidence", async ({ page }) => {
  await page.goto("/workspace#settled");
  const plans = page.getByLabel("Compare a plan under the same stress");
  const shortfall = page.getByRole("status").filter({ hasText: "Worst modeled shortfall" });
  await expect(plans.locator("option")).toHaveCount(13);
  await expect(plans).toHaveValue("5244558");
  await expect(shortfall).toContainText("0 test USDC");
  await plans.selectOption("5116655");
  await expect(shortfall).toContainText("0.003 test USDC");
  await plans.selectOption("0");
  await expect(shortfall).toContainText("0.123 test USDC");
  await plans.selectOption("10000000");
  await expect(shortfall).toContainText("0 test USDC");

  await page.getByRole("link", { name: "Invoice experiment" }).click();
  const followups = page.getByRole("region", { name: "What happened after the swap?" });
  await expect(followups.getByText("Hold", { exact: true })).toBeVisible();
  await expect(followups.getByText("Escalate", { exact: true })).toBeVisible();
  await expect(followups.getByText(/Strategist invalid/)).toBeVisible();
  await expect(followups.getByText("0.268121 test USDC")).toBeVisible();
  await expect(followups.getByRole("link", { name: "Decision record" })).toHaveCount(2);
  const amount = followups.getByLabel("Invoice amount in test USDC");
  await expect(followups.getByText("Swap HBAR for settlement", { exact: true })).toBeVisible();
  await amount.fill("0.124243");
  await expect(followups.getByText("Hold current reserves", { exact: true })).toBeVisible();
  await amount.fill("0.124244");
  await expect(followups.getByText("Swap HBAR for settlement", { exact: true })).toBeVisible();
  await amount.fill("0.50");
  await expect(followups.getByText("Escalate to operator", { exact: true })).toBeVisible();
  await amount.fill("0.0000001");
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await followups.getByText(/Did the agents help across 128 synthetic treasuries/).click();
  await expect(followups.getByText(/The roles changed 31 opening decisions/)).toBeVisible();

  await page.getByRole("link", { name: "Recorded approval", exact: true }).click();
  await expect(page.getByRole("link", { name: "HCS decision" })).toHaveAttribute("href", /topics\/0\.0\.11763100\/messages\/1$/);
  await expect(page.getByRole("link", { name: "View swap on HashScan" })).toHaveAttribute("href", /0\.0\.11758747-1796565267-672140911$/);
  await expect(page.getByRole("link", { name: "HCS execution" })).toHaveAttribute("href", /topics\/0\.0\.11763100\/messages\/2$/);
});

test("an operator can start a sandbox, restrict it and independently replay its evidence", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: /Start.*demo/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Test operator");
  await dialog.getByRole("button", { name: /Start.*demo/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Policy center" }).click();
  await page.getByLabel("Trade cap (HBAR)", {exact:true}).fill("0");
  await page.getByRole("button", {name:"Save policy"}).click();
  await page.reload();
  await expect(page.getByLabel("Trade cap (HBAR)", {exact:true})).toHaveValue(/^0(?:\.0+)?$/);

  await nav.getByRole("link", {name:"Decision explorer"}).click();
  await page.getByRole("button", {name:"Compare with agents"}).click();
  await expect(page.getByText("Specialist evaluation · Degraded")).toBeVisible();
  await expect(page.getByText("Supplemental risk source · Not configured")).toBeVisible();

  await nav.getByRole("link", {name:"Activity & evidence"}).click();
  const ready = page.waitForEvent("download");
  await page.getByRole("button", {name:"Download evidence"}).click();
  const download = await ready;
  const path = await download.path();
  expect(path).toBeTruthy();
  const bundle = JSON.parse(await readFile(path!, "utf8"));
  expect(verifyBundle(bundle)).toBe(true);
  expect(bundle.anchor).toBe("LOCAL_ONLY");
  const bytes = await readFile(path!);
  const artifactHash = createHash("sha256").update(bytes).digest("hex");
  await expect(page.getByText(artifactHash, { exact: true })).toBeVisible();
  expect(bundle.result.decision).toBe("ESCALATE");
  expect(bundle.roleTraces.map((t: {status: string}) => t.status)).toEqual(["UNAVAILABLE", "UNAVAILABLE"]);
});

test("mobile navigation opens the dated payment editor without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({width:390, height:844});
  await page.goto("/workspace");
  await page.getByRole("button", {name:"Open navigation"}).click();
  await page.getByRole("link", {name:"Payments", exact:true}).filter({visible:true}).click();
  await page.getByRole("button", {name:"Add payment"}).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Obligation name").fill("Test invoice");
  await dialog.getByLabel("Amount (test units)").fill("12.25");
  await dialog.getByRole("button", {name:"Save payment"}).click();
  await expect(page.getByRole("cell", {name:"Test invoice", exact:true})).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBe(0);
});

test("the evidence view explains unavailable ENS configuration", async ({ page }) => {
  await page.goto("/workspace#evidence");
  await page.getByRole("button", { name: "Check ENS records" }).click();
  await expect(page.getByText("RUNWAY has no agent name configured.")).toBeVisible();
});

test("a governed simulation shows the consumed stress and downloads its replayable evidence", async ({
  page,
  request,
}) => {
  const sourceUrl = "https://risk.example/invoices";
  const { id } = createRequire(
    new URL("../../packages/agents/package.json", import.meta.url),
  )("ethers");
  // No project-owned deployment exists. Exercise the UI with a controlled registry response.
  const approval = {
    approved: true,
    chainId: 11155111,
    blockNumber: "432",
    blockHash: "0x" + "ab".repeat(32),
    registry: "0x" + "12".repeat(20),
    account: "0x" + "34".repeat(20),
    sourceId: id(sourceUrl),
  };
  await page.route("**/api/evaluate", async (route) => {
    const { input } = route.request().postDataJSON();
    const source = await applyRiskSource(
      input,
      sourceUrl,
      async () => approval,
      async () => {
        const response = await request.get("/api/risk/invoice-stress");
        expect(response.ok()).toBeTruthy();
        return response.json();
      },
    );
    const analysis = await evaluateSimulation(source.input, null);
    const bundle = createBundle(
      analysis.evaluatedInput,
      analysis.candidateInputsTinybars,
      analysis.traces,
      source.trace,
    );
    await route.fulfill({ json: { ...analysis, bundle } });
  });
  await page.goto("/workspace#decision");
  await page.getByRole("button", { name: "Compare with agents" }).click();
  await expect(
    page.getByText("Tested an extra invoice of 25% against every candidate."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Finalized Sepolia block 432" }),
  ).toHaveAttribute(
    "href",
    "https://sepolia.etherscan.io/block/" + approval.blockHash,
  );
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Activity & evidence" })
    .click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download evidence" }).click();
  const path = await (await downloading).path();
  const bundle = JSON.parse(await readFile(path!, "utf8"));
  expect(bundle.riskSource.status).toBe("APPLIED");
  expect(verifyBundle(bundle)).toBe(true);

  // An operator can re-evaluate from the inspector while the evidence view stays mounted.
  approval.approved = false;
  await page.getByRole("button", { name: "Show agent inspector" }).click();
  const response = page.waitForResponse(
    (res) => new URL(res.url()).pathname === "/api/evaluate",
  );
  await page.getByRole("button", { name: "Run specialist evaluation" }).click();
  const denied = (await (await response).json()).bundle;
  expect(denied.riskSource.status).toBe("DENIED");
  await expect(page.getByText(denied.digest, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close agent inspector" }).click();
  const updated = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download evidence" }).click();
  const latest = JSON.parse(
    await readFile((await (await updated).path())!, "utf8"),
  );
  expect(latest.digest).toBe(denied.digest);
  expect(verifyBundle(latest)).toBe(true);
});

test("the evidence view reads the x402 fee payer without a wallet and clears stale results", async ({
  page,
}) => {
  let available = true;
  await page.route("**/api/testnet/x402", (route) =>
    route.fulfill(
      available
        ? {
            json: {
              network: "hedera:testnet",
              scheme: "exact",
              x402Version: 2,
              feePayer: "0.0.7162784",
              observedAt: "2026-12-05T08:03:46Z",
            },
          }
        : { status: 503, json: { error: "unavailable" } },
    ),
  );
  await page.goto("/workspace#evidence");
  const check = page.getByRole("button", { name: "Check payment support" });
  await check.click();
  await expect(
    page.getByText("Exact payments · fee payer 0.0.7162784"),
  ).toBeVisible();
  available = false;
  await check.click();
  await expect(
    page.getByText("Blocky402 testnet support is unavailable."),
  ).toBeVisible();
  await expect(
    page.getByText("Exact payments · fee payer 0.0.7162784"),
  ).toHaveCount(0);
});

test("a declined x402 offer stays visible in the operator's replayable evidence", async ({
  page,
}) => {
  await page.route("**/api/evaluate", async (route) => {
    const { input } = route.request().postDataJSON();
    const observed = {
      mode: "READ_ONLY" as const,
      spentAtomic: "0" as const,
      observedAt: new Date().toISOString(),
      status: "QUOTED" as const,
      endpoint: "https://risk.example/paid",
      paymentRequiredSha256: "5".repeat(64),
      policy: { asset: "0.0.0", payTo: "0.0.12345", maxPriceAtomic: "499" },
      assessment: {
        decision: "DECLINED" as const,
        reason: "The exact amount exceeds the per-request cap.",
        network: "hedera:testnet",
        asset: "0.0.0",
        amount: "500",
        payTo: "0.0.12345",
        feePayer: "0.0.7162784",
      },
    };
    const analysis = await evaluateSimulation(
      input,
      null,
      async () => observed,
    );
    const bundle = createBundle(
      input,
      [],
      analysis.traces,
      undefined,
      analysis.riskPayment,
    );
    await route.fulfill({ json: { ...analysis, bundle } });
  });
  await page.goto("/workspace#decision");
  await page.getByRole("button", { name: "Compare with agents" }).click();
  await expect(page.getByText("x402 risk data · Offer declined")).toBeVisible();
  await expect(
    page.getByText(/The exact amount exceeds the per-request cap/),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Activity & evidence" })
    .click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download evidence" }).click();
  const file = await (await downloading).path();
  const bundle = JSON.parse(await readFile(file!, "utf8"));
  expect(bundle.riskPayment.spentAtomic).toBe("0");
  expect(verifyBundle(bundle)).toBe(true);
});

test("prepare the current decision and download the exact local commitment artifact", async ({ page }) => {
  await page.goto("/workspace#evidence");
  await page.getByRole("button", {name: "Prepare decision commitment"}).click();
  await expect(page.getByText("Decision · Prepared locally")).toBeVisible();
  await expect(page.getByText("Execution · Unavailable for a simulation")).toBeVisible();
  const ready = page.waitForEvent("download");
  await page.getByRole("button", {name: "Download evidence"}).click();
  const download = await ready;
  const raw = await readFile((await download.path())!);
  const hash = createHash("sha256").update(raw).digest("hex");
  await expect(page.getByText(hash, {exact: true})).toBeVisible();
  await page.getByText("Inspect proposed HCS message").click();
  const messageText = await page.locator("details").filter({hasText:"Inspect proposed HCS message"}).locator("code").innerText();
  expect(messageText).toContain(hash);
  expect(Buffer.byteLength(messageText)).toBeLessThanOrEqual(1024);
  expect(verifyBundle(JSON.parse(raw.toString("utf8")))).toBe(true);
});

test("operator downloads the HCS-14 identity and sees when a fresh lookup fails", async ({ page }) => {
  await page.goto("/workspace#evidence");
  const check = page.getByRole("button", { name: "Check Hedera identity" });
  await check.click();
  await expect(page.getByText("Local identifier · No RUNWAY testnet profile configured.")).toBeVisible();
  const ready = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download identity report" }).click();
  const download = await ready;
  const saved = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(saved.binding.status).toBe("NOT_CONFIGURED");
  expect(saved.subject.uaid).toMatch(/^uaid:aid:/);
  await expect(page.getByText(saved.subject.uaid, { exact: true })).toBeVisible();
  await page.route("**/api/agents/adversary/identity", route => route.fulfill({
    status: 503, json: { ...saved, binding: { status: "UNAVAILABLE", reason: "Profile binding unavailable." } },
  }));
  await check.click();
  await expect(page.getByText("Profile binding unavailable.")).toBeVisible();
  await expect(page.getByText("Local identifier · No RUNWAY testnet profile configured.")).toHaveCount(0);
});
