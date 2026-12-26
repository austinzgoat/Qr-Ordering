/** Made-up staff, five weeks of orders and a few that are still open, all made the way real guests and staff would make them. */
import { restaurants } from "../../restaurants/index.ts";
import { Platform } from "../../server/data/platform.ts";
import { localTime } from "../../shared/hours.ts";
import { defaultSelection } from "../../shared/menu.ts";
import type { OrderChange } from "../../shared/orders.ts";
import type { Command, OrderStatus } from "../../shared/types.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DAYS = 36;
const PASSWORD = "pizza-pizza";

const SLUG = restaurants[0]!.restaurant.slug;
const OWNER = "Mai Phạm";
const WAITER = "Minh Trần";

const REVIEWS = ["Best crust in the city.", "Bánh ngon, phục vụ nhanh.", "빵이 정말 바삭해요!", "Good, but we waited a little."];
const GUESTS = ["Hana", "Tuấn", "Sofia", ""];
const NOTES = ["Extra crispy please", "Cut into 8 slices", "No onion, my son is allergic", "", "", ""];

/** The same numbers every time, so the preview looks the same whenever it is opened. */
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const upTo = (most: number) => 1 + Math.floor(random() * most);
const oneOf = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;

/** Lets the browser draw and answer in between, as five weeks of orders take a moment. */
const breathe = () => new Promise((done) => setTimeout(done));

export async function makeSample() {
  await breathe();
  const start = Date.now();
  let pretended: number | undefined;
  const now = () => pretended ?? Date.now();
  const platform = new Platform({ folder: ":memory:", restaurants, secret: "a preview has nothing to hide", now });
  const { service, team, visits, restaurants: places } = platform;

  const favourites = new Map(Object.keys(places.get(SLUG).restaurant.menu.items).map((id, index) => [id, 1 / (1 + index * 0.35 + random())]));

  /** Someone scans the code of a table, fills the basket and orders. */
  async function order(label: string, dishes: number, note = "") {
    const { menu } = places.get(SLUG).restaurant;
    const table = places.tables(SLUG).find((candidate) => candidate.label === label)!;
    const guest = platform.newId();
    let { view } = await service.join(SLUG, table.token, guest);
    const { sessionId } = view;
    const run = async (command: Command) => (view = await service.run(SLUG, table.token, guest, sessionId, platform.newId(), command));

    await run({ type: "setMode", mode: random() < 0.85 ? "dineIn" : "takeAway" });
    const items = Object.values(menu.items).filter((item) => !item.soldOut);
    const weigh = (id: string) => favourites.get(id) ?? 0.3;
    for (let dish = 0; dish < dishes; dish++) {
      let left = random() * items.reduce((sum, { id }) => sum + weigh(id), 0);
      const item = items.find(({ id }) => (left -= weigh(id)) < 0) ?? items[0]!;
      const selection = defaultSelection(menu, item);
      for (const id of item.groups) {
        const { min, options } = menu.groups[id]!;
        const available = options.filter((option) => !option.soldOut);
        if (min === 0 && random() < 0.4) selection.choices[id] = available.slice(0, upTo(2)).map((option) => option.id);
        else if (min === 1 && random() < 0.35) selection.choices[id] = available.slice(-1).map((option) => option.id);
      }
      await run({ type: "add", selection: { ...selection, note: dish === 0 ? note : "" }, quantity: random() < 0.25 ? 2 : 1 });
    }
    await run({ type: "placeOrder", seenBasket: view.basketRevision });
    const { id } = view.orders.at(-1)!;

    const change = (seen: OrderStatus, next: OrderChange, by: string) => visits.changeOrder(SLUG, id, seen, next, by);
    return {
      table: table.id,
      review: () => run({ type: "review", review: { stars: 2 + upTo(3), name: oneOf(GUESTS), text: oneOf(REVIEWS) } }),
      reject: (by: string) => change("pending", { type: "reject", rejection: { reason: "tooBusy", text: "" } }, by),
      accept(by: string) {
        change("pending", { type: "status", status: "accepted" }, by);
        visits.printed(SLUG, id, by);
      },
      ready: (by: string) => change("accepted", { type: "status", status: "ready" }, by),
      complete: (by: string) => change("ready", { type: "status", status: "completed" }, by),
    };
  }

  async function finished(at: number, label: string) {
    const by = random() < 0.6 ? WAITER : OWNER;
    pretended = at;
    const made = await order(label, upTo(3));
    pretended += 2 * MINUTE;
    if (random() < 0.04) made.reject(by);
    else {
      made.accept(by);
      pretended += 14 * MINUTE;
      made.ready(by);
      pretended += 3 * MINUTE;
      made.complete(by);
    }
    if (random() < 0.05) await made.review();
    pretended += 20 * MINUTE;
    visits.clearTable(SLUG, made.table, by);
  }

  pretended = start - DAYS * DAY;
  const { token } = await team.accept(team.firstOwnerToken(SLUG), [SLUG], { name: OWNER, login: "owner", password: PASSWORD });
  const owner = team.who(token)!.account;
  await team.add(SLUG, owner, { name: WAITER, login: "minh", role: "waiter", permissions: ["orders", "tables"] }, PASSWORD);
  await team.add(SLUG, owner, { name: "Jisoo Han", login: "jisoo", role: "kitchen", permissions: ["orders"] }, PASSWORD);

  const { timeZone } = places.get(SLUG).restaurant;
  const [hour = 0, minute = 0] = localTime(start, timeZone).time.split(":").map(Number);
  const midnight = start - hour * HOUR - minute * MINUTE;
  const opening = midnight + 11 * HOUR;
  for (let day = DAYS; day > 0; day--) {
    await breathe();
    const busy = [0.9, 0.55, 0.6, 0.6, 0.7, 0.9, 1][new Date(opening - day * DAY).getUTCDay()]!;
    for (const after of [0, 0.6, 1, 1.4, 1.8, 2.5, 4, 6.5, 7, 7.3, 7.8, 8, 8.4, 9, 9.6, 10]) {
      if (random() < busy) await finished(opening - day * DAY + (after + random() / 3) * HOUR, String(upTo(10)));
    }
  }
  // Whenever the preview is opened, today is already under way.
  const first = Math.max(midnight, Math.min(opening, start - 5 * HOUR));
  const last = start - 50 * MINUTE;
  const count = Math.round((last - first) / (45 * MINUTE));
  for (let index = 0; index < count; index++) await finished(first + ((last - first) * (index + random() / 2)) / count, String(upTo(10)));

  pretended = start - 3 * DAY;
  await team.add(SLUG, owner, { name: "Linh Nguyễn", login: "linh@example.com", role: "manager", permissions: ["orders", "tables", "menu", "sales", "settings"] });

  const open = [];
  for (const [ago, label, dishes, note] of [[24, "2", 2, ""], [19, "7", 1, ""], [11, "4", 3, NOTES[1]], [7, "5", 1, NOTES[2]], [2, "9", 2, ""]] as const) {
    pretended = start - ago * MINUTE;
    open.push(await order(label, dishes, note));
  }
  pretended = start - 6 * MINUTE;
  team.who((await team.signIn("minh", PASSWORD)).token);
  open[0]!.accept(WAITER);
  open[0]!.ready(WAITER);
  open[1]!.accept(WAITER);
  open[2]!.accept(OWNER);
  places.changeTable(SLUG, places.tables(SLUG)[9]!.id, { disabled: true });
  pretended = undefined;

  return {
    platform,
    /** From today: a sign-in from five weeks ago has run out. */
    ownerToken: (await team.signIn("owner", PASSWORD)).token,
    /** Free when the preview opens, for trying the customer page. */
    guestTable: `/t/${SLUG}/${places.tables(SLUG)[0]!.token}`,
    /** With the number of the order, when it is a new one. */
    onChange: (listener: (newOrder?: number) => void) =>
      platform.staffEvents.subscribe(SLUG, (event) => listener(event.type === "order" && event.isNew ? event.order.number : undefined)),
    countPending: () => visits.openOrders(SLUG).filter(({ status }) => status === "pending").length,
  };
}
