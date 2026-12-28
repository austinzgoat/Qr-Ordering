import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";
import tables from "../../restaurants/tondo/tables.json" with { type: "json" };

/** Each test sits at its own table, so tests can run side by side. */
const link = (table: number) => `/t/tondo/${tables[table - 1]!.token}`;

async function sitDown(browser: Browser, table: number, mode: "Dine in" | "Take away" = "Dine in"): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(link(table));
  await page.getByRole("dialog").getByRole("button", { name: mode, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  return page;
}

async function add(page: Page, dish: string) {
  await page.getByRole("link", { name: `Add ${dish} to basket` }).click();
  await page.getByRole("button", { name: "Add to basket" }).click();
  await expect(page.getByRole("heading", { name: dish, level: 3 })).toBeVisible();
}

test("scanning shows the menu blurred until the guest chooses dine in or take away", async ({ page }) => {
  await page.goto(link(1));
  const dialog = page.getByRole("dialog", { name: "Welcome to Tondo" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Table 1")).toBeVisible();
  // How the menu looks is a choice for later.
  await expect(page.locator("main [aria-pressed]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Tiếng Việt" }).click();
  await expect(page.getByRole("dialog", { name: "Chào mừng đến Tondo" })).toBeVisible();
  await page.getByRole("button", { name: "한국어" }).click();
  await page.getByRole("button", { name: "포장", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("heading", { name: "마르게리타" })).toBeVisible();
  // Once chosen, the page only says whose table it is.
  await expect(page.getByRole("banner")).toContainText("1번 테이블");
  await expect(page.getByText("포장")).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: "마르게리타" })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("two dishes sit on every row, with every picture loaded", async ({ browser }) => {
  const page = await sitDown(browser, 2);
  for (const width of [320, 360, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 800 });
    const cards = page.locator("section").first().locator("li:has(article)");
    const [first, second, third] = await Promise.all([0, 1, 2].map((index) => cards.nth(index).boundingBox()));
    expect(first!.y).toBe(second!.y);
    expect(third!.y).toBeGreaterThan(first!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  for (const picture of await page.locator("main img").all()) {
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeGreaterThan(0);
  }
});

test("the menu can be shown two per row, as a list or with more per row, and stays that way", async ({ browser }) => {
  const page = await sitDown(browser, 12);
  const views = page.getByRole("group", { name: "Menu view" });
  await expect(views.getByRole("button")).toHaveCount(3);
  await expect(views.getByRole("button", { name: "Two dishes per row" })).toHaveAttribute("aria-pressed", "true");
  const cards = page.locator("section").first().locator("li:has(article)");
  const inFirstRow = () => cards.evaluateAll((all) => all.filter((card) => card.getBoundingClientRect().top === all[0]!.getBoundingClientRect().top).length);
  const description = page.getByText("Tomato, fresh mozzarella and basil leaves.");

  for (const [name, few, many] of [["List", 1, 1], ["More dishes per row", 3, 4], ["Two dishes per row", 2, 2]] as const) {
    await views.getByRole("button", { name }).click();
    await expect(views.getByRole("button", { pressed: true })).toHaveAccessibleName(name);
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await inFirstRow(), `${name} at ${width}`).toBe(width < 560 ? few : many);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await expect(description).toHaveCount(name === "More dishes per row" ? 0 : 1);
  }

  // It holds for every category, for the search, after a dish and after a reload.
  await views.getByRole("button", { name: "List" }).click();
  await page.getByRole("button", { name: "Drinks" }).click();
  expect(await inFirstRow()).toBe(1);
  await page.getByRole("link", { name: "Add Cola to basket" }).click();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Cola", level: 3 })).toBeVisible();
  expect(await inFirstRow()).toBe(1);
  await page.reload();
  await expect(views.getByRole("button", { pressed: true })).toHaveAccessibleName("List");
  await page.getByRole("button", { name: "Search the menu" }).click();
  await page.getByRole("searchbox").fill("tea");
  await views.getByRole("button", { name: "More dishes per row" }).click();
  await page.getByRole("link", { name: "Add Peach iced tea to basket" }).click();
  await expect(page.getByRole("heading", { name: "Peach iced tea", level: 1 })).toBeVisible();
});

test("one row of categories covers food and drinks, and each shows only its own", async ({ browser }) => {
  const page = await sitDown(browser, 10);
  const tabs = page.getByRole("navigation", { name: "Categories" }).getByRole("button");
  await expect(tabs).toHaveText(["All", "Pizza", "Sides", "Dessert", "Drinks"]);
  const headings = page.getByRole("heading", { level: 2 });
  await expect(headings).toHaveText(["Pizza", "Sides", "Dessert", "Drinks"]);
  await tabs.filter({ hasText: "Drinks" }).click();
  await expect(headings).toHaveText(["Drinks"]);
  await expect(page.getByRole("heading", { name: "Cola" })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Margherita" })).toHaveCount(0);
  await tabs.filter({ hasText: "All" }).click();
  await expect(page.getByRole("heading", { name: "Margherita" })).toBeInViewport();
});

test("phones at one table share a basket, and another table does not see it", async ({ browser }) => {
  const [ana, ben, other] = await Promise.all([sitDown(browser, 3), sitDown(browser, 3), sitDown(browser, 4)]);

  await ana.getByRole("link", { name: "Add Margherita to basket" }).click();
  await ana.getByText("Pepperoni", { exact: true }).click();
  await ana.getByLabel("Note for the kitchen").fill("Cut into 8 slices");
  await expect(ana.getByRole("button", { name: "Add to basket" })).toContainText("194,000₫");
  await ana.getByRole("button", { name: "Add to basket" }).click();

  await expect(ben.getByText(/^Guest \d added Margherita$/)).toBeVisible();
  await ben.getByRole("link", { name: /View basket, 1 item/ }).click();
  await expect(ben.getByText("Pepperoni", { exact: true })).toBeVisible();
  await expect(ben.getByText("Cut into 8 slices")).toBeVisible();
  await expect(ben.getByText(/^Added by Guest \d$/)).toBeVisible();

  await ben.getByRole("button", { name: "One more" }).click();
  await expect(ana.getByRole("link", { name: /View basket, 2 items, 388,000₫/ })).toBeVisible();
  await expect(other.getByRole("link", { name: /View basket/ })).toHaveCount(0);

  await ana.getByRole("link", { name: /View basket/ }).click();
  await ana.getByRole("button", { name: "Place order" }).click();
  for (const phone of [ana, ben]) {
    await expect(phone.getByRole("heading", { name: "Order placed" })).toBeVisible();
    await expect(phone.getByText("When you're done with your food, please pay at the counter.")).toBeVisible();
  }

  await ben.getByRole("link", { name: "Order more" }).click();
  await add(ben, "Tiramisu");
  await ben.getByRole("link", { name: /View basket, 1 item/ }).click();
  await expect(ben.getByText("Already ordered")).toBeVisible();
  await expect(ben.getByText("388,000₫").last()).toBeVisible();
});

test("two people pressing Place order together send one order", async ({ browser }) => {
  const [ana, ben] = await Promise.all([sitDown(browser, 5), sitDown(browser, 5)]);
  await add(ana, "Pepperoni");
  await Promise.all([ana, ben].map((phone) => phone.getByRole("link", { name: /View basket, 1 item/ }).click()));
  const before = await ana.getByRole("heading", { name: /^Order \d+$/ }).count();

  // Hold both requests until both phones have sent theirs, so neither sees the other's order first.
  let sent = 0;
  let release = () => {};
  const both = new Promise<void>((done) => (release = done));
  for (const phone of [ana, ben]) {
    await phone.route("**/commands", async (route) => {
      if (++sent === 2) release();
      await both;
      await route.continue();
    });
    await phone.getByRole("button", { name: "Place order" }).click();
  }
  for (const phone of [ana, ben]) {
    await expect(phone.getByRole("heading", { name: "Order placed" })).toBeVisible();
    await phone.getByRole("link", { name: "See everything we ordered" }).click();
    await expect(phone.getByRole("heading", { name: /^Order \d+$/ })).toHaveCount(before + 1);
  }
});

test("a phone that lost its connection catches up when it returns", async ({ browser }) => {
  const [ana, ben] = await Promise.all([sitDown(browser, 6), sitDown(browser, 6)]);
  await ben.context().setOffline(true);
  await add(ana, "Garden marinara");
  await ben.getByRole("link", { name: "Add Pepperoni to basket" }).click();
  await ben.getByRole("button", { name: "Add to basket" }).click();
  await expect(ben.getByText("That didn't go through. Check your connection and try again.")).toBeVisible();
  await ben.context().setOffline(false);
  await ben.getByRole("button", { name: "Add to basket" }).click();
  await expect(ben.getByRole("link", { name: /View basket, 2 items/ })).toBeVisible({ timeout: 15_000 });
  // Live updates are back too, without the guest doing anything.
  await add(ana, "Bulgogi");
  await expect(ben.getByRole("link", { name: /View basket, 3 items/ })).toBeVisible({ timeout: 15_000 });
});

test("signs follow what is chosen, and the filter and search find dishes", async ({ browser }) => {
  const page = await sitDown(browser, 7);
  await page.getByRole("link", { name: "Add Margherita to basket" }).click();
  await expect(page.getByRole("heading", { name: "Margherita", level: 1 })).toBeVisible();
  await expect(page.getByText("Vegetarian", { exact: true })).toBeVisible();
  await page.getByText("Pepperoni", { exact: true }).click();
  await expect(page.getByText("Vegetarian", { exact: true })).toHaveCount(0);
  await page.getByRole("group", { name: "Crust" }).getByText("Gluten-free").click();
  await expect(page.getByRole("radio", { name: /^Gluten-free/ })).toBeChecked();
  await expect(page.getByRole("listitem").getByText("Gluten-free")).toBeVisible();
  await expect(page.getByText("Contains milk, mustard.")).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();

  await page.getByRole("button", { name: "Dietary needs" }).click();
  await page.getByRole("switch", { name: "Vegan" }).click();
  await page.getByRole("button", { name: /^Show \d+ dishes$/ }).click();
  await expect(page.getByRole("heading", { name: "Marinara" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pepperoni" })).toHaveCount(0);
  await page.getByRole("button", { name: "Dietary needs: Vegan" }).click();
  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Search the menu" }).click();
  await page.getByRole("searchbox").fill("mushroom");
  await expect(page.getByRole("heading", { level: 3 }).first()).toContainText(/mushroom/i);
  await page.getByRole("searchbox").fill("zzz");
  await expect(page.getByText("Nothing on the menu matches “zzz”.")).toBeVisible();
});

test("the menu reopens where the guest left it", async ({ browser }) => {
  const page = await sitDown(browser, 8);
  await page.getByRole("button", { name: "Dessert" }).click();
  await expect(page.getByRole("heading", { name: "Tiramisu" })).toBeInViewport();
  for (const leave of ["Back", "Add"]) {
    await page.getByRole("link", { name: "Add Tiramisu to basket" }).click();
    await expect(page.getByRole("heading", { name: "Tiramisu", level: 1 })).toBeInViewport();
    if (leave === "Back") await page.getByRole("link", { name: "Back" }).click();
    else await page.getByRole("button", { name: "Add to basket" }).click();
    await expect(page.getByRole("heading", { name: "Tiramisu", level: 3 })).toBeInViewport();
  }
});

test("the number of a new dish travels to the cart and is counted there", async ({ browser }) => {
  const page = await sitDown(browser, 11);
  const badge = page.getByRole("link", { name: /View basket/ }).locator("[data-changed]");
  await add(page, "Margherita");
  await expect(badge).toHaveText("1");
  await page.getByRole("link", { name: "Add Pepperoni to basket" }).click();
  await page.getByRole("button", { name: "One more" }).click();
  await page.getByRole("button", { name: "Add to basket" }).click();
  await expect(badge).toHaveText("3");
  await expect(page.getByRole("link", { name: /View basket, 3 items/ })).toBeVisible();
});

test("a guest can rate the restaurant once they have ordered", async ({ browser }) => {
  const [ana, ben] = await Promise.all([sitDown(browser, 12), sitDown(browser, 12)]);
  await add(ana, "Tiramisu");
  await ana.getByRole("link", { name: /View basket/ }).click();
  await expect(ana.getByRole("group", { name: "Rate Tondo" })).toHaveCount(0);
  await ana.getByRole("button", { name: "Place order" }).click();
  await ana.getByRole("button", { name: "4 stars" }).click();
  const sheet = ana.getByRole("dialog", { name: "Rate Tondo" });
  await expect(sheet.getByRole("button", { name: "4 stars" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "5 stars" }).click();
  await sheet.getByLabel("Name").fill("Ana");
  await sheet.getByLabel("Review").fill("Lovely tiramisu");

  // Nothing typed is lost when the connection drops.
  await ana.context().setOffline(true);
  await sheet.getByRole("button", { name: "Send review" }).click();
  await expect(sheet.getByRole("alert")).toBeVisible();
  await ana.context().setOffline(false);
  await expect(sheet.getByLabel("Review")).toHaveValue("Lovely tiramisu");
  await sheet.getByRole("button", { name: "Send review" }).click();
  await expect(ana.getByText("Thanks for your review.")).toBeVisible();
  await ana.getByRole("link", { name: "See everything we ordered" }).click();
  await expect(ana.getByText("Thanks for your review.")).toBeVisible();

  await ben.getByRole("link", { name: "See everything we ordered" }).click();
  await expect(ben.getByRole("button", { name: "4 stars" })).toBeVisible();
  await expect(ben.getByText("Lovely tiramisu")).toHaveCount(0);
});

test("a code that belongs to no table explains what to do", async ({ page }) => {
  await page.goto("/t/tondo/not-a-real-table");
  await expect(page.getByRole("heading", { name: "We don't recognise this QR code." })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Scan the QR code on your table" })).toBeVisible();
});

test("every screen passes the automatic accessibility checks", async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  const check = async (screen: string) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect.soft(violations.map(({ id, nodes }) => `${screen}: ${id} ${nodes[0]?.target.join(" ")}`)).toEqual([]);
  };
  await page.goto(link(9));
  await expect(page.getByRole("dialog")).toBeVisible();
  await check("welcome");
  await page.getByRole("button", { name: "Dine in", exact: true }).click();
  await check("menu");
  await page.getByRole("button", { name: "More dishes per row" }).click();
  await check("menu with more dishes per row");
  await page.getByRole("button", { name: "List", exact: true }).click();
  await check("menu as a list");
  await page.getByRole("button", { name: "Dietary needs" }).click();
  await check("filter");
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: "Add Margherita to basket" }).click();
  await check("dish");
  await page.getByRole("button", { name: "Add to basket" }).click();
  await page.getByRole("link", { name: /View basket/ }).click();
  await check("basket");
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByRole("heading", { name: "Order placed" })).toBeVisible();
  await check("placed");
  await page.getByRole("button", { name: "5 stars" }).click();
  await check("review");
  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page.getByText("Thanks for your review.")).toBeVisible();
  await check("reviewed");
});
