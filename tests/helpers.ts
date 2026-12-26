import { restaurants } from "../restaurants/index.ts";
import { createApp } from "../server/app.ts";
import { Platform } from "../server/data/platform.ts";
import { defaultSelection } from "../shared/menu.ts";
import { MemoryStore } from "../shared/memory-store.ts";
import { type SessionStore, TableService } from "../shared/tables.ts";
import type { Command, Selection } from "../shared/types.ts";
import { directory } from "../restaurants/index.ts";

export const { restaurant, tables } = restaurants[0]!;
export const { menu } = restaurant;
export const one = tables[0]!.token;
export const two = tables[1]!.token;

export function pick(itemId: string, change: Partial<Selection> = {}): Selection {
  const base = defaultSelection(menu, menu.items[itemId]!);
  return { ...base, ...change, choices: { ...base.choices, ...change.choices } };
}

export function setup<Store extends SessionStore>(store = new MemoryStore() as SessionStore as Store) {
  let ids = 0;
  const clock = { now: Date.parse("2027-01-05T12:00:00Z") };
  const newId = () => `id-${String(++ids).padStart(8, "0")}`;
  const service = new TableService(directory, store, newId, () => clock.now);
  const phone = async (guestId: string, token = one) => {
    const joined = await service.join("tondo", token, guestId);
    return {
      ...joined,
      run: (command: Command, commandId = newId(), sessionId = joined.view.sessionId) =>
        service.run("tondo", token, guestId, sessionId, commandId, command),
    };
  };
  return { service, store, clock, phone };
}

export const SECRET = "a-secret-that-only-the-server-knows";

/** The whole server with an empty database, and an owner who is signed in. */
export async function openRestaurant(folder = ":memory:", clock = { now: Date.parse("2027-01-05T05:00:00Z") }) {
  let ids = 0;
  const newId = () => `${folder === ":memory:" ? "id" : "disk"}-${String(++ids).padStart(12, "0")}`;
  const platform = new Platform({ folder, restaurants, secret: SECRET, now: () => clock.now, newId });
  const app = createApp(platform.service, undefined, platform);

  const phone = async (guestId = "guest-aaa", token = one) => {
    const joined = await platform.service.join("tondo", token, guestId);
    const run = (command: Command, commandId = newId()) => platform.service.run("tondo", token, guestId, joined.view.sessionId, commandId, command);
    return {
      ...joined, run,
      order: async (...dishes: Selection[]) => {
        let view = joined.view;
        for (const selection of dishes) view = await run({ type: "add", selection, quantity: 1 });
        view = await run({ type: "placeOrder", seenBasket: view.basketRevision });
        return view.orders.at(-1)!;
      },
      view: async () => (await platform.service.join("tondo", token, guestId)).view,
    };
  };

  const browser = () => {
    let cookie = "";
    const send = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const response = await app.request(`/api/staff${path}`, {
        method, headers: { ...(body !== undefined && { "Content-Type": "application/json" }), Cookie: cookie, ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const given = response.headers.get("Set-Cookie");
      if (given) cookie = given.split(";")[0]!;
      return { status: response.status, headers: response.headers, body: (await response.json()) as any };
    };
    return {
      send, get: (path: string) => send("GET", path), post: (path: string, body: unknown = {}) => send("POST", path, body),
      cookie: () => cookie,
    };
  };

  const owner = browser();
  const welcome = `/welcome/${platform.team.firstOwnerToken("tondo")}`;
  if (!platform.team.hasOwner("tondo")) await owner.post(welcome, { name: "Mai", login: "mai", password: "correct horse" });
  else await owner.post("/sign-in", { login: "mai", password: "correct horse" });
  return { platform, app, clock, phone, browser, owner, welcome };
}
