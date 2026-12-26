import { applyCommand, join, openSession, type TableSession, toView } from "./session.ts";
import { type Command, OrderingError, type Restaurant, type Table, type TableView } from "./types.ts";

/**
 * Where sessions live. The first version keeps them in memory with a file copy; a database takes over by
 * implementing these four methods. `update` must run its changes for one table one after another.
 */
export interface SessionStore {
  read(key: string): Promise<TableSession | undefined>;
  update(key: string, change: (current: TableSession | undefined) => TableSession): Promise<TableSession>;
  nextOrderNumber(restaurant: string, day: string): number;
  subscribe(key: string, listener: (session: TableSession) => void): () => void;
}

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
    return { ...found, key: `${slug}/${found.table.id}` };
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
    const { key, restaurant } = this.open(slug, token);
    const session = await this.store.update(key, (current) => {
      if (!current || current.id !== sessionId || this.isOver(current, restaurant)) throw new OrderingError("sessionEnded");
      return applyCommand(current, guestId, commandId, command, {
        menu: restaurant.menu,
        now: this.now(),
        newId: this.newId,
        nextOrderNumber: () => this.store.nextOrderNumber(slug, new Date(this.now()).toLocaleDateString("en-CA", { timeZone: restaurant.timeZone })),
      });
    });
    return toView(session);
  }

  subscribe(slug: string, token: string, listener: (view: TableView) => void) {
    return this.store.subscribe(this.open(slug, token).key, (session) => listener(toView(session)));
  }

  private isOver(session: TableSession, restaurant: Restaurant) {
    return this.now() - session.lastActivityAt > restaurant.tableIdleMinutes * 60_000;
  }
}
