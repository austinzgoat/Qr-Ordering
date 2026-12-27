import { type Browser, expect, type Page } from "@playwright/test";

export const OWNER = { name: "Mai", login: "mai", password: "correct horse" };
export const OWNER_FILE = "test-results/owner.json";

/** The staff screen on the counter. Printing is caught, because a test has no printer. */
export async function staffScreen(browser: Browser, path = "/staff/orders", options: { signedIn?: boolean; width?: number; height?: number } = {}): Promise<Page> {
  const { signedIn = true, width = 1280, height = 800 } = options;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: false, hasTouch: false, storageState: signedIn ? OWNER_FILE : undefined });
  await context.addInitScript(() => {
    const printed: string[] = [];
    Object.assign(window, { printed });
    window.print = () => {
      const paper = document.body.lastElementChild as HTMLElement;
      const page = [...document.head.querySelectorAll("style")].find((style) => style.textContent?.startsWith("@page"))!;
      printed.push(`${page.textContent}\n${paper.innerText}`);
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

export const printed = (page: Page) => page.evaluate(() => (window as unknown as { printed: string[] }).printed);

/** A table of its own for one test, so tests can run side by side. */
export async function newTable(staff: Page, label: string): Promise<{ id: string; link: string }> {
  const headers = { Origin: new URL(staff.url()).origin };
  const added = await staff.request.post("/api/staff/tables", { data: { labels: [label] }, headers });
  expect(added.ok()).toBe(true);
  const { tables } = (await (await staff.request.get("/api/staff/tables")).json()) as { tables: { id: string; label: string; token: string }[] };
  const { id, token } = tables.find((table) => table.label === label)!;
  return { id, link: `/t/tondo/${token}` };
}

export async function phoneAt(browser: Browser, link: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  await page.getByRole("dialog").getByRole("button", { name: "Dine in", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  return page;
}

export async function addDish(phone: Page, dish: string, { option, note }: { option?: string; note?: string } = {}) {
  await phone.getByRole("link", { name: `Add ${dish} to basket` }).click();
  if (option) await phone.getByText(option, { exact: true }).click();
  if (note) await phone.getByLabel("Note for the kitchen").fill(note);
  await phone.getByRole("button", { name: "Add to basket" }).click();
  await expect(phone.getByRole("heading", { name: dish, level: 3 })).toBeVisible();
}

export async function placeOrder(phone: Page): Promise<number> {
  await phone.getByRole("link", { name: /View basket/ }).click();
  await phone.getByRole("button", { name: /Place order/ }).click();
  await expect(phone.getByRole("heading", { name: "Order placed" })).toBeVisible();
  const text = await phone.getByText(/^Order \d+$/).first().innerText();
  return Number(text.replace(/\D/g, ""));
}
