import { restaurants } from "../restaurants/index.ts";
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
