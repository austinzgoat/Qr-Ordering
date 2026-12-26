import { expect, test } from "@playwright/test";
import { addDish, newTable, phoneAt, staffScreen } from "./helpers.ts";

/** These change the whole restaurant, so they run after everything else. */
test("closing for now and extra charges reach the phones at once", async ({ browser }) => {
  const staff = await staffScreen(browser, "/staff/settings");
  const { link } = await newTable(staff, "51");
  const phone = await phoneAt(browser, link);
  await addDish(phone, "Margherita");

  await staff.getByRole("button", { name: "Close for now" }).click();
  await staff.getByLabel("Message for guests (optional)").fill("Back after the holiday!");
  await staff.getByRole("button", { name: "Close now" }).click();
  await expect(phone.getByRole("status").filter({ hasText: "Back after the holiday!" })).toBeVisible();
  await phone.getByRole("link", { name: /View basket/ }).click();
  await expect(phone.getByRole("button", { name: /Place order/ })).toBeDisabled();
  await staff.getByRole("button", { name: "Open again" }).click();
  await expect(phone.getByRole("button", { name: /Place order/ })).toBeEnabled();

  await staff.getByLabel("Service charge, %").fill("5");
  await staff.getByLabel("Tax, %").fill("8");
  await staff.getByRole("switch", { name: "Menu prices already include tax" }).click();
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(phone.getByRole("button", { name: "Place order 180,306₫" })).toBeVisible();
  await expect(phone.getByText("Service charge 5%")).toBeVisible();

  await staff.getByLabel("Phone").fill("028 1234 5678");
  await staff.getByRole("button", { name: "Save" }).click();
  await phone.getByRole("link", { name: "Back" }).click();
  await expect(phone.getByRole("link", { name: "028 1234 5678" })).toHaveAttribute("href", "tel:02812345678");
});
