import { plusDays } from "../../shared/days.ts";
import { categoryOf } from "../../shared/menu.ts";
import { localTime } from "../../shared/hours.ts";
import { COUNTED } from "../../shared/orders.ts";
import type { Dish, Figures, Overview, Period, Sales } from "../../shared/staff.ts";
import type { Text } from "../../shared/types.ts";
import type { Database } from "./database.ts";
import type { Restaurants } from "./restaurants.ts";
import type { Visits } from "./visits.ts";

const counted = `status IN (${COUNTED.map((status) => `'${status}'`).join()})`;

/** Weeks start on Monday. */
export function rangeOf(period: Period, date: string): { from: string; to: string } {
  if (period === "day") return { from: date, to: date };
  if (period === "week") {
    const from = plusDays(date, -((new Date(date).getUTCDay() + 6) % 7));
    return { from, to: plusDays(from, 6) };
  }
  const from = `${date.slice(0, 8)}01`;
  const [year, month] = from.split("-").map(Number) as [number, number];
  return { from, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) };
}

const POPULAR_DAYS = 30;
const SHOWN = 5;

export class SalesReport {
  constructor(
    private readonly db: Database,
    private readonly restaurants: Restaurants,
    private readonly visits: Visits,
    private readonly now: () => number,
  ) {}

  overview(slug: string): Overview {
    const { restaurant } = this.restaurants.get(slug);
    const now = this.now();
    const { date } = localTime(now, restaurant.timeZone);
    const { placed, pending } = this.db.get<{ placed: number; pending: number }>(
      "SELECT COUNT(*) AS placed, (SELECT COUNT(*) FROM orders WHERE restaurant = ?1 AND status = 'pending') AS pending FROM orders WHERE restaurant = ?1 AND day = ?2",
      slug, date,
    )!;
    const [yesterday, sameTime] = [plusDays(date, -1), now - 24 * 3600_000];
    const placedBefore = this.db.get<{ placed: number }>("SELECT COUNT(*) AS placed FROM orders WHERE restaurant = ? AND day = ? AND placed_at <= ?", slug, yesterday, sameTime)!;
    const first = plusDays(date, -7);
    const sold = this.perPart(slug, "day", first, date);
    const dishes = this.dishes(slug, plusDays(date, 1 - POPULAR_DAYS), date);
    const top = dishes.filter(({ quantity }) => quantity > 0).slice(0, SHOWN);
    return {
      date,
      today: { ...this.figures(slug, date, date), placed, pending },
      yesterdaySoFar: { ...this.figures(slug, yesterday, yesterday, sameTime), placed: placedBefore.placed },
      days: Array.from({ length: 8 }, (_, index) => {
        const day = plusDays(first, index);
        return { date: day, revenue: sold.get(day)?.revenue ?? 0, orders: sold.get(day)?.orders ?? 0 };
      }),
      popular: top,
      // Only what guests could have ordered, and nothing that is also a favourite.
      unpopular: dishes
        .filter(({ id }) => restaurant.menu.items[id] && !restaurant.menu.items[id].soldOut && !top.some((dish) => dish.id === id))
        .slice(-SHOWN).reverse(),
      recent: this.visits.search(slug, {}).orders.slice(0, 6),
      rating: this.visits.rating(slug),
      reviews: this.visits.reviews(slug, 3),
    };
  }

  sales(slug: string, period: Period, date: string): Sales {
    const { restaurant: { menu, timeZone } } = this.restaurants.get(slug);
    const { from, to } = rangeOf(period, date);
    const earlier = rangeOf(period, plusDays(from, -1));
    const now = this.now();
    const today = localTime(now, timeZone).date;
    const running = from <= today && today <= to;
    const sameMoment = now - (Date.parse(from) - Date.parse(earlier.from));
    const perPart = this.perPart(slug, period === "day" ? "hour" : "day", from, to);
    const days: string[] = [];
    for (let day = from; day <= to; day = plusDays(day, 1)) days.push(day);
    const hours = [...perPart.keys()].map(Number);
    const parts = period === "day"
      ? Array.from({ length: hours.length ? Math.max(...hours) - Math.min(...hours) + 1 : 0 }, (_, index) => String(Math.min(...hours) + index))
      : days;
    const dishes = this.dishes(slug, from, to);

    const groups = new Map<string, Sales["categories"][number]>(menu.categories.map(({ id, name }) => [id, { id, name, quantity: 0, revenue: 0 }]));
    const lines = this.db.all<{ item: string; category: string; quantity: number; revenue: number }>(
      `SELECT item, category, SUM(quantity) AS quantity, SUM(l.total) AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id
       WHERE restaurant = ? AND day BETWEEN ? AND ? AND ${counted} AND rejected = 0 GROUP BY item, category`, slug, from, to,
    );
    for (const line of lines) {
      // Where the dish is now, so moving a dish keeps its past sales with it.
      const id = categoryOf(menu, line.item)?.id ?? (groups.has(line.category) ? line.category : "");
      const group = groups.get(id) ?? { id: "", name: { en: "No longer on the menu", vi: "Không còn trong thực đơn", ko: "현재 메뉴에 없음" }, quantity: 0, revenue: 0 };
      groups.set(id, { ...group, quantity: group.quantity + line.quantity, revenue: group.revenue + line.revenue });
    }

    const added = this.db.get<{ service: number; tax: number }>(
      `SELECT COALESCE(SUM(service), 0) AS service, COALESCE(SUM(tax), 0) AS tax FROM orders WHERE restaurant = ? AND day BETWEEN ? AND ? AND ${counted}`,
      slug, from, to,
    )!;
    const rejected = this.db.get<{ orders: number; dishes: number }>(
      `SELECT COUNT(DISTINCT CASE WHEN status = 'rejected' THEN o.id END) AS orders,
         COALESCE(SUM(CASE WHEN status <> 'rejected' AND rejected = 1 THEN quantity END), 0) AS dishes
       FROM orders o JOIN order_lines l ON o.id = l.order_id WHERE restaurant = ? AND day BETWEEN ? AND ?`, slug, from, to,
    )!;
    return {
      period, from, to, dishes, ...added, rejected: { ...rejected },
      ...this.figures(slug, from, to),
      before: this.figures(slug, earlier.from, earlier.to, running ? sameMoment : undefined),
      running,
      parts: parts.map((at) => ({ at, revenue: perPart.get(at)?.revenue ?? 0, orders: perPart.get(at)?.orders ?? 0 })),
      categories: [...groups.values()].sort((a, b) => b.revenue - a.revenue),
    };
  }

  private figures(slug: string, from: string, to: string, until = Number.MAX_SAFE_INTEGER): Figures {
    const { revenue, orders, completed } = this.db.get<{ revenue: number; orders: number; completed: number }>(
      `SELECT COALESCE(SUM(total), 0) AS revenue, COUNT(*) AS orders, COALESCE(SUM(status = 'completed'), 0) AS completed
       FROM orders WHERE restaurant = ? AND day BETWEEN ? AND ? AND placed_at <= ? AND ${counted}`, slug, from, to, until,
    )!;
    return { revenue, orders, completed, average: orders ? Math.round(revenue / orders) : 0 };
  }

  private perPart(slug: string, part: "day" | "hour", from: string, to: string) {
    const rows = this.db.all<{ part: string | number; revenue: number; orders: number }>(
      `SELECT ${part} AS part, SUM(total) AS revenue, COUNT(*) AS orders FROM orders
       WHERE restaurant = ? AND day BETWEEN ? AND ? AND ${counted} GROUP BY ${part}`, slug, from, to,
    );
    return new Map(rows.map((row) => [String(row.part), row]));
  }

  /** Dishes on the menu that nobody ordered are part of the answer too. */
  private dishes(slug: string, from: string, to: string): Dish[] {
    const { restaurant: { menu } } = this.restaurants.get(slug);
    const rows = this.db.all<{ item: string; name: string; quantity: number; revenue: number }>(
      `SELECT item, MAX(name) AS name, SUM(quantity) AS quantity, SUM(l.total) AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id
       WHERE restaurant = ? AND day BETWEEN ? AND ? AND ${counted} AND rejected = 0 GROUP BY item`, slug, from, to,
    );
    const sold = new Map(rows.map((row) => [row.item, row]));
    const onMenu = menu.categories.flatMap((category) => category.items).flatMap((id) => menu.items[id] ?? []);
    const gone = rows.filter(({ item }) => !menu.items[item]);
    return [
      ...onMenu.map(({ id, name, image }) => ({ id, name, image, quantity: sold.get(id)?.quantity ?? 0, revenue: sold.get(id)?.revenue ?? 0 })),
      ...gone.map(({ item, name, quantity, revenue }) => ({ id: item, name: JSON.parse(name) as Text, image: "", quantity, revenue })),
    ].sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue);
  }
}
