import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";

/** Each step runs once, in order. To change the tables later, add a step; never edit one that has been online. */
const STEPS = [`
  CREATE TABLE restaurants (slug TEXT PRIMARY KEY, data TEXT NOT NULL, settings TEXT NOT NULL) STRICT;

  CREATE TABLE tables (
    restaurant TEXT NOT NULL REFERENCES restaurants, id TEXT NOT NULL, label TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
    disabled INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (restaurant, id), UNIQUE (restaurant, label)
  ) STRICT;

  CREATE TABLE visits (key TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  CREATE TABLE counters (restaurant TEXT PRIMARY KEY, day TEXT NOT NULL, last INTEGER NOT NULL) STRICT;

  CREATE TABLE orders (
    id TEXT PRIMARY KEY, restaurant TEXT NOT NULL REFERENCES restaurants, table_id TEXT NOT NULL, table_label TEXT NOT NULL,
    session_id TEXT NOT NULL, number INTEGER NOT NULL, placed_at INTEGER NOT NULL, day TEXT NOT NULL, hour INTEGER NOT NULL,
    status TEXT NOT NULL, service INTEGER NOT NULL, tax INTEGER NOT NULL, total INTEGER NOT NULL,
    data TEXT NOT NULL, staff TEXT NOT NULL
  ) STRICT;
  CREATE INDEX orders_by_day ON orders (restaurant, day);
  CREATE INDEX orders_by_time ON orders (restaurant, placed_at);
  CREATE INDEX orders_by_status ON orders (restaurant, status);
  CREATE INDEX orders_by_visit ON orders (session_id);

  CREATE TABLE order_lines (
    order_id TEXT NOT NULL REFERENCES orders ON DELETE CASCADE, item TEXT NOT NULL, category TEXT NOT NULL, name TEXT NOT NULL,
    quantity INTEGER NOT NULL, total INTEGER NOT NULL, rejected INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX lines_by_order ON order_lines (order_id);

  CREATE TABLE reviews (
    id INTEGER PRIMARY KEY, restaurant TEXT NOT NULL REFERENCES restaurants, table_label TEXT NOT NULL,
    stars INTEGER NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, sent_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE staff (
    id TEXT PRIMARY KEY, restaurant TEXT NOT NULL REFERENCES restaurants, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE,
    password TEXT, role TEXT NOT NULL, permissions TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
    link TEXT UNIQUE, link_ends INTEGER, last_seen_at INTEGER
  ) STRICT;
  CREATE TABLE sign_ins (token TEXT PRIMARY KEY, staff_id TEXT NOT NULL REFERENCES staff ON DELETE CASCADE, ends INTEGER NOT NULL) STRICT;

  CREATE TABLE activity (
    id INTEGER PRIMARY KEY, restaurant TEXT NOT NULL REFERENCES restaurants, at TEXT NOT NULL, who TEXT NOT NULL,
    what TEXT NOT NULL, details TEXT NOT NULL
  ) STRICT;
  CREATE INDEX activity_by_restaurant ON activity (restaurant, id);
`, `
  ALTER TABLE restaurants ADD COLUMN room TEXT;
  ALTER TABLE tables ADD COLUMN place TEXT;
`];

type Row = Record<string, unknown>;

/** One file holding everything. Every call finishes before the next starts, so two people can never change the same thing halfway. */
export class Database {
  private readonly db: DatabaseSync;
  private readonly prepared = new Map<string, StatementSync>();
  private afterwards: (() => void)[] | undefined;

  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    const { user_version: done } = this.get<{ user_version: number }>("PRAGMA user_version")!;
    for (let step = done; step < STEPS.length; step++) {
      this.transaction(() => this.db.exec(`${STEPS[step]!}; PRAGMA user_version = ${step + 1};`));
    }
  }

  private statement(sql: string) {
    let statement = this.prepared.get(sql);
    if (!statement) this.prepared.set(sql, (statement = this.db.prepare(sql)));
    return statement;
  }

  get<T = Row>(sql: string, ...values: SQLInputValue[]) {
    return this.statement(sql).get(...values) as T | undefined;
  }

  all<T = Row>(sql: string, ...values: SQLInputValue[]) {
    return this.statement(sql).all(...values) as T[];
  }

  run(sql: string, ...values: SQLInputValue[]) {
    return Number(this.statement(sql).run(...values).changes);
  }

  /** All of it or none of it. */
  transaction<T>(work: () => T): T {
    if (this.afterwards) return work();
    const afterwards: (() => void)[] = (this.afterwards = []);
    this.db.exec("BEGIN IMMEDIATE");
    let result: T;
    try {
      result = work();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    } finally {
      this.afterwards = undefined;
    }
    for (const tell of afterwards) tell();
    return result;
  }

  /** Tells others about a change only once it is really saved. */
  afterCommit(tell: () => void) {
    if (this.afterwards) this.afterwards.push(tell);
    else tell();
  }

  /** A complete copy in a new file, safe while the site is in use. */
  copyTo(file: string) {
    this.db.prepare("VACUUM INTO ?").run(file);
  }

  close() {
    this.db.close();
  }
}
