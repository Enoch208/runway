import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { verifyBundle } from "../../packages/evidence/index.ts";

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

  await nav.getByRole("link", {name:"Activity & evidence"}).click();
  const ready = page.waitForEvent("download");
  await page.getByRole("button", {name:"Download evidence"}).click();
  const download = await ready;
  const path = await download.path();
  expect(path).toBeTruthy();
  const bundle = JSON.parse(await readFile(path!, "utf8"));
  expect(verifyBundle(bundle)).toBe(true);
  expect(bundle.anchor).toBe("LOCAL_ONLY");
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
