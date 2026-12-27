import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { streamSSE } from "hono/streaming";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { newToken } from "../restaurants/codes.ts";
import { settlePlan } from "../shared/floor.ts";
import { moveItem, putCategories, putGroup, putItem, removeGroup, removeItem } from "../shared/menu-edit.ts";
import { type Account, type Activity, type ActivityType, type Me, type Permission, StaffError, type StaffErrorCode } from "../shared/staff.ts";
import type { Menu, MenuItem, OptionGroup, Text } from "../shared/types.ts";
import { localTime } from "../shared/hours.ts";
import type { Platform } from "./data/platform.ts";
import { savePicture } from "./pictures.ts";
import * as input from "./staff-input.ts";

export const STAFF_STATUS: Record<StaffErrorCode, ContentfulStatusCode> = {
  signedOut: 401, wrongPassword: 401, notAllowed: 403, notFound: 404, changed: 409, taken: 409, inUse: 409, linkUsed: 410,
  tooLarge: 413, invalid: 422, tooManyTries: 429, offline: 503,
};

const COOKIE = "staff";
const HEARTBEAT_MS = 20_000;
const TRIES = { perPerson: 8, perAddress: 40, minutes: 15 };

type Env = { Variables: { token: string; account: Account; slug: string } };

/** Everything the staff screens ask for or change. Every route after "from here on" needs someone who is signed in. */
export function staffRoutes(platform: Platform, addressOf: (c: Context) => string) {
  const { restaurants, visits, team, activities, sales, staffEvents } = platform;
  const app = new Hono<Env>();
  const failed = new Map<string, number>();
  let since = platform.now();

  // Another site cannot press buttons here with someone's sign-in.
  app.use("*", async (c, next) => {
    if (c.req.method !== "GET") {
      const [site, origin] = [c.req.header("Sec-Fetch-Site"), c.req.header("Origin")];
      const elsewhere = origin !== undefined && (!URL.canParse(origin) || new URL(origin).host !== c.req.header("Host"));
      if ((site && site !== "same-origin") || elsewhere) throw new StaffError("notAllowed");
    }
    await next();
  });

  const remember = (c: Context, token: string) => setCookie(c, COOKIE, token, {
    path: "/api/staff", httpOnly: true, sameSite: "Lax", maxAge: 30 * 24 * 3600,
    secure: (c.req.header("X-Forwarded-Proto") ?? new URL(c.req.url).protocol).startsWith("https"),
  });

  /** Guessing passwords gets slow, whether it is many for one person or a few for many. */
  const guarded = async <T>(c: Context, person: string, attempt: () => Promise<T>): Promise<T> => {
    if (platform.now() - since > TRIES.minutes * 60_000) {
      failed.clear();
      since = platform.now();
    }
    const address = addressOf(c);
    const keys = [`${person.trim().toLowerCase()} ${address}`, address];
    if ((failed.get(keys[0]!) ?? 0) >= TRIES.perPerson || (failed.get(address) ?? 0) >= TRIES.perAddress) throw new StaffError("tooManyTries");
    try {
      return await attempt();
    } catch (error) {
      if (error instanceof StaffError && ["wrongPassword", "linkUsed"].includes(error.code)) {
        for (const key of keys) failed.set(key, (failed.get(key) ?? 0) + 1);
      }
      throw error;
    }
  };

  const me = (slug: string, account: Account): Me => {
    const { restaurant, settings } = restaurants.get(slug);
    return { account, restaurant, settings };
  };
  const signedIn = (c: Context, token: string) => {
    const found = team.who(token);
    if (!found) throw new StaffError("signedOut");
    remember(c, token);
    return c.json(me(found.restaurant, found.account));
  };

  app.post("/sign-in", async (c) => {
    const { login, password } = input.signIn.parse(await c.req.json());
    const { token } = await guarded(c, login, () => team.signIn(login, password));
    return signedIn(c, token);
  });

  app.get("/welcome/:token", async (c) => {
    const { restaurant, account } = await guarded(c, "link", async () => team.welcome(c.req.param("token"), restaurants.slugs()));
    const { name, logo } = restaurants.get(restaurant).restaurant;
    return c.json({ restaurant: { name, logo }, account: account && { name: account.name, login: account.login, invited: account.invited } });
  });

  app.post("/welcome/:token", async (c) => {
    const details = input.welcome.parse(await c.req.json());
    const { token, restaurant } = await guarded(c, "link", () => team.accept(c.req.param("token"), restaurants.slugs(), details));
    staffEvents.tell(restaurant, { type: "changed", what: "team" });
    return signedIn(c, token);
  });

  app.post("/sign-out", (c) => {
    team.signOut(getCookie(c, COOKIE) ?? "");
    deleteCookie(c, COOKIE, { path: "/api/staff" });
    return c.json({ ok: true });
  });

  // From here on: only for people who are signed in.
  app.use("*", async (c, next) => {
    const token = getCookie(c, COOKIE) ?? "";
    const found = team.who(token);
    if (!found) throw new StaffError("signedOut");
    c.set("token", token);
    c.set("account", found.account);
    c.set("slug", found.restaurant);
    await next();
  });

  const may = (account: Account, ...any: Permission[]) => any.some((permission) => account.permissions.includes(permission));
  const need = (c: Context<Env>, ...any: Permission[]) => {
    if (!may(c.get("account"), ...any)) throw new StaffError("notAllowed");
    return { slug: c.get("slug"), account: c.get("account"), by: c.get("account").name };
  };
  const done = (c: Context) => c.json({ ok: true });

  app.get("/me", (c) => signedIn(c, c.get("token")));

  app.post("/password", async (c) => {
    const { current, next } = input.passwordChange.parse(await c.req.json());
    const account = c.get("account");
    remember(c, await guarded(c, account.login, () => team.changePassword(c.get("slug"), account, current, next)));
    return done(c);
  });

  app.get("/events", (c) => {
    const { slug, token, account } = c.var;
    const seesOrders = may(account, "orders", "sales", "tables");
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      const send = (event: string, data: unknown) => stream.writeSSE({ event, data: JSON.stringify(data) });
      const stop = staffEvents.subscribe(slug, (event) => {
        // Someone whose account was just switched off does not hear another word.
        if (event.type === "changed" && event.what === "team" && !team.who(token)) {
          return void send("signedOut", {}).then(() => stream.close());
        }
        if (event.type !== "order" || seesOrders) void send(event.type, event);
      });
      stream.onAbort(stop);
      while (!stream.aborted && !stream.closed && team.who(token)) {
        await stream.writeSSE({ event: "ping", data: "" });
        await stream.sleep(HEARTBEAT_MS);
      }
      stop();
    });
  });

  app.get("/overview", (c) => c.json(sales.overview(need(c, "sales").slug)));

  app.get("/sales", (c) => {
    const { slug } = need(c, "sales");
    const { period, date } = input.salesQuery.parse(c.req.query());
    return c.json(sales.sales(slug, period, date ?? localTime(platform.now(), restaurants.get(slug).restaurant.timeZone).date));
  });

  app.get("/reviews", (c) => {
    const { slug } = need(c, "sales");
    return c.json({ rating: visits.rating(slug), reviews: visits.reviews(slug, 200) });
  });

  app.get("/orders/open", (c) => c.json({ orders: visits.openOrders(need(c, "orders").slug) }));
  app.get("/orders", (c) => c.json(visits.search(need(c, "orders", "sales").slug, input.orderSearch.parse(c.req.query()))));
  app.get("/orders/:id", (c) => c.json(visits.order(need(c, "orders", "sales", "tables").slug, c.req.param("id"))));

  app.post("/orders/:id", async (c) => {
    const { slug, by } = need(c, "orders");
    const { seen, change } = input.orderChange.parse(await c.req.json());
    return c.json(visits.changeOrder(slug, c.req.param("id"), seen, change, by));
  });
  app.post("/orders/:id/printed", (c) => {
    const { slug, by } = need(c, "orders");
    return c.json(visits.printed(slug, c.req.param("id"), by));
  });

  app.get("/tables", (c) => {
    const { slug } = need(c, "tables", "orders");
    return c.json({ tables: visits.tables(slug), room: restaurants.plan(slug).room });
  });

  app.put("/room", async (c) => {
    const { slug, by } = need(c, "tables");
    const plan = settlePlan(input.plan.parse(await c.req.json()));
    platform.db.transaction(() => {
      restaurants.savePlan(slug, plan);
      activities.add(slug, by, "roomChanged");
      platform.db.afterCommit(() => staffEvents.tell(slug, { type: "changed", what: "tables" }));
    });
    return done(c);
  });

  /** What waiters do during service (clear) is apart from what changes the room (add, remove, switch off). */
  app.post("/tables/:id/clear", (c) => {
    const { slug, by } = need(c, "tables", "orders");
    visits.clearTable(slug, c.req.param("id"), by);
    return done(c);
  });

  app.post("/tables", async (c) => {
    const { slug, by } = need(c, "tables");
    const { labels } = input.newTables.parse(await c.req.json());
    platform.db.transaction(() => {
      for (const label of labels) {
        restaurants.addTable(slug, { id: `t-${platform.newId().slice(-10)}`, label, token: newToken() });
        activities.add(slug, by, "tableAdded", { table: label });
      }
      platform.tellAboutRestaurant(slug, "tables");
    });
    return done(c);
  });

  app.patch("/tables/:id", async (c) => {
    const { slug, by } = need(c, "tables");
    const change = input.tableChange.parse(await c.req.json());
    platform.db.transaction(() => {
      const before = restaurants.table(slug, c.req.param("id"));
      restaurants.changeTable(slug, before.id, change);
      if (change.label && change.label !== before.label) activities.add(slug, by, "tableRenamed", { table: before.label, to: change.label });
      if (change.disabled !== undefined && change.disabled !== before.disabled) {
        activities.add(slug, by, change.disabled ? "tableOff" : "tableOn", { table: change.label ?? before.label });
      }
      platform.tellAboutRestaurant(slug, "tables");
    });
    return done(c);
  });

  app.post("/tables/:id/code", (c) => {
    const { slug, by } = need(c, "tables");
    platform.db.transaction(() => {
      const table = restaurants.table(slug, c.req.param("id"));
      restaurants.changeTable(slug, table.id, { token: newToken() });
      activities.add(slug, by, "tableNewCode", { table: table.label });
      platform.tellAboutRestaurant(slug, "tables");
    });
    return done(c);
  });

  app.delete("/tables/:id", (c) => {
    const { slug, by } = need(c, "tables");
    platform.db.transaction(() => {
      const table = restaurants.table(slug, c.req.param("id"));
      visits.forgetTable(slug, table.id);
      restaurants.removeTable(slug, table.id);
      activities.add(slug, by, "tableRemoved", { table: table.label });
      platform.tellAboutRestaurant(slug, "tables");
    });
    return done(c);
  });

  /** Saves a new menu and writes down who did it. */
  const saveMenu = (slug: string, by: string, change: (menu: Menu) => Menu | undefined, notes: (before: Menu) => [ActivityType, Activity["details"]][]) => {
    platform.db.transaction(() => {
      const { restaurant } = restaurants.get(slug);
      const menu = change(restaurant.menu);
      if (!menu) throw new StaffError("invalid");
      restaurants.save(slug, { restaurant: { ...restaurant, menu } });
      for (const [what, details] of notes(restaurant.menu)) activities.add(slug, by, what, details);
      platform.tellAboutRestaurant(slug);
    });
  };
  const nameIn = (slug: string, name: Text) => name[restaurants.get(slug).restaurant.defaultLanguage];
  /** The restaurant's own language has to be filled in. The others fall back to it. */
  const needName = (slug: string, ...names: Text[]) => {
    if (names.some((name) => !nameIn(slug, name))) throw new StaffError("invalid");
  };

  /** The dish as sent. Options that were written along with it are put on the menu first. */
  const withOwnOptions = (slug: string, item: Omit<MenuItem, "groups">, groups: ReturnType<typeof input.dish.parse>["groups"], category: string) => (menu: Menu) => {
    let next = menu;
    const ids: string[] = [];
    for (const group of groups) {
      if (typeof group === "string") {
        ids.push(group);
        continue;
      }
      const { id: groupId, ...details } = group;
      const known = groupId ? menu.groups[groupId] : undefined;
      if (groupId && !known) throw new StaffError("notFound");
      const own = toGroup(slug, known?.id ?? `g-${platform.newId().slice(-12)}`, details, known);
      const more = putGroup(next, own);
      if (!more) return undefined;
      next = more;
      ids.push(own.id);
    }
    return putItem(next, { ...item, groups: ids }, category);
  };
  const readDish = async (c: Context<Env>, slug: string) => {
    const { label, ...dish } = input.dish.parse(await c.req.json());
    needName(slug, dish.name);
    // Own words without any words are no label.
    return { ...dish, ...(label && (typeof label === "string" || nameIn(slug, label)) && { label }) };
  };

  app.post("/menu/items", async (c) => {
    const { slug, by } = need(c, "menu");
    const { category, groups, ...details } = await readDish(c, slug);
    const item = { id: `d-${platform.newId().slice(-12)}`, ...details };
    saveMenu(slug, by, withOwnOptions(slug, item, groups, category), () => [["dishAdded", { dish: nameIn(slug, item.name), price: item.price }]]);
    return c.json({ id: item.id });
  });

  app.put("/menu/items/:id", async (c) => {
    const { slug, by } = need(c, "menu");
    const { category, groups, ...details } = await readDish(c, slug);
    const itemId = c.req.param("id");
    const dish = nameIn(slug, details.name);
    saveMenu(slug, by, (menu) => {
      const known = menu.items[itemId];
      if (!known) throw new StaffError("notFound");
      return withOwnOptions(slug, { id: itemId, ...(known.keywords && { keywords: known.keywords }), ...details }, groups, category)(menu);
    }, (before) => {
      const { price } = before.items[itemId]!;
      const own = groups.flatMap((group): [ActivityType, Activity["details"]][] => (typeof group !== "string" && group.id ? [["optionsChanged", { options: nameIn(slug, group.name) }]] : []));
      return [price === details.price ? ["dishChanged", { dish }] : ["priceChanged", { dish, from: price, to: details.price }], ...own];
    });
    return done(c);
  });

  app.post("/menu/items/:id/move", async (c) => {
    const { slug, by } = need(c, "menu");
    const { before } = input.move.parse(await c.req.json());
    saveMenu(slug, by, (menu) => moveItem(menu, c.req.param("id"), before), () => [["categoriesChanged", {}]]);
    return done(c);
  });

  app.delete("/menu/items/:id", (c) => {
    const { slug, by } = need(c, "menu");
    const itemId = c.req.param("id");
    saveMenu(slug, by, (menu) => {
      if (!menu.items[itemId]) throw new StaffError("notFound");
      return removeItem(menu, itemId);
    }, (before) => [["dishRemoved", { dish: nameIn(slug, before.items[itemId]!.name) }]]);
    return done(c);
  });

  // Running out happens in the middle of service, so whoever answers the orders may do this too.
  app.post("/menu/items/:id/availability", async (c) => {
    const { slug, by } = need(c, "menu", "orders");
    const { soldOut } = input.availability.parse(await c.req.json());
    const itemId = c.req.param("id");
    saveMenu(slug, by, (menu) => {
      const item = menu.items[itemId];
      if (!item) throw new StaffError("notFound");
      return { ...menu, items: { ...menu.items, [itemId]: { ...item, soldOut } } };
    }, (before) => [[soldOut ? "soldOut" : "backOnMenu", { dish: nameIn(slug, before.items[itemId]!.name) }]]);
    return done(c);
  });

  app.post("/menu/groups/:id/options/:option/availability", async (c) => {
    const { slug, by } = need(c, "menu", "orders");
    const { soldOut } = input.availability.parse(await c.req.json());
    const { id, option: optionId } = c.req.param();
    const find = (menu: Menu) => menu.groups[id]?.options.find((option) => option.id === optionId);
    saveMenu(slug, by, (menu) => {
      const group = menu.groups[id];
      if (!group || !find(menu)) throw new StaffError("notFound");
      const options = group.options.map((option) => (option.id === optionId ? { ...option, soldOut } : option));
      return { ...menu, groups: { ...menu.groups, [id]: { ...group, options } } };
    }, (before) => [[soldOut ? "soldOut" : "backOnMenu", { dish: `${nameIn(slug, before.groups[id]!.name)}: ${nameIn(slug, find(before)!.name)}` }]]);
    return done(c);
  });

  const toGroup = (slug: string, id: string, { options, ...details }: ReturnType<typeof input.optionGroup.parse>, known?: OptionGroup): OptionGroup => {
    needName(slug, details.name, ...options.map(({ name }) => name));
    const withIds = options.map(({ usual, id: optionId, ...option }) => {
      const before = known?.options.find((candidate) => candidate.id === optionId);
      const pictures = { ...(before?.image && { image: before.image }), ...(before?.layer && { layer: before.layer }) };
      return { usual, option: { ...option, ...pictures, id: before?.id ?? `o-${platform.newId().slice(-8)}` } };
    });
    return {
      id, ...details, display: known?.display ?? "list",
      options: withIds.map(({ option }) => option),
      defaults: withIds.filter(({ usual }) => usual).map(({ option }) => option.id),
    };
  };

  app.post("/menu/groups", async (c) => {
    const { slug, by } = need(c, "menu");
    const group = toGroup(slug, `g-${platform.newId().slice(-12)}`, input.optionGroup.parse(await c.req.json()));
    saveMenu(slug, by, (menu) => putGroup(menu, group), () => [["optionsChanged", { options: nameIn(slug, group.name) }]]);
    return c.json({ id: group.id });
  });

  app.put("/menu/groups/:id", async (c) => {
    const { slug, by } = need(c, "menu");
    const known = restaurants.get(slug).restaurant.menu.groups[c.req.param("id")];
    if (!known) throw new StaffError("notFound");
    const group = toGroup(slug, known.id, input.optionGroup.parse(await c.req.json()), known);
    saveMenu(slug, by, (menu) => putGroup(menu, group), () => [["optionsChanged", { options: nameIn(slug, group.name) }]]);
    return done(c);
  });

  app.delete("/menu/groups/:id", (c) => {
    const { slug, by } = need(c, "menu");
    const id = c.req.param("id");
    saveMenu(slug, by, (menu) => {
      if (!menu.groups[id]) throw new StaffError("notFound");
      return removeGroup(menu, id);
    }, (before) => [["optionsRemoved", { options: nameIn(slug, before.groups[id]!.name) }]]);
    return done(c);
  });

  app.put("/menu/categories", async (c) => {
    const { slug, by } = need(c, "menu");
    const { categories } = input.categories.parse(await c.req.json());
    needName(slug, ...categories.map(({ name }) => name));
    const named = categories.map((category) => ({ ...category, id: category.id ?? `c-${platform.newId().slice(-8)}` }));
    saveMenu(slug, by, (menu) => putCategories(menu, named), () => [["categoriesChanged", {}]]);
    return done(c);
  });

  app.post("/pictures", async (c) => {
    const { slug } = need(c, "menu", "settings");
    return c.json(await savePicture(platform.pictures, slug, await c.req.parseBody()));
  });

  app.patch("/settings", async (c) => {
    const { slug, by } = need(c, "settings");
    const { notifications, ticket, ...change } = input.settings.parse(await c.req.json());
    platform.db.transaction(() => {
      const { restaurant: before, settings } = restaurants.get(slug);
      const restaurant = { ...before, ...change };
      if (!restaurant.languages.includes(restaurant.defaultLanguage)) throw new StaffError("invalid");
      restaurants.save(slug, { restaurant, settings: { ...settings, ...(notifications && { notifications }), ...(ticket && { ticket }) } });
      if (change.closure !== undefined && Boolean(change.closure) !== Boolean(before.closure)) activities.add(slug, by, change.closure ? "closed" : "reopened");
      else activities.add(slug, by, "settingsChanged", { parts: Object.keys({ ...change, ...(notifications && { notifications }), ...(ticket && { ticket }) }).join() });
      platform.tellAboutRestaurant(slug);
    });
    return done(c);
  });

  app.post("/records/clear", (c) => {
    const { slug, by, account } = need(c, "settings");
    if (account.role !== "owner") throw new StaffError("notAllowed");
    visits.clearRecords(slug, by);
    return done(c);
  });

  const tellTeam = (slug: string) => staffEvents.tell(slug, { type: "changed", what: "team" });

  app.get("/team", (c) => c.json({ team: team.list(need(c, "staff").slug) }));

  app.post("/team", async (c) => {
    const { slug, account } = need(c, "staff");
    const { password, ...details } = input.newPerson.parse(await c.req.json());
    const added = await team.add(slug, account, details, password);
    tellTeam(slug);
    return c.json(added);
  });
  app.patch("/team/:id", async (c) => {
    const { slug, account } = need(c, "staff");
    const changed = team.change(slug, account, c.req.param("id"), input.personChange.parse(await c.req.json()));
    tellTeam(slug);
    return c.json(changed);
  });
  app.post("/team/:id/link", (c) => {
    const { slug, account } = need(c, "staff");
    return c.json({ link: team.newLink(slug, account, c.req.param("id")) });
  });
  app.delete("/team/:id", (c) => {
    const { slug, account } = need(c, "staff");
    team.remove(slug, account, c.req.param("id"));
    tellTeam(slug);
    return done(c);
  });

  app.get("/activity", (c) => c.json(activities.list(need(c, "staff").slug, input.activityQuery.parse(c.req.query()))));

  return app;
}
