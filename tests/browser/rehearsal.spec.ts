import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { ReadyRehearsal } from "../../packages/hedera/src/rehearsal.ts";
import { prepareApprovalReview } from "../../packages/hedera/src/approval-review.ts";

test("rehearse both deadlines at one testnet block and mark the quote historical at expiry", async ({
  page,
}) => {
  const sample: ReadyRehearsal = JSON.parse(
    await readFile(
      new URL("../../evidence/testnet-rehearsal.json", import.meta.url),
      "utf8",
    ),
  );
  await page.clock.install({ time: new Date(sample.quote.observedAt) });
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  await page.route("**/api/testnet/rehearsal?*", (route) => {
    requests++;
    expect(route.request().method()).toBe("GET");
    expect(new URL(route.request().url()).searchParams.get("accountId")).toBe(
      sample.accountId,
    );
    return route.fulfill(
      requests === 1
        ? { json: sample }
        : {
            status: 503,
            json: { status: "UNAVAILABLE", reasons: ["QUOTE_EXPIRED"] },
          },
    );
  });
  await page.goto("/workspace");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("link", { name: "Testnet rehearsal" })
    .filter({ visible: true })
    .click();
  const run = page.getByRole("button", { name: "Run rehearsal" });
  await run.click();
  const comparison = page.getByRole("region", {
    name: "Invoice deadline comparison",
  });
  await expect(comparison.getByText("Hold reserves")).toBeVisible();
  await expect(comparison.getByText("Propose a swap")).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: "Testnet block " + sample.quote.blockNumber,
    }),
  ).toHaveAttribute(
    "href",
    "https://testnet.mirrornode.hedera.com/api/v1/blocks/" +
      sample.quote.blockNumber,
  );
  await expect(page.getByText("Fresh quote", { exact: true })).toBeVisible();
  await page.clock.fastForward(30_001);
  await expect(page.getByText("Historical quote")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBe(0);
  await run.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Rehearsal unavailable",
  );
  await expect(comparison).toHaveCount(0);
  expect(requests).toBe(2);
  const account = page.getByLabel("Public testnet account");
  await account.fill("0.0.invalid");
  await run.click();
  expect(
    await account.evaluate(
      (input: HTMLInputElement) => input.validity.patternMismatch,
    ),
  ).toBe(true);
  expect(requests).toBe(2);
});

test("inspect both agent decisions and download the exact read-only replay", async ({
  page,
}) => {
  const sample = JSON.parse(
    await readFile(
      new URL("../../evidence/testnet-agent-rehearsal.json", import.meta.url),
      "utf8",
    ),
  );
  await page.clock.install({ time: new Date(sample.preflight.checkedAt) });
  const approvalReview = prepareApprovalReview(sample);
  // Serve the captured response as it would have appeared before the router deadline.
  approvalReview.blockers = approvalReview.blockers.filter((reason) => reason !== "QUOTE_EXPIRED");
  let requests = 0;
  await page.route("**/api/testnet/rehearsal", async (route) => {
    expect(route.request().method()).toBe("POST");
    const body = route.request().postDataJSON();
    expect(body.accountId).toBe(sample.request.accountId);
    expect(body.deadline).toBe(sample.request.deadline);
    requests++;
    if (requests === 1) {
      expect(body.maxTradeTinybars).toBe(sample.policy.maxTradeTinybars);
      return route.fulfill({ json: { status: "READY", artifact: sample, approvalReview } });
    }
    return route.fulfill({
      status: 503,
      json: { status: "UNAVAILABLE", reasons: ["REFRESH_UNAVAILABLE"] },
    });
  });
  await page.goto("/workspace#rehearsal");
  await page
    .getByLabel("Public testnet account")
    .fill(sample.request.accountId);
  const run = page.getByRole("button", { name: "Run with agents" });
  await run.click();
  const result = page.getByRole("region", { name: "Agent rehearsal result" });
  await expect(
    result.getByText("Agent-assisted", { exact: true }),
  ).toBeVisible();
  await expect(
    result.getByText("Contract-call simulation · passed"),
  ).toBeVisible();
  const review = result.getByRole("region", { name: "Swap approval review" });
  await expect(review.getByText("Review blocked")).toBeVisible();
  await expect(review.getByText("This account is a public demo account.")).toBeVisible();
  await expect(review.getByText(approvalReview.reviewDigest!, { exact: true })).toBeVisible();
  await expect(review.getByText("2 HBAR")).toBeVisible();
  await expect(review.getByText(/quote has expired/)).toHaveCount(0);
  await page.clock.fastForward(30_001);
  await expect(review.getByText(/quote has expired/)).toBeVisible();
  await result.getByText("Inspect exact router call").click();
  await expect(
    result.getByText(sample.preflight.call.data, { exact: true }),
  ).toBeVisible();
  const ready = page.waitForEvent("download");
  await result.getByRole("button", { name: "Download replay" }).click();
  const saved = JSON.parse(
    await readFile((await (await ready).path())!, "utf8"),
  );
  expect(saved).toEqual(sample);
  await page.getByLabel("Maximum swap (HBAR)").fill("0");
  await expect(result).toHaveCount(0);
  await run.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "REFRESH_UNAVAILABLE",
  );
  expect(requests).toBe(2);
});
