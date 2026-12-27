import { localTime } from "../../shared/hours.ts";
import { billFor, changeOrder, OPEN, type OrderChange } from "../../shared/orders.ts";
import { openSession, type TableSession, withOrder } from "../../shared/session.ts";
import { StaffError, type StaffOrder, type StaffReview, type StaffTable } from "../../shared/staff.ts";
import { isOver, keyOf, type SessionStore } from "../../shared/tables.ts";
import type { Order, OrderStatus } from "../../shared/types.ts";
import type { Activities } from "./activities.ts";
import type { Database } from "./database.ts";
import type { Hub } from "./hub.ts";
import type { Restaurants } from "./restaurants.ts";

/** What the staff screens hear about. "changed" means: fetch that again. */
export type StaffEvent =
  | { type: "order"; order: StaffOrder; isNew: boolean }
  | { type: "changed"; what: "restaurant" | "tables" | "team" | "reviews" | "records" };

interface OrderRow {
  session_id: string;
  table_id: string;
  table_label: string;
  day: string;
  data: string;
  staff: string;
}

type OnlyStaff = Pick<StaffOrder, "prints" | "printedAt" | "handled">;

const toStaffOrder = (row: OrderRow): StaffOrder => ({
  ...(JSON.parse(row.data) as Order), ...(JSON.parse(row.staff) as OnlyStaff),
  sessionId: row.session_id, day: row.day, table: { id: row.table_id, label: row.table_label },
});

/** The order as the phones know it. */
const toOrder = ({ sessionId: _s, day: _d, table: _t, prints: _p, printedAt: _a, handled: _h, ...order }: StaffOrder): Order => order;

const ACTIVITY_OF = { accepted: "orderAccepted", ready: "orderReady", completed: "orderCompleted", pending: "orderReopened" } as const;

export interface OrderSearch {
  /** An order number or the name of a table. */
  text?: string;
  status?: OrderStatus;
  from?: string;
  to?: string;
  /** Continue after this order. */
  after?: string;
}

const PAGE = 40;

/** Everything that happens at the tables: who sits there, their basket, and every order and review for good. */
export class Visits implements SessionStore {
  constructor(
    private readonly db: Database,
    private readonly restaurants: Restaurants,
    private readonly activities: Activities,
    private readonly phones: Hub<TableSession>,
    private readonly staff: Hub<StaffEvent>,
    private readonly newId: () => string,
    private readonly now: () => number,
  ) {}

  async read(key: string) {
    return this.load(key);
  }

  async update(key: string, change: (current: TableSession | undefined) => TableSession) {
    return this.db.transaction(() => {
      const before = this.load(key);
      const after = change(before);
      if (after !== before) {
        this.save(key, after);
        const known = before?.id === after.id ? before : undefined;
        const { slug, tableId } = this.split(key);
        for (const order of after.orders.slice(known?.orders.length ?? 0)) this.addOrder(slug, tableId, after.id, order);
        for (const { id, review } of after.guests) {
          if (review && !known?.guests.some((guest) => guest.id === id && guest.review)) this.addReview(slug, tableId, review);
        }
      }
      return after;
    });
  }

  nextOrderNumber(restaurant: string, day: string) {
    const counter = this.db.get<{ day: string; last: number }>("SELECT day, last FROM counters WHERE restaurant = ?", restaurant);
    const last = counter?.day === day ? counter.last + 1 : 1;
    this.db.run("INSERT OR REPLACE INTO counters (restaurant, day, last) VALUES (?, ?, ?)", restaurant, day, last);
    return last;
  }

  subscribe(key: string, listener: (session: TableSession) => void) {
    return this.phones.subscribe(key, listener);
  }

  order(slug: string, id: string): StaffOrder {
    const row = this.db.get<OrderRow>("SELECT * FROM orders WHERE restaurant = ? AND id = ?", slug, id);
    if (!row) throw new StaffError("notFound");
    return toStaffOrder(row);
  }

  /** `seen` is the state on the screen of whoever pressed the button. If a colleague was quicker, they get to see that first. */
  changeOrder(slug: string, id: string, seen: OrderStatus, change: OrderChange, by: string): StaffOrder {
    return this.db.transaction(() => {
      const order = this.order(slug, id);
      if (change.type === "status" && order.status === change.status) return order;
      const changed = order.status === seen ? changeOrder(order, change) : undefined;
      if (!changed) throw new StaffError("changed", order);

      const at = new Date(this.now()).toISOString();
      const moved = changed.status !== order.status;
      const next: StaffOrder = {
        ...order, ...changed, rejected: changed.rejected,
        handled: moved ? { ...order.handled, [changed.status]: { at, by } } : order.handled,
      };
      const about = { order: order.number, table: order.table.label };
      if (change.type === "status") this.activities.add(slug, by, ACTIVITY_OF[change.status], about);
      else if (change.type === "reject") this.activities.add(slug, by, "orderRejected", { ...about, ...change.rejection });
      else {
        const ids = change.type === "rejectLines" ? change.lineIds : [change.lineId];
        for (const line of order.lines.filter((candidate) => ids.includes(candidate.id))) {
          const why = change.type === "rejectLines" ? change.rejection : undefined;
          this.activities.add(slug, by, why ? "dishRejected" : "dishRestored", { ...about, dish: this.dishName(slug, line.name), ...why });
        }
      }
      this.saveOrder(slug, next);
      return next;
    });
  }

  printed(slug: string, id: string, by: string): StaffOrder {
    return this.db.transaction(() => {
      const order = this.order(slug, id);
      const next = { ...order, prints: order.prints + 1, printedAt: new Date(this.now()).toISOString() };
      this.activities.add(slug, by, "orderPrinted", { order: order.number, table: order.table.label });
      this.saveOrder(slug, next, false);
      return next;
    });
  }

  openOrders(slug: string): StaffOrder[] {
    const states = OPEN.map((status) => `'${status}'`).join();
    return this.db.all<OrderRow>(`SELECT * FROM orders WHERE restaurant = ? AND status IN (${states}) ORDER BY placed_at, number`, slug).map(toStaffOrder);
  }

  search(slug: string, { text = "", status, from, to, after }: OrderSearch): { orders: StaffOrder[]; more: boolean } {
    const where = ["restaurant = ?"];
    const values: (string | number)[] = [slug];
    const also = (sql: string, ...more: (string | number)[]) => {
      where.push(sql);
      values.push(...more);
    };
    const wanted = text.trim();
    const number = /^#?(\d{1,9})$/.exec(wanted)?.[1];
    if (number && wanted.startsWith("#")) also("number = ?", Number(number));
    else if (number) also("(number = ? OR table_label = ?)", Number(number), number);
    else if (wanted) {
      // "Table 5" and "bàn 5" mean the table called "5".
      const label = wanted.replace(/^(table|bàn|테이블)\s+/i, "");
      also("(table_label = ? COLLATE NOCASE OR instr(lower(table_label), ?) > 0)", label, wanted.toLowerCase());
    }
    if (status) also("status = ?", status);
    if (from) also("day >= ?", from);
    if (to) also("day <= ?", to);
    if (after) also("(placed_at, id) < (SELECT placed_at, id FROM orders WHERE id = ?)", after);
    const rows = this.db.all<OrderRow>(`SELECT * FROM orders WHERE ${where.join(" AND ")} ORDER BY placed_at DESC, id DESC LIMIT ${PAGE + 1}`, ...values);
    return { orders: rows.slice(0, PAGE).map(toStaffOrder), more: rows.length > PAGE };
  }

  tables(slug: string): StaffTable[] {
    const { restaurant } = this.restaurants.get(slug);
    const { places } = this.restaurants.plan(slug);
    return this.restaurants.tables(slug).map(({ id, label, token, disabled }) => {
      const found = this.load(keyOf(slug, id));
      const visit = found && !isOver(found, restaurant, this.now()) ? found : undefined;
      const orders = visit?.orders.length
        ? this.db.all<OrderRow>("SELECT * FROM orders WHERE session_id = ? ORDER BY placed_at, number", visit.id).map(toStaffOrder)
        : [];
      return {
        id, label, token, disabled: Boolean(disabled), orders, bill: billFor(orders), place: places[id]!,
        guests: visit?.guests.length ?? 0,
        choosing: visit?.basket.reduce((sum, line) => sum + line.quantity, 0) ?? 0,
      };
    });
  }

  /** The guests have paid and left. Their phones are told, and whoever scans next starts with an empty table. */
  clearTable(slug: string, tableId: string, by: string) {
    this.db.transaction(() => {
      const { label } = this.restaurants.table(slug, tableId);
      const key = keyOf(slug, tableId);
      const visit = this.load(key);
      const orders = visit?.orders.length ? this.db.all<OrderRow>("SELECT * FROM orders WHERE session_id = ?", visit.id).map(toStaffOrder) : [];
      if (orders.some((order) => order.status === "pending")) throw new StaffError("inUse");
      for (const order of orders.filter(({ status }) => OPEN.includes(status))) this.changeOrder(slug, order.id, order.status, { type: "status", status: "completed" }, by);
      this.save(key, openSession({ now: this.now(), newId: this.newId }));
      this.activities.add(slug, by, "tableCleared", { table: label });
    });
  }

  /** Forgets who sat at a table, without a word in the activity list. For a table that is taken away or gets a new code. */
  forgetTable(slug: string, tableId: string) {
    if (this.db.get("SELECT 1 FROM orders WHERE restaurant = ? AND table_id = ? AND status IN ('pending', 'accepted', 'ready')", slug, tableId)) {
      throw new StaffError("inUse");
    }
    this.save(keyOf(slug, tableId), openSession({ now: this.now(), newId: this.newId }));
  }

  reviews(slug: string, limit: number): StaffReview[] {
    return this.db.all<StaffReview>(
      "SELECT id, table_label AS \"table\", stars, name, text, sent_at AS sentAt FROM reviews WHERE restaurant = ? ORDER BY sent_at DESC, id DESC LIMIT ?", slug, limit,
    ).map((review) => ({ ...review }));
  }

  rating(slug: string) {
    const row = this.db.get<{ average: number | null; count: number }>("SELECT AVG(stars) AS average, COUNT(*) AS count FROM reviews WHERE restaurant = ?", slug)!;
    return { average: row.average ?? 0, count: row.count };
  }

  /** Before opening for real: takes out everything that was ordered while trying the system. */
  clearRecords(slug: string, by: string) {
    this.db.transaction(() => {
      this.db.run("DELETE FROM orders WHERE restaurant = ?", slug);
      this.db.run("DELETE FROM reviews WHERE restaurant = ?", slug);
      this.db.run("DELETE FROM counters WHERE restaurant = ?", slug);
      for (const { id } of this.restaurants.tables(slug)) this.save(keyOf(slug, id), openSession({ now: this.now(), newId: this.newId }));
      this.activities.add(slug, by, "recordsCleared", {});
      this.db.afterCommit(() => this.staff.tell(slug, { type: "changed", what: "records" }));
    });
  }

  /** Visits nobody can come back to. Their orders stay. */
  tidy() {
    for (const { key, data } of this.db.all<{ key: string; data: string }>("SELECT key, data FROM visits")) {
      const visit = JSON.parse(data) as TableSession;
      if (this.now() - visit.lastActivityAt > 2 * 24 * 3600_000) this.db.run("DELETE FROM visits WHERE key = ?", key);
    }
  }

  // The next three are also used once, to take over what was saved before there was a database.

  save(key: string, visit: TableSession) {
    this.db.run("INSERT OR REPLACE INTO visits (key, data) VALUES (?, ?)", key, JSON.stringify(visit));
    this.db.afterCommit(() => {
      this.phones.tell(key, visit);
      this.staff.tell(this.split(key).slug, { type: "changed", what: "tables" });
    });
  }

  addOrder(slug: string, tableId: string, sessionId: string, order: Order, handled: StaffOrder["handled"] = {}) {
    const { restaurant } = this.restaurants.get(slug);
    const { date, time } = localTime(Date.parse(order.placedAt), restaurant.timeZone);
    const table = this.restaurants.tables(slug).find(({ id }) => id === tableId) ?? { id: tableId, label: "?" };
    const placed: StaffOrder = { ...order, sessionId, day: date, table: { id: table.id, label: table.label }, prints: 0, handled };
    this.db.run(
      `INSERT INTO orders (id, restaurant, table_id, table_label, session_id, number, placed_at, day, hour, status, service, tax, total, data, staff)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      order.id, slug, table.id, table.label, sessionId, order.number, Date.parse(order.placedAt), date, Number(time.slice(0, 2)),
      order.status, order.service, order.tax, order.total, JSON.stringify(order), JSON.stringify({ prints: 0, handled }),
    );
    this.saveLines(order);
    this.db.afterCommit(() => this.staff.tell(slug, { type: "order", order: placed, isNew: true }));
  }

  addReview(slug: string, tableId: string, { stars, name, text, sentAt }: { stars: number; name: string; text: string; sentAt: string }) {
    const label = this.restaurants.tables(slug).find(({ id }) => id === tableId)?.label ?? "?";
    this.db.run("INSERT INTO reviews (restaurant, table_label, stars, name, text, sent_at) VALUES (?, ?, ?, ?, ?, ?)", slug, label, stars, name, text, sentAt);
    this.db.afterCommit(() => this.staff.tell(slug, { type: "changed", what: "reviews" }));
  }

  private saveOrder(slug: string, order: StaffOrder, forPhones = true) {
    const { prints, printedAt, handled } = order;
    const plain = toOrder(order);
    this.db.run(
      "UPDATE orders SET status = ?, service = ?, tax = ?, total = ?, data = ?, staff = ? WHERE id = ?",
      order.status, order.service, order.tax, order.total, JSON.stringify(plain), JSON.stringify({ prints, printedAt, handled }), order.id,
    );
    this.saveLines(plain);
    this.db.afterCommit(() => this.staff.tell(slug, { type: "order", order, isNew: false }));
    if (!forPhones) return;
    const key = keyOf(slug, order.table.id);
    const visit = this.load(key);
    if (visit?.id === order.sessionId) this.save(key, withOrder(visit, plain, this.now()));
  }

  private saveLines(order: Order) {
    this.db.run("DELETE FROM order_lines WHERE order_id = ?", order.id);
    for (const line of order.lines) {
      this.db.run(
        "INSERT INTO order_lines (order_id, item, category, name, quantity, total, rejected) VALUES (?, ?, ?, ?, ?, ?, ?)",
        order.id, line.itemId, line.category, JSON.stringify(line.name), line.quantity, line.total, line.rejected ? 1 : 0,
      );
    }
  }

  private load(key: string): TableSession | undefined {
    const row = this.db.get<{ data: string }>("SELECT data FROM visits WHERE key = ?", key);
    return row && (JSON.parse(row.data) as TableSession);
  }

  private split(key: string) {
    const [slug = "", tableId = ""] = key.split("/");
    return { slug, tableId };
  }

  private dishName(slug: string, name: Order["lines"][number]["name"]) {
    return name[this.restaurants.get(slug).restaurant.defaultLanguage] || name.en;
  }
}
