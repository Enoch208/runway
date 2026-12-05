import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { ReadyRehearsal } from "../../packages/hedera/src/rehearsal.ts";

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
