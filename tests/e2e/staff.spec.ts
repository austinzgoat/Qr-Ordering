import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { addDish, newTable, OWNER, phoneAt, placeOrder, printed, staffScreen } from "./helpers.ts";

const card = (page: Awaited<ReturnType<typeof staffScreen>>, order: number) => page.locator(`article[data-order="${order}"]`);

test("an order shows on the staff screen at once, is accepted, printed for the kitchen and brought out", async ({ browser }) => {
  const staff = await staffScreen(browser);
  const { link } = await newTable(staff, "31");
  const phone = await phoneAt(browser, link);
  await addDish(phone, "Margherita", { option: "Large, 31 cm", note: "Cut into 8 slices" });
  await addDish(phone, "Peach iced tea");
  const number = await placeOrder(phone);

  const order = card(staff, number);
  await expect(order).toContainText("Table 31");
  await expect(order).toContainText("Large, 31 cm");
  await expect(order).toContainText("Cut into 8 slices");
  // What is as usual only takes up room on the board.
  await expect(order).not.toContainText("Classic, puffy edge");
  await expect(staff).toHaveTitle(/^\(\d+\) Orders/);

  await order.getByRole("button", { name: "Accept" }).click();
  await expect(staff.locator('section[data-status="accepted"]').locator(`article[data-order="${number}"]`)).toBeVisible();
  await expect(phone.getByText("Accepted")).toBeVisible();

  await order.getByRole("button", { name: "Print" }).click();
  await expect(order.getByRole("button", { name: "Print again" })).toBeVisible();
  const [ticket] = await printed(staff);
  for (const text of ["Table 31", `Order ${number}`, "Dine in", "Margherita", "Large, 31 cm", "Classic, puffy edge", "Cut into 8 slices", "Peach iced tea"]) expect(ticket).toContain(text);
  expect(ticket).not.toContain("Printed again");
  expect(ticket).not.toContain("₫");
  expect(ticket).toMatch(/@page { size: 80mm \d+mm; margin: 0; }/);

  await order.getByRole("button", { name: "Ready", exact: true }).click();
  await expect(phone.getByText("Ready")).toBeVisible();
  await order.getByRole("button", { name: "Completed" }).click();
  await expect(order).toHaveCount(0);

  await staff.getByRole("button", { name: "All orders" }).click();
  await staff.getByLabel("Search orders").fill("31");
  await staff.getByRole("button", { name: `Open order ${number}` }).first().click();
  await expect(staff.getByRole("dialog", { name: "Table 31" })).toContainText("Accepted by Mai");
});

test("one dish is rejected with a reason, and the guest reads it on the phone", async ({ browser }) => {
  const staff = await staffScreen(browser);
  const { link } = await newTable(staff, "32");
  const phone = await phoneAt(browser, link);
  await addDish(phone, "Pepperoni");
  await addDish(phone, "Tiramisu");
  const number = await placeOrder(phone);

  const order = card(staff, number);
  await order.getByRole("button", { name: "Reject Tiramisu" }).click();
  const dialog = staff.getByRole("dialog", { name: "Reject Tiramisu?" });
  await expect(dialog.getByRole("button", { name: "Reject dish" })).toBeDisabled();
  await dialog.getByLabel("Too busy right now").check();
  await dialog.getByLabel("Add something (optional)").fill("Fresh ones are ready at 8");
  await dialog.getByRole("button", { name: "Reject dish" }).click();
  await expect(dialog).toBeHidden();
  await expect(order).toContainText("Rejected: Too busy right now. Fresh ones are ready at 8");
  await expect(order).toContainText("189,000₫");

  const news = phone.getByRole("dialog");
  await expect(news).toContainText("Tiramisu");
  await expect(news).toContainText("Fresh ones are ready at 8");
  // Colours only count once it has faded in.
  await news.evaluate((dialog) => Promise.all(dialog.getAnimations({ subtree: true }).map(({ finished }) => finished)));
  expect((await new AxeBuilder({ page: phone }).analyze()).violations).toEqual([]);
  await news.getByRole("button", { name: "OK" }).click();
  await phone.goto(`${link}/basket`);
  await expect(phone.getByText("To pay at the counter").locator("..")).toContainText("189,000₫");

  await order.getByRole("button", { name: "Accept" }).click();
  await order.getByRole("button", { name: "Print" }).click();
  await expect.poll(async () => (await printed(staff)).length).toBe(1);
  expect((await printed(staff))[0]).not.toContain("Tiramisu");
});

test("a whole order is rejected in the staff's own words, and can be taken back", async ({ browser }) => {
  const staff = await staffScreen(browser);
  const { link } = await newTable(staff, "33");
  const phone = await phoneAt(browser, link);
  await addDish(phone, "Garden marinara");
  const number = await placeOrder(phone);
  await card(staff, number).getByRole("button", { name: "Reject", exact: true }).click();
  const dialog = staff.getByRole("dialog", { name: `Reject order ${number}?` });
  await dialog.getByLabel("Another reason").check();
  await expect(dialog.getByRole("button", { name: "Reject order" })).toBeDisabled();
  await dialog.getByLabel("What should the guest know?").fill("The oven needs 20 minutes");
  await dialog.getByRole("button", { name: "Reject order" }).click();
  await expect(card(staff, number)).toHaveCount(0);

  await expect(phone.getByRole("dialog")).toContainText("The oven needs 20 minutes");
  await phone.getByRole("dialog").getByRole("button", { name: "OK" }).click();
  await expect(phone.getByRole("heading", { name: `Order ${number}` })).toBeVisible();
  await expect(phone.getByText("Order placed")).toHaveCount(0);

  await staff.goto("/staff/orders?view=all");
  await staff.getByRole("button", { name: `Open order ${number}` }).first().click();
  await staff.getByRole("button", { name: "Take back the rejection" }).click();
  await expect(phone.getByRole("heading", { name: "Order placed" })).toBeVisible();
});

test("tables are added, their codes downloaded, printed, switched off and deleted", async ({ browser }) => {
  const staff = await staffScreen(browser, "/staff/tables");
  await staff.getByRole("button", { name: "Add tables" }).click();
  await staff.getByLabel("Numbers or names").fill("41-42, Terrace 1");
  await staff.getByRole("button", { name: "Add 3 tables" }).click();
  await expect(staff.getByRole("button", { name: /^Table 42/ })).toBeVisible();
  await staff.getByRole("button", { name: /^Table 41/ }).click();

  const table = staff.getByRole("dialog", { name: "Table 41" });
  const waiting = staff.waitForEvent("download");
  await table.getByRole("button", { name: "Download picture (PNG)" }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe("table-41.png");
  const { data, width, height } = PNG.sync.read(await readFile(await download.path()));
  const link = jsQR(new Uint8ClampedArray(data), width, height)!.data;
  expect(link).toMatch(/^http:\/\/localhost:8799\/t\/tondo\/[\w-]{16,}$/);

  const phone = await phoneAt(browser, link);
  await expect(phone.getByRole("banner")).toContainText("Table 41");
  await expect(table).toContainText("1 phone");
  await table.getByRole("switch", { name: "QR code works" }).click();
  await expect(phone.getByText("This table isn't taking orders by phone right now.")).toBeVisible();
  await table.getByRole("switch", { name: "QR code works" }).click();
  await phone.reload();
  await expect(phone.getByRole("heading", { name: "Margherita" })).toBeVisible();
  await table.getByRole("button", { name: "Delete table" }).click();
  await staff.getByRole("dialog", { name: "Delete Table 41?" }).getByRole("button", { name: "Delete table" }).click();
  await expect(staff.getByRole("button", { name: /^Table 41/ })).toHaveCount(0);

  await staff.getByRole("button", { name: "Print QR cards" }).click();
  const cards = staff.getByRole("dialog", { name: "Print QR cards" });
  // Another test can add a table right now, and then not all of them are ticked any more.
  await expect(async () => {
    await cards.getByLabel("All tables").click();
    await expect(cards.getByRole("button", { name: /^Print \d+ card/ })).toBeDisabled({ timeout: 300 });
  }).toPass();
  await cards.getByLabel("Table 42").check();
  await cards.getByLabel("Terrace 1").check();
  await cards.getByRole("button", { name: "Print 2 cards" }).click();
  await expect.poll(async () => (await printed(staff)).length).toBe(1);
  const [sheet] = await printed(staff);
  expect(sheet).toContain("size: 210mm 297mm");
  for (const text of ["Table 42", "Terrace 1", "Scan to order", "Quét mã để gọi món"]) expect(sheet).toContain(text);
});

test("a dish with a photo and its own options goes on the menu, sells out and comes off again", async ({ browser }) => {
  const staff = await staffScreen(browser, "/staff/menu?view=options");
  const { link } = await newTable(staff, "34");
  const phone = await phoneAt(browser, link);

  await staff.getByRole("link", { name: "Add options" }).click();
  await staff.getByRole("textbox", { name: "What can the guest choose?, English" }).fill("Pickles");
  await staff.getByRole("textbox", { name: "Choice 1, English" }).fill("With pickles");
  await staff.getByRole("textbox", { name: "Choice 2, English" }).fill("Without pickles");
  await staff.getByRole("button", { name: "Save options" }).click();
  await expect(staff.getByRole("heading", { name: /^Pickles/ })).toBeVisible();

  await staff.getByRole("button", { name: "Dishes" }).click();
  await staff.getByRole("link", { name: "Add dish" }).click();
  const photo = new PNG({ width: 900, height: 600 });
  for (let index = 0; index < photo.data.length; index += 4) photo.data.set([200, 120, 60, 255], index);
  await staff.getByLabel("Picture of the dish").setInputFiles({ name: "burger.png", mimeType: "image/png", buffer: PNG.sync.write(photo) });
  await expect(staff.getByRole("button", { name: "Change picture" })).toBeVisible();
  await staff.getByRole("textbox", { name: "Name, English" }).fill("House burger");
  await staff.getByRole("textbox", { name: "Description, English" }).fill("Beef and pickles.");
  await staff.getByLabel("Price (₫)").fill("145000");
  await expect(staff.getByLabel("Price (₫)")).toHaveValue("145,000");
  await staff.getByLabel("Category").selectOption({ label: "Sides" });
  await staff.getByRole("button", { name: "Use one from another dish" }).click();
  await staff.getByRole("button", { name: "Pickles", exact: true }).click();
  // Anything else is typed right here, whatever kind of food it is.
  await staff.getByRole("button", { name: "Write your own option" }).click();
  await staff.getByRole("textbox", { name: "What can the guest choose?, English" }).fill("Choose a bun");
  await staff.getByRole("textbox", { name: "Choice 1, English" }).fill("Sesame");
  await staff.keyboard.press("Enter");
  await staff.keyboard.type("Brioche");
  await staff.getByLabel("Extra cost of Brioche (₫)").fill("10000");
  await staff.keyboard.press("Tab");
  await staff.getByRole("textbox", { name: "Choice 2, English" }).press("Enter");
  await staff.getByRole("button", { name: "Done Choose a bun" }).click();
  // The third one was left empty, and that is said instead of losing it.
  await staff.getByRole("button", { name: "Add to menu" }).click();
  await expect(staff.getByRole("alert")).toHaveText("Every choice needs a name and a price. The price can be 0.");
  await staff.getByRole("button", { name: "Remove Choice 3" }).click();
  await staff.getByRole("button", { name: "Add to menu" }).click();
  await expect(staff.getByRole("link", { name: /House burger/ })).toBeVisible();

  // The phone was open all along.
  await expect(phone.getByRole("heading", { name: "House burger" })).toBeVisible();
  await phone.getByRole("link", { name: "Add House burger to basket" }).click();
  await expect(phone.getByText("Please ask our staff which allergens this contains.")).toBeVisible();
  await expect.poll(() => phone.locator("main img").first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(300);
  await expect(phone.getByRole("group", { name: "Choose a bun" })).toBeVisible();
  await phone.getByText("Without pickles").click();
  await phone.getByText("Brioche").click();
  await phone.getByRole("button", { name: "Add to basket" }).click();

  await staff.getByRole("switch", { name: "House burger is available" }).click();
  await phone.getByRole("link", { name: /View basket/ }).click();
  await expect(phone.getByText("Sold out", { exact: true })).toBeVisible();
  await expect(phone.getByRole("button", { name: /Place order/ })).toBeDisabled();
  await staff.getByRole("switch", { name: "House burger is available" }).click();
  await expect(phone.getByRole("button", { name: /Place order 155,000₫/ })).toBeEnabled();

  await staff.getByRole("link", { name: /House burger/ }).click();
  await staff.getByRole("button", { name: "Delete dish" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Delete dish" }).click();
  await expect(staff.getByRole("link", { name: /House burger/ })).toHaveCount(0);
  await expect(phone.getByRole("button", { name: /Place order/ })).toBeDisabled();
});

test("dishes are put in another order and get a label, and the phones show it at once", async ({ browser }) => {
  const staff = await staffScreen(browser, "/staff/menu");
  const { link } = await newTable(staff, "36");
  const phone = await phoneAt(browser, link);
  await staff.getByRole("link", { name: /^Basil lemonade/ }).scrollIntoViewIfNeeded();
  const names = staff.locator("section", { has: staff.getByRole("heading", { name: /^Drinks/ }) }).locator("li strong");
  const before = await names.allInnerTexts();
  const last = staff.getByRole("button", { name: `Move ${before.at(-1)}`, exact: true });
  await last.scrollIntoViewIfNeeded();
  const [from, to] = [await last.boundingBox(), await staff.getByRole("button", { name: `Move ${before[0]}`, exact: true }).boundingBox()];
  await staff.mouse.move(from!.x + 12, from!.y + 20);
  await staff.mouse.down();
  await staff.mouse.move(to!.x + 12, to!.y + 10, { steps: 8 });
  await staff.waitForTimeout(100);
  await staff.mouse.up();
  await expect(names).toHaveText([before.at(-1)!, ...before.slice(0, -1)]);
  await phone.getByRole("button", { name: "Drinks" }).or(phone.getByRole("link", { name: "Drinks" })).first().click();
  await expect(phone.locator("article h3").first()).toHaveText(before.at(-1)!);
  // The same with the keyboard, one place at a time.
  for (let place = 1; place < before.length; place++) {
    await last.press("ArrowDown");
    await expect(names.nth(place)).toHaveText(before.at(-1)!);
  }
  await expect(names).toHaveText(before);
  await staff.reload();
  await expect(names).toHaveText(before);

  await staff.getByRole("link", { name: /^Basil lemonade/ }).click();
  await staff.getByLabel("Label", { exact: true }).selectOption({ label: "Signature" });
  await staff.getByRole("button", { name: "Save dish" }).click();
  const dish = phone.getByRole("article").filter({ has: phone.getByRole("heading", { name: "Basil lemonade" }) });
  await expect(dish.getByText("Signature")).toBeVisible();
  await staff.getByRole("link", { name: /^Basil lemonade/ }).click();
  await staff.getByLabel("Label", { exact: true }).selectOption({ label: "Your own words" });
  await staff.getByRole("textbox", { name: "Your own label, English" }).fill("Made this morning");
  await staff.getByRole("button", { name: "Save dish" }).click();
  await expect(dish.getByText("Made this morning")).toBeVisible();
  await staff.getByRole("link", { name: /^Basil lemonade/ }).click();
  await staff.getByLabel("Label", { exact: true }).selectOption({ label: "None" });
  await staff.getByRole("button", { name: "Save dish" }).click();
  await expect(dish.getByText("Made this morning")).toHaveCount(0);
});

test("the tables are drawn from above, pop out, open, and can be put where they really stand", async ({ browser }) => {
  const staff = await staffScreen(browser, "/staff/tables");
  const { link } = await newTable(staff, "37");
  const table = staff.getByRole("button", { name: /^Table 37/ });
  await expect(table).toHaveAccessibleName("Table 37, Free");
  await expect(table.getByText("37", { exact: true })).toBeVisible();
  const phone = await phoneAt(browser, link);
  await addDish(phone, "Caprese");
  await placeOrder(phone);
  await expect(table).toHaveAccessibleName(/^Table 37, .*₫/);
  await table.hover();
  await expect.poll(() => table.locator("> span").first().evaluate((body) => getComputedStyle(body).scale)).toBe("1.16");
  await table.click();
  await expect(staff.getByRole("dialog", { name: "Table 37" }).getByRole("button", { name: "Paid, clear table" })).toBeVisible();
  await staff.keyboard.press("Escape");

  await staff.getByRole("button", { name: "Change the floor plan" }).click();
  const spot = staff.getByRole("button", { name: "Table 37", exact: true });
  await spot.scrollIntoViewIfNeeded();
  const start = (await spot.boundingBox())!;
  await staff.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await staff.mouse.down();
  await staff.mouse.move(start.x + start.width / 2 + 60, start.y + start.height / 2 - 40, { steps: 6 });
  await staff.mouse.up();
  await expect.poll(async () => (await spot.boundingBox())!.x).toBeGreaterThan(start.x + 40);
  await staff.getByRole("button", { name: "Long", exact: true }).click();
  await staff.getByRole("group", { name: "Seats" }).getByRole("button", { name: "Increase" }).click();
  await staff.getByRole("group", { name: "Seats" }).getByRole("button", { name: "Increase" }).click();
  const seats = Number(await staff.getByRole("group", { name: "Seats" }).getByRole("status").innerText());
  // Each chair, the table top and the ring around it.
  await expect(spot.locator("rect")).toHaveCount(seats + 2);
  await staff.getByRole("button", { name: "Area", exact: true }).click();
  await staff.getByLabel("Name on the drawing").fill("Garden");
  expect((await new AxeBuilder({ page: staff }).analyze()).violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html.slice(0, 160))])).toEqual([]);
  await staff.getByRole("button", { name: "Save", exact: true }).click();
  await expect(staff.getByText("Floor plan saved")).toBeVisible();
  await staff.reload();
  await expect(table.locator("rect")).toHaveCount(seats + 2);
  await expect(staff.getByText("Garden")).toBeVisible();

  // Back as it was, for whoever comes next.
  await staff.getByRole("button", { name: "Change the floor plan" }).click();
  await staff.getByRole("button", { name: "Garden" }).press("Delete");
  await staff.getByRole("button", { name: "Save", exact: true }).click();
  await expect(staff.getByText("Garden")).toHaveCount(0);
  await staff.getByRole("button", { name: "List", exact: true }).click();
  await expect(table).toContainText("₫");
});

test("an invited waiter chooses a password, sees only their own pages, and is out as soon as the account is off", async ({ browser }) => {
  const staff = await staffScreen(browser, "/staff/team");
  await staff.getByRole("button", { name: "Add someone" }).click();
  await staff.getByLabel("Name", { exact: true }).fill("Minh");
  await staff.getByLabel("Email or username").fill("minh@example.com");
  await staff.getByRole("button", { name: "Make the link" }).click();
  const link = await staff.getByText(/\/staff\/welcome\//).innerText();
  await staff.getByRole("button", { name: "Done" }).click();

  const waiter = await staffScreen(browser, link, { signedIn: false });
  await waiter.getByLabel("Password").fill("pizza-pizza");
  await waiter.getByRole("button", { name: "Create account" }).click();
  await expect(waiter.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(waiter.getByRole("navigation").getByRole("link")).toHaveText(["", /Orders/, "Tables", "Menu"]);
  await waiter.goto("/staff/settings");
  await expect(waiter).toHaveURL(/\/staff\/orders$/);

  await staff.getByRole("button", { name: /^Minh/ }).click();
  await staff.getByRole("switch", { name: "Account is active" }).click();
  await expect(waiter.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  await waiter.getByLabel("Email or username").fill("minh@example.com");
  await waiter.getByLabel("Password").fill("pizza-pizza");
  await waiter.getByRole("button", { name: "Sign in" }).click();
  await expect(waiter.getByText("That name or password isn't right.")).toBeVisible();

  await staff.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await staff.getByRole("button", { name: "Activity" }).click();
  await expect(staff.getByText("Switched off the account of Minh")).toBeVisible();
});

test("the overview adds up, and the sales can be looked at by day, week and month", async ({ browser }) => {
  const staff = await staffScreen(browser);
  const { link } = await newTable(staff, "35");
  const phone = await phoneAt(browser, link);
  await addDish(phone, "Caprese");
  const number = await placeOrder(phone);
  await card(staff, number).getByRole("button", { name: "Accept" }).click();
  await staff.getByRole("link", { name: "Overview" }).click();
  await expect(staff.getByRole("button", { name: /Table 35/ })).toContainText("Accepted");
  await expect(staff.getByText("Today's sales").locator("..")).toContainText(/[1-9][\d,]+₫/);
  await staff.getByRole("button", { name: "Show as table" }).click();
  await expect(staff.getByRole("row", { name: /^Today/ })).toContainText("₫");
  await staff.getByRole("link", { name: "Sales" }).click();
  for (const period of ["Week", "Month", "Day"]) {
    await staff.getByRole("button", { name: period, exact: true }).click();
    await expect(staff.getByRole("heading", { name: period === "Day" ? "Sales by hour" : "Sales by day" })).toBeVisible();
    await expect(staff.getByText("Caprese").first()).toBeVisible();
  }
});

for (const [path, heading] of [
  ["", "Today"], ["/orders", "Orders"], ["/orders?view=all", "Orders"], ["/tables", "Tables"], ["/tables?view=list", "Tables"], ["/menu", "Menu"], ["/menu?view=options", "Menu"],
  ["/menu/dish/margherita", "Margherita"], ["/menu/dish/new", "Add dish"], ["/menu/options/extras", "Extra toppings"], ["/sales", "Sales"], ["/team", "Staff"], ["/settings", "Settings"],
] as const) {
  test(`/staff${path} fits a computer, a tablet and a phone, and can be used by everyone`, async ({ browser }) => {
    const staff = await staffScreen(browser, `/staff${path}`);
    await expect(staff.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    for (const [width, height] of [[1440, 900], [820, 1180], [360, 740]] as const) {
      await staff.setViewportSize({ width, height });
      expect(await staff.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect((await new AxeBuilder({ page: staff }).analyze()).violations.map(({ id, nodes }) => [width, id, nodes.map(({ html }) => html.slice(0, 160))])).toEqual([]);
    }
  });
}

test("a wrong password gets nowhere, and the sign-in form can be used by everyone", async ({ browser }) => {
  const staff = await staffScreen(browser, "/staff/orders", { signedIn: false });
  await staff.getByLabel("Email or username").fill(OWNER.login);
  await staff.getByLabel("Password").fill("not this one");
  await staff.getByRole("button", { name: "Sign in" }).click();
  await expect(staff.getByRole("alert")).toHaveText("That name or password isn't right.");
  expect((await new AxeBuilder({ page: staff }).analyze()).violations).toEqual([]);
  await staff.getByLabel("Password").fill(OWNER.password);
  await staff.getByRole("button", { name: "Sign in" }).click();
  await expect(staff.getByRole("heading", { name: "Orders" })).toBeVisible();
});
