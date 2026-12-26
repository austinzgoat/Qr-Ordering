import { localTime, openingOf } from "./hours.ts";
import { applyCommand, join, openSession, type TableSession, toView } from "./session.ts";
import { type Command, OrderingError, type Restaurant, type Table, type TableView } from "./types.ts";

/** Where sessions live: a database on the server, memory in the preview. `update` must run its changes for one table one after another. */
export interface SessionStore {
  read(key: string): Promise<TableSession | undefined>;
  update(key: string, change: (current: TableSession | undefined) => TableSession): Promise<TableSession>;
  nextOrderNumber(restaurant: string, day: string): number;
  subscribe(key: string, listener: (session: TableSession) => void): () => void;
}

export const keyOf = (slug: string, tableId: string) => `${slug}/${tableId}`;

/** Long enough without any activity that the guests have surely left. */
export const isOver = (session: TableSession, restaurant: Restaurant, now: number) =>
  now - session.lastActivityAt > restaurant.tableIdleMinutes * 60_000;

export interface Directory {
  find(slug: string, token: string): { restaurant: Restaurant; table: Table } | undefined;
}

export interface Joined {
  guest: number;
  view: TableView;
}

/** Everything a customer's phone can do. The web server and the in-browser preview both call this. */
export class TableService {
  constructor(
    private readonly directory: Directory,
    private readonly store: SessionStore,
    private readonly newId: () => string,
    private readonly now: () => number = Date.now,
  ) {}

  open(slug: string, token: string) {
    const found = this.directory.find(slug, token);
    if (!found) throw new OrderingError("unknownTable");
    if (found.table.disabled) throw new OrderingError("tableOff");
    return { ...found, key: keyOf(slug, found.table.id), opening: openingOf(found.restaurant, this.now()) };
  }

  async join(slug: string, token: string, guestId: string): Promise<Joined> {
    const { key, restaurant } = this.open(slug, token);
    let guest = 0;
    const session = await this.store.update(key, (current) => {
      const live = current && !this.isOver(current, restaurant) ? current : openSession({ now: this.now(), newId: this.newId });
      const joined = join(live, guestId, this.now());
      guest = joined.number;
      return joined.session;
    });
    return { guest, view: toView(session) };
  }

  async run(slug: string, token: string, guestId: string, sessionId: string, commandId: string, command: Command) {
    const { key, restaurant, opening } = this.open(slug, token);
    const session = await this.store.update(key, (current) => {
      if (!current || current.id !== sessionId || this.isOver(current, restaurant)) throw new OrderingError("sessionEnded");
      return applyCommand(current, guestId, commandId, command, {
        menu: restaurant.menu,
        charges: restaurant.charges,
        open: opening.open,
        now: this.now(),
        newId: this.newId,
        nextOrderNumber: () => this.store.nextOrderNumber(slug, localTime(this.now(), restaurant.timeZone).date),
      });
    });
    return toView(session);
  }

  subscribe(slug: string, token: string, listener: (view: TableView) => void) {
    return this.store.subscribe(this.open(slug, token).key, (session) => listener(toView(session)));
  }

  private isOver(session: TableSession, restaurant: Restaurant) {
    return isOver(session, restaurant, this.now());
  }
}
