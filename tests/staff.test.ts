import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { withLiveCodes } from "../restaurants/codes.ts";
import { restaurants } from "../restaurants/index.ts";
import { Platform } from "../server/data/platform.ts";
import { rangeOf } from "../server/data/sales.ts";
import type { StaffOrder } from "../shared/staff.ts";
import type { Selection } from "../shared/types.ts";
import { one, openRestaurant, pick, SECRET, two } from "./helpers.ts";

const soldOut = { reason: "soldOut" as const, text: "" };
const accept = { type: "status", status: "accepted" };

describe("answering an order", () => {
  it("shows the staff the table, the dishes and what the guest changed", async () => {
    const { phone, owner } = await openRestaurant();
    await (await phone()).order(pick("margherita", { choices: { size: ["large"], extras: ["olives"] }, note: "Cut into 8" }));
    const [order] = (await owner.get("/orders/open")).body.orders as StaffOrder[];
    expect(order).toMatchObject({ number: 1, status: "pending", table: { id: "t1", label: "1" }, total: 159_000 + 60_000 + 25_000, prints: 0 });
    expect(order!.lines[0]).toMatchObject({ quantity: 1, mode: "dineIn", note: "Cut into 8", name: { en: "Margherita" } });
    expect(order!.lines[0]!.options.map(({ group, name, usual }) => [group.en, name.en, usual])).toEqual([
      ["Size", "Large, 31 cm", false], ["Crust", "Classic, puffy edge", true], ["Extra toppings", "Black olives", false],
    ]);
  });

  it("accepts it, moves it along and remembers who did", async () => {
    const { phone, owner } = await openRestaurant();
    const guest = await phone();
    const { id } = await guest.order(pick("cola"));
    expect((await owner.post(`/orders/${id}`, { seen: "pending", change: accept })).body).toMatchObject({ status: "accepted", handled: { accepted: { by: "Mai" } } });
    expect((await guest.view()).orders[0]!.status).toBe("accepted");
    await owner.post(`/orders/${id}`, { seen: "accepted", change: { type: "status", status: "ready" } });
    await owner.post(`/orders/${id}`, { seen: "ready", change: { type: "status", status: "completed" } });
    expect((await owner.get("/orders/open")).body.orders).toEqual([]);
    expect((await owner.get("/orders")).body.orders[0].status).toBe("completed");
  });

  it("rejects one dish with a reason that reaches the phone, and takes it off the bill", async () => {
    const { phone, owner } = await openRestaurant();
    const guest = await phone();
    const order = await guest.order(pick("margherita"), pick("cola"));
    const change = { type: "rejectLines", lineIds: [order.lines[0]!.id], rejection: { reason: "other", text: "The oven is off" } };
    expect((await owner.post(`/orders/${order.id}`, { seen: "pending", change })).status).toBe(200);
    const seen = (await guest.view()).orders[0]!;
    expect(seen).toMatchObject({ status: "pending", total: 29_000 });
    expect(seen.lines.map((line) => line.rejected?.text)).toEqual(["The oven is off", undefined]);

    await owner.post(`/orders/${order.id}`, { seen: "pending", change: { type: "restoreLine", lineId: order.lines[0]!.id } });
    expect((await guest.view()).orders[0]).toMatchObject({ total: 188_000 });
  });

  it("turns the order down once every dish is, and brings it back whole", async () => {
    const { phone, owner } = await openRestaurant();
    const guest = await phone();
    const order = await guest.order(pick("margherita"), pick("cola"));
    const change = { type: "rejectLines", lineIds: order.lines.map(({ id }) => id), rejection: soldOut };
    expect((await owner.post(`/orders/${order.id}`, { seen: "pending", change })).body.status).toBe("rejected");
    const back = await owner.post(`/orders/${order.id}`, { seen: "rejected", change: { type: "status", status: "pending" } });
    expect(back.body).toMatchObject({ status: "pending", total: 188_000 });
    expect(back.body.lines.some((line: { rejected?: unknown }) => line.rejected)).toBe(false);
  });

  it("rejects a whole order only with a reason", async () => {
    const { phone, owner } = await openRestaurant();
    const guest = await phone();
    const { id } = await guest.order(pick("cola"));
    const reject = (rejection: unknown) => owner.post(`/orders/${id}`, { seen: "pending", change: { type: "reject", rejection } });
    expect((await reject(undefined)).status).toBe(422);
    expect((await reject({ reason: "other", text: " " })).status).toBe(422);
    expect((await reject(soldOut)).status).toBe(200);
    expect((await guest.view()).orders[0]).toMatchObject({ status: "rejected", rejected: soldOut });
  });

  it("does not let two people answer the same order differently", async () => {
    const { phone, owner } = await openRestaurant();
    const { id } = await (await phone()).order(pick("cola"));
    await owner.post(`/orders/${id}`, { seen: "pending", change: accept });
    const late = await owner.post(`/orders/${id}`, { seen: "pending", change: { type: "reject", rejection: soldOut } });
    expect(late).toMatchObject({ status: 409, body: { error: "changed", order: { status: "accepted" } } });
    // Both pressing "Accept" is no conflict.
    expect((await owner.post(`/orders/${id}`, { seen: "pending", change: accept })).status).toBe(200);
  });

  it("counts every print and does not tell the phones about it", async () => {
    const { phone, owner } = await openRestaurant();
    const guest = await phone();
    const { id } = await guest.order(pick("cola"));
    const { revision } = await guest.view();
    await owner.post(`/orders/${id}/printed`);
    expect((await owner.post(`/orders/${id}/printed`)).body.prints).toBe(2);
    expect((await guest.view()).revision).toBe(revision);
  });

  it("finds earlier orders by number and by table", async () => {
    const { phone, owner, clock } = await openRestaurant();
    for (const token of [one, two, two]) {
      await (await phone("guest-aaa", token)).order(pick("cola"));
      clock.now += 60_000;
    }
    const find = async (query: string) =>
      (await owner.get(`/orders?${query}`)).body.orders.map((order: StaffOrder) => [order.number, order.table.label]);
    expect(await find("text=%233")).toEqual([[3, "2"]]);
    expect(await find("text=table%202")).toEqual([[3, "2"], [2, "2"]]);
    expect(await find("text=2")).toEqual([[3, "2"], [2, "2"]]);
    expect(await find("status=completed")).toEqual([]);
    expect(await find("from=2027-01-06")).toEqual([]);
  });
});

describe("tables", () => {
  it("adds, renames, switches off and removes them", async () => {
    const { owner, phone, platform } = await openRestaurant();
    const tables = async () => (await owner.get("/tables")).body.tables;
    expect((await owner.post("/tables", { labels: ["13", "Terrace 1"] })).status).toBe(200);
    expect((await owner.post("/tables", { labels: ["14", "13"] })).body.error).toBe("taken");
    expect((await tables()).map(({ label }: { label: string }) => label)).toEqual([...Array.from({ length: 13 }, (_, n) => String(n + 1)), "Terrace 1"]);

    const terrace = (await tables()).at(-1);
    await phone("guest-aaa", terrace.token);
    await owner.send("PATCH", `/tables/${terrace.id}`, { disabled: true });
    expect(() => platform.service.open("tondo", terrace.token)).toThrow("tableOff");
    await owner.send("PATCH", `/tables/${terrace.id}`, { disabled: false, label: "Garden" });
    expect(platform.service.open("tondo", terrace.token).table.label).toBe("Garden");

    await owner.post(`/tables/${terrace.id}/code`);
    expect(() => platform.service.open("tondo", terrace.token)).toThrow("unknownTable");
    expect((await owner.send("DELETE", `/tables/${terrace.id}`)).status).toBe(200);
    expect(await tables()).toHaveLength(13);
  });

  it("shows what a table owes, and clears it for the next guests once every order is answered", async () => {
    const { owner, phone } = await openRestaurant();
    const guest = await phone();
    const { id } = await guest.order(pick("cola"));
    await guest.run({ type: "add", selection: pick("fries"), quantity: 2 });
    const table = async () => (await owner.get("/tables")).body.tables[0];
    expect(await table()).toMatchObject({ guests: 1, choosing: 2, bill: { total: 29_000 } });
    expect((await owner.post("/tables/t1/clear")).body.error).toBe("inUse");
    expect((await owner.send("DELETE", "/tables/t1")).body.error).toBe("inUse");
    await owner.post(`/orders/${id}`, { seen: "pending", change: accept });
    expect((await owner.post("/tables/t1/clear")).status).toBe(200);
    expect(await table()).toMatchObject({ guests: 0, choosing: 0, orders: [], bill: { total: 0 } });
    expect((await owner.get(`/orders/${id}`)).body.status).toBe("completed");
    await expect(guest.run({ type: "add", selection: pick("cola"), quantity: 1 })).rejects.toMatchObject({ code: "sessionEnded" });
  });
});

describe("the menu", () => {
  const dish = (change = {}) => ({
    category: "pizza", name: { en: "Truffle", vi: "", ko: "" }, description: { en: "", vi: "", ko: "" }, price: 250_000, image: "", groups: ["size"], ...change,
  });

  it("adds, changes and removes a dish, and phones get the new price", async () => {
    const { owner, phone, platform } = await openRestaurant();
    const { id } = (await owner.post("/menu/items", dish())).body;
    const guest = await phone();
    expect((await guest.order({ itemId: id, choices: { size: ["regular"] }, note: "" })).total).toBe(250_000);
    await owner.send("PUT", `/menu/items/${id}`, dish({ price: 260_000, category: "sides" }));
    const { menu } = platform.service.open("tondo", one).restaurant;
    expect(menu.items[id]!.price).toBe(260_000);
    expect(menu.categories.filter(({ items }) => items.includes(id)).map((category) => category.id)).toEqual(["sides"]);
    expect((await owner.send("DELETE", `/menu/items/${id}`)).status).toBe(200);
    await expect(guest.run({ type: "add", selection: { itemId: id, choices: {}, note: "" }, quantity: 1 })).rejects.toMatchObject({ code: "invalid" });
    // The old order still says what it was.
    expect((await guest.view()).orders[0]!.lines[0]!.name.en).toBe("Truffle");
    expect((await owner.get("/activity")).body.activity.map(({ what }: { what: string }) => what).slice(0, 3)).toEqual(["dishRemoved", "priceChanged", "dishAdded"]);
  });

  it("turns away what would break the menu", async () => {
    const { owner } = await openRestaurant();
    for (const wrong of [
      { name: { en: "", vi: "Có tên", ko: "" } }, { price: -1 }, { price: 1.5 }, { category: "nowhere" }, { groups: ["nothing"] },
      { image: "https://elsewhere.example/x" }, { image: "//elsewhere.example/x" },
    ]) expect((await owner.post("/menu/items", dish(wrong))).status, JSON.stringify(wrong)).toBe(422);
  });

  it("marks dishes and choices as sold out", async () => {
    const { owner, phone } = await openRestaurant();
    const guest = await phone();
    await owner.post("/menu/items/margherita/availability", { soldOut: true });
    await expect(guest.run({ type: "add", selection: pick("margherita"), quantity: 1 })).rejects.toMatchObject({ code: "soldOut" });
    await owner.post("/menu/items/margherita/availability", { soldOut: false });
    await owner.post("/menu/groups/extras/options/olives/availability", { soldOut: true });
    await expect(guest.run({ type: "add", selection: pick("margherita", { choices: { extras: ["olives"] } }), quantity: 1 })).rejects.toMatchObject({ code: "soldOut" });
    await guest.run({ type: "add", selection: pick("margherita"), quantity: 1 });
  });

  it("creates options for a dish", async () => {
    const { owner, platform } = await openRestaurant();
    const name = (en: string) => ({ en, vi: "", ko: "" });
    const options = [{ name: name("Mild"), price: 0, usual: true }, { name: name("Hot"), price: 5_000, usual: false, spicy: true }];
    const { id } = (await owner.post("/menu/groups", { name: name("How hot"), min: 1, max: 1, options })).body;
    const group = platform.service.open("tondo", one).restaurant.menu.groups[id]!;
    expect(group).toMatchObject({ defaults: [group.options[0]!.id], options: [{ name: { en: "Mild" } }, { price: 5_000, spicy: true }] });
    expect((await owner.post("/menu/groups", { name: name("Wrong"), min: 0, max: 3, options })).status).toBe(422);
    await owner.send("PUT", "/menu/items/cola", {
      category: "drinks", name: name("Cola"), description: name(""), price: 29_000, image: "/tondo/dishes/cola", groups: ["ice", id], allergens: [],
    });
    await owner.send("DELETE", `/menu/groups/${id}`);
    expect(platform.service.open("tondo", one).restaurant.menu.items.cola!.groups).toEqual(["ice"]);
  });

  it("saves options that were typed along with a dish, new ones and changed ones", async () => {
    const { owner, platform } = await openRestaurant();
    const menu = () => platform.service.open("tondo", one).restaurant.menu;
    const name = (en: string) => ({ en, vi: "", ko: "" });
    const spice = { name: name("How spicy?"), min: 1, max: 1, options: [{ name: name("Mild"), price: 0, usual: true }, { name: name("Hot"), price: 5_000, usual: false }] };
    const { id } = (await owner.post("/menu/items", dish({ groups: ["size", spice] }))).body;
    const [size, made] = menu().items[id]!.groups as [string, string];
    expect([size, menu().groups[made]!.name.en]).toEqual(["size", "How spicy?"]);
    const [mild, hot] = menu().groups[made]!.options;
    const changed = { ...spice, id: made, options: [{ ...spice.options[1]!, id: hot!.id, usual: true }, { ...spice.options[0]!, id: mild!.id, usual: false }] };
    expect((await owner.send("PUT", `/menu/items/${id}`, dish({ groups: [changed, "size"] }))).status).toBe(200);
    expect(menu().items[id]!.groups).toEqual([made, "size"]);
    expect(menu().groups[made]).toMatchObject({ defaults: [hot!.id], options: [{ id: hot!.id }, { id: mild!.id }] });
    expect((await owner.get("/activity")).body.activity.map(({ what }: { what: string }) => what).slice(0, 2).toSorted()).toEqual(["dishChanged", "optionsChanged"]);

    // One wrong thing, and nothing of it is saved.
    const count = Object.keys(menu().groups).length;
    for (const groups of [[spice, { ...spice, max: 5 }], [spice, { ...spice, options: [] }], [spice, { ...spice, name: name("") }], [spice, "nothing"]]) {
      expect((await owner.post("/menu/items", dish({ groups }))).status).toBe(422);
    }
    expect((await owner.post("/menu/items", dish({ groups: [spice, { ...spice, id: "gone" }] }))).status).toBe(404);
    expect(Object.keys(menu().groups)).toHaveLength(count);
  });

  it("puts a dish first and gives it a label", async () => {
    const { owner, platform } = await openRestaurant();
    const menu = () => platform.service.open("tondo", one).restaurant.menu;
    const before = menu().categories[0]!.items;
    expect((await owner.post("/menu/items/pepperoni/move", { before: before[0] })).status).toBe(200);
    expect(menu().categories[0]!.items).toEqual(["pepperoni", ...before.filter((id) => id !== "pepperoni")]);
    await owner.post("/menu/items/pepperoni/move", { before: null });
    expect(menu().categories[0]!.items.at(-1)).toBe("pepperoni");
    for (const wrong of ["pepperoni", "cola", "nothing"]) expect((await owner.post("/menu/items/pepperoni/move", { before: wrong })).status, wrong).toBe(422);

    const label = async (value: unknown) => {
      const { id } = (await owner.post("/menu/items", dish({ label: value }))).body;
      return menu().items[id]!.label;
    };
    expect(await label("signature")).toBe("signature");
    expect(await label({ en: "Chef's choice", vi: "", ko: "" })).toEqual({ en: "Chef's choice", vi: "", ko: "" });
    expect(await label({ en: " ", vi: "", ko: "" })).toBeUndefined();
    expect((await owner.post("/menu/items", dish({ label: "cheapest" }))).status).toBe(422);
  });

  it("never loses a dish while categories are changed", async () => {
    const { owner, platform } = await openRestaurant();
    const { categories } = platform.service.open("tondo", one).restaurant.menu;
    expect((await owner.send("PUT", "/menu/categories", { categories: categories.slice(1) })).status).toBe(422);
    const added = { name: { en: "Specials", vi: "", ko: "" }, items: [] };
    expect((await owner.send("PUT", "/menu/categories", { categories: [added, ...categories.toReversed()] })).status).toBe(200);
    expect(platform.service.open("tondo", one).restaurant.menu.categories.map(({ name }) => name.en)).toEqual(["Specials", "Drinks", "Dessert", "Sides", "Pizza"]);
  });
});

describe("sales", () => {
  it("counts accepted orders without the rejected dishes, by day, dish and category", async () => {
    const { owner, phone, clock } = await openRestaurant();
    const place = async (answer: unknown, ...dishes: Selection[]) => {
      const order = await (await phone()).order(...dishes);
      if (answer) await owner.post(`/orders/${order.id}`, { seen: "pending", change: answer });
      return order;
    };
    await place(accept, pick("margherita"), pick("cola"));
    clock.now += 24 * 3600_000;
    const partly = await place(accept, pick("margherita"), pick("cola"));
    await owner.post(`/orders/${partly.id}`, { seen: "accepted", change: { type: "rejectLines", lineIds: [partly.lines[1]!.id], rejection: soldOut } });
    await place({ type: "reject", rejection: soldOut }, pick("cola"));
    await place(undefined, pick("cola"));

    const { body: overview } = await owner.get("/overview");
    expect(overview.today).toEqual({ revenue: 159_000, orders: 1, completed: 0, average: 159_000, placed: 3, pending: 1 });
    expect(overview.yesterdaySoFar.revenue).toBe(188_000);
    expect(overview.days.slice(-2)).toEqual([{ date: "2027-01-05", revenue: 188_000, orders: 1 }, { date: "2027-01-06", revenue: 159_000, orders: 1 }]);
    expect(overview.popular[0]).toMatchObject({ id: "margherita", quantity: 2 });
    expect(overview.unpopular[0].quantity).toBe(0);

    const { body: week } = await owner.get("/sales?period=week");
    expect(week).toMatchObject({ from: "2027-01-04", to: "2027-01-10", revenue: 347_000, orders: 2, rejected: { orders: 1, dishes: 1 } });
    expect(week.categories.slice(0, 2)).toMatchObject([{ id: "pizza", revenue: 318_000 }, { id: "drinks", revenue: 29_000, quantity: 1 }]);
    const { body: day } = await owner.get("/sales?period=day&date=2027-01-06");
    expect(day.parts).toEqual([{ at: "12", revenue: 159_000, orders: 1 }]);
    expect(day.before.revenue).toBe(188_000);
  });

  it("compares a day that is not over with the day before up to the same time", async () => {
    const { owner, phone, clock } = await openRestaurant();
    const sell = async (dish: string) => owner.post(`/orders/${(await (await phone()).order(pick(dish))).id}`, { seen: "pending", change: accept });
    await sell("margherita");
    clock.now += 6 * 3600_000;
    await sell("cola");
    clock.now += 18 * 3600_000;
    const { body: overview } = await owner.get("/overview");
    expect(overview.yesterdaySoFar).toMatchObject({ revenue: 159_000, orders: 1, placed: 1 });
    expect((await owner.get("/sales?period=day")).body).toMatchObject({ running: true, before: { revenue: 159_000 } });

    clock.now += 24 * 3600_000;
    expect((await owner.get("/sales?period=day&date=2027-01-06")).body).toMatchObject({ running: false, before: { revenue: 188_000 } });
  });

  it("knows where weeks and months begin and end", () => {
    expect(rangeOf("week", "2027-01-03")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    expect(rangeOf("month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("settings", () => {
  it("adds tax and service to new orders only", async () => {
    const { owner, phone } = await openRestaurant();
    const guest = await phone();
    await guest.order(pick("cola"));
    await owner.send("PATCH", "/settings", { charges: { service: 5, tax: 8, taxIncluded: false } });
    await guest.order(pick("margherita"));
    expect((await guest.view()).orders.map(({ subtotal, service, tax, total }) => [subtotal, service, tax, total])).toEqual([
      [29_000, 0, 0, 29_000], [159_000, 7_950, 13_356, 180_306],
    ]);
  });

  it("stops orders while it is closed, but still shows the menu", async () => {
    const { owner, phone, platform, clock } = await openRestaurant();
    const guest = await phone();
    await owner.send("PATCH", "/settings", { closure: { message: "Private party", until: "2027-01-07" } });
    await expect(guest.order(pick("cola"))).rejects.toMatchObject({ code: "closed" });
    expect(platform.service.open("tondo", one).opening).toEqual({ open: false, message: "Private party", opens: { date: "2027-01-07" } });
    clock.now += 2 * 24 * 3600_000;
    expect(platform.service.open("tondo", one).opening).toEqual({ open: true });
  });

  it("refuses languages, currencies and time zones that do not exist", async () => {
    const { owner } = await openRestaurant();
    for (const wrong of [{ languages: ["vi"] }, { languages: ["fr"] }, { currency: "dong" }, { timeZone: "Mars/Base" }, { hours: [null] }]) {
      expect((await owner.send("PATCH", "/settings", wrong)).status, JSON.stringify(wrong)).toBe(422);
    }
  });
});

describe("who may do what", () => {
  it("lets nobody in without signing in", async () => {
    const { browser, app } = await openRestaurant();
    for (const path of ["/me", "/orders", "/orders/open", "/overview", "/sales?period=day", "/tables", "/team", "/activity", "/reviews", "/events"]) {
      expect((await browser().get(path)).status, path).toBe(401);
    }
    expect((await app.request("/api/staff/pictures", { method: "POST" })).status).toBe(401);
  });

  it("gives the first owner's link away once", async () => {
    const { browser, owner, welcome } = await openRestaurant();
    expect((await owner.get("/me")).body.account).toMatchObject({ name: "Mai", role: "owner" });
    expect((await browser().post(welcome, { name: "Eve", login: "eve", password: "let me in please" })).status).toBe(410);
    expect((await browser().get("/welcome/something-made-up")).status).toBe(410);
  });

  it("invites a waiter who sees orders and tables and nothing else", async () => {
    const { browser, owner } = await openRestaurant();
    const { link } = (await owner.post("/team", { name: "Linh", login: "Linh", role: "waiter", permissions: ["orders", "tables"] })).body;
    const linh = browser();
    expect((await linh.get(`/welcome/${link}`)).body.account).toEqual({ name: "Linh", login: "linh", invited: true });
    expect((await linh.post(`/welcome/${link}`, { name: "Linh", login: "linh", password: "short" })).status).toBe(422);
    expect((await linh.post(`/welcome/${link}`, { name: "Linh", login: "linh", password: "long enough" })).status).toBe(200);
    expect((await browser().get(`/welcome/${link}`)).status).toBe(410);
    expect((await linh.get("/orders/open")).status).toBe(200);
    expect((await linh.get("/tables")).status).toBe(200);
    for (const path of ["/overview", "/sales?period=day", "/team", "/activity"]) expect((await linh.get(path)).status, path).toBe(403);
    expect((await linh.send("PATCH", "/settings", { name: "Mine" })).status).toBe(403);
    expect((await linh.send("DELETE", "/menu/items/cola")).status).toBe(403);
    expect((await linh.post("/menu/items/cola/availability", { soldOut: true })).status).toBe(200);
  });

  it("signs someone out everywhere when their account is switched off", async () => {
    const { browser, owner } = await openRestaurant();
    const { account } = (await owner.post("/team", { name: "Linh", login: "linh", role: "waiter", permissions: ["orders"], password: "long enough" })).body;
    const linh = browser();
    await linh.post("/sign-in", { login: " LINH ", password: "long enough" });
    expect((await linh.get("/me")).status).toBe(200);
    await owner.send("PATCH", `/team/${account.id}`, { active: false });
    expect((await linh.get("/me")).status).toBe(401);
    expect((await linh.post("/sign-in", { login: "linh", password: "long enough" })).status).toBe(401);
    await owner.send("PATCH", `/team/${account.id}`, { active: true });
    expect((await linh.post("/sign-in", { login: "linh", password: "long enough" })).status).toBe(200);
  });

  it("does not let a manager hand out or take away more than they have", async () => {
    const { browser, owner } = await openRestaurant();
    const ownerId = (await owner.get("/me")).body.account.id;
    await owner.post("/team", { name: "Bao", login: "bao", role: "manager", permissions: ["orders", "staff"], password: "long enough" });
    const bao = browser();
    const { account } = (await bao.post("/sign-in", { login: "bao", password: "long enough" })).body;
    const add = (role: string, permissions: string[]) => bao.post("/team", { name: "X", login: `x-${role}-${permissions.length}`, role, permissions, password: "long enough" });
    expect((await add("waiter", ["orders"])).status).toBe(200);
    expect((await add("waiter", ["orders", "sales"])).status).toBe(403);
    expect((await add("owner", [])).status).toBe(403);
    expect((await bao.send("PATCH", `/team/${account.id}`, { permissions: ["orders", "staff", "sales"] })).status).toBe(403);
    expect((await bao.send("PATCH", `/team/${ownerId}`, { active: false })).status).toBe(403);
    expect((await bao.post(`/team/${ownerId}/link`)).status).toBe(403);
    expect((await owner.send("PATCH", `/team/${ownerId}`, { active: false })).status).toBe(403);
  });

  it("slows down someone who guesses passwords", async () => {
    const { browser } = await openRestaurant();
    const eve = browser();
    const tries = [];
    for (let n = 0; n < 9; n++) tries.push((await eve.post("/sign-in", { login: "mai", password: `guess ${n}` })).status);
    expect(tries).toEqual([...Array(8).fill(401), 429]);
  });

  it("ignores buttons pressed from another website", async () => {
    const { owner } = await openRestaurant();
    expect((await owner.send("POST", "/tables", { labels: ["99"] }, { "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await owner.send("POST", "/tables", { labels: ["99"] }, { Origin: "https://elsewhere.example", Host: "order.example" })).status).toBe(403);
  });

  it("tells phones nothing the staff write down for themselves", async () => {
    const { owner, phone } = await openRestaurant();
    const guest = await phone();
    const { id } = await guest.order(pick("cola"));
    await owner.post(`/orders/${id}`, { seen: "pending", change: accept });
    expect(JSON.stringify(await guest.view())).not.toMatch(/Mai|handled|prints/);
  });
});

describe("the file on disk", () => {
  const inFolder = async (work: (folder: string) => Promise<void>) => {
    const folder = mkdtempSync(join(tmpdir(), "qr-"));
    try {
      await work(folder);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };

  it("keeps baskets, orders and accounts through a restart", () => inFolder(async (folder) => {
    const before = await openRestaurant(folder);
    const guest = await before.phone();
    const { id } = await guest.order(pick("cola"));
    await guest.run({ type: "add", selection: pick("fries"), quantity: 1 });
    before.platform.tidy();
    before.platform.db.close();
    const after = await openRestaurant(folder);
    expect((await (await after.phone()).view()).basket).toHaveLength(1);
    expect((await after.owner.get(`/orders/${id}`)).body.number).toBe(1);
    after.platform.db.close();
  }));

  it("takes over what the first version saved, with the QR codes that are already printed", () => inFolder(async (folder) => {
    const now = Date.parse("2027-01-05T05:00:00Z");
    const line = (itemId: string, total: number) => ({ ...pick(itemId), id: `line-${itemId}`, quantity: 1, guest: 1, mode: "dineIn", unitPrice: total, total });
    const earlier = { id: "order-old", number: 1, placedAt: "2027-01-03T05:00:00.000Z", guest: 1, lines: [line("cola", 25_000)], total: 25_000 };
    const current = { id: "order-now", number: 2, placedAt: "2027-01-05T04:50:00.000Z", guest: 1, lines: [line("margherita", 159_000)], total: 159_000 };
    const session = {
      id: "session-now", revision: 5, basketRevision: 5, lastActivityAt: now - 600_000, guests: [{ id: "guest-aaa", number: 1, mode: "dineIn" }],
      basket: [], orders: [current], done: [],
    };
    writeFileSync(join(folder, "tables.json"), JSON.stringify({ sessions: { "tondo/t1": session }, counters: { tondo: { day: "2027-01-05", last: 2 } } }));
    writeFileSync(join(folder, "orders.jsonl"), [
      { table: "tondo/t2", sessionId: "session-old", ...earlier }, { table: "tondo/t1", sessionId: "session-now", ...current },
    ].map((order) => JSON.stringify(order)).join("\n"));
    writeFileSync(join(folder, "reviews.jsonl"), `${JSON.stringify({ table: "tondo/t2", sessionId: "session-old", guest: 1, stars: 4, name: "Ana", text: "Good", sentAt: "2027-01-03T06:00:00.000Z" })}\n`);

    const live = withLiveCodes(restaurants, SECRET);
    const platform = new Platform({ folder, restaurants: live, secret: SECRET, now: () => now });
    for (const { label, token } of live[0]!.tables) expect(platform.service.open("tondo", token).table.label).toBe(label);
    expect(platform.visits.openOrders("tondo").map(({ id, table, total }) => [id, table.label, total])).toEqual([["order-now", "1", 159_000]]);
    expect(platform.visits.search("tondo", { status: "completed" }).orders.map(({ total, day }) => [total, day])).toEqual([[25_000, "2027-01-03"]]);
    expect(platform.visits.reviews("tondo", 10)).toMatchObject([{ stars: 4, name: "Ana", table: "2" }]);
    expect((await platform.service.join("tondo", live[0]!.tables[0]!.token, "guest-aaa")).view.orders[0]).toMatchObject({ number: 2, status: "pending" });
    expect(platform.visits.nextOrderNumber("tondo", "2027-01-05")).toBe(3);
    platform.db.close();

    // Only once: a second start does not bring anything in twice.
    const again = new Platform({ folder, restaurants: live, secret: SECRET, now: () => now });
    expect(again.visits.search("tondo", {}).orders).toHaveLength(2);
    again.db.close();
  }));

  it("keeps only real pictures", () => inFolder(async (folder) => {
    const { app, owner, platform } = await openRestaurant(folder);
    const send = (bytes: Uint8Array<ArrayBuffer>) => {
      const form = new FormData();
      for (const width of ["360", "600", "880"]) form.set(width, new File([bytes], "x.webp"));
      return app.request("/api/staff/pictures", { method: "POST", body: form, headers: { Cookie: owner.cookie() } });
    };
    const webp = new TextEncoder().encode("RIFF0000WEBPVP8 ");
    const { image } = (await (await send(webp)).json()) as { image: string };
    const picture = await app.request(`${image}-600.webp`);
    expect([picture.status, picture.headers.get("Content-Type")]).toEqual([200, "image/webp"]);
    expect((await send(new TextEncoder().encode("<svg onload=alert(1)>"))).status).toBe(422);
    expect((await app.request("/uploads/tondo/..%2F..%2Frestaurants.db")).status).toBe(404);
    platform.db.close();
  }));
});
