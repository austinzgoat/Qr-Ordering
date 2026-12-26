import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { OWNER, OWNER_FILE } from "./helpers.ts";

test("the first owner opens their link and chooses a password", async ({ page }) => {
  // The server under test has no TABLE_SECRET, so its links are made from the word it uses for trying things out.
  const token = createHmac("sha256", "only for trying it out on this computer").update("first-owner/tondo").digest("base64url").slice(0, 32);
  await page.goto(`/staff/welcome/${token}`);
  await expect(page.getByRole("heading", { name: "Welcome to Tondo" })).toBeVisible();
  await page.getByLabel("Your name").fill(OWNER.name);
  await page.getByLabel("Email or username").fill(OWNER.login);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  await page.context().storageState({ path: OWNER_FILE });

  await page.goto(`/staff/welcome/${token}`);
  await expect(page.getByText("This link has been used or has run out")).toBeVisible();
});
