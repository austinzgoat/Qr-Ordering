import { readFileSync } from "node:fs";
import { join } from "node:path";
import { orderLine, settle } from "../../shared/orders.ts";
import type { TableSession } from "../../shared/session.ts";
import { isOver } from "../../shared/tables.ts";
import type { BasketLine, Order, Restaurant, Review, ServiceMode } from "../../shared/types.ts";
import type { Restaurants } from "./restaurants.ts";
import type { Visits } from "./visits.ts";

type EarlierOrder = { id: string; number: number; placedAt: string; guest: number; lines: (BasketLine & { mode: ServiceMode; unitPrice: number; total: number })[] };

const read = (file: string) => {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
};
const lines = <T>(text = ""): T[] => text.split("\n").filter(Boolean).map((line) => JSON.parse(line) as T);

/**
 * The first version of the site kept tables.json, orders.jsonl and reviews.jsonl. This takes over what is in them, once, when a
 * restaurant is put in the database. The files themselves stay where they are.
 */
export function takeOverEarlierFiles(folder: string, slug: string, restaurants: Restaurants, visits: Visits, now: number) {
  const { restaurant } = restaurants.get(slug);
  const mine = (key: string) => key.startsWith(`${slug}/`);
  const saved = JSON.parse(read(join(folder, "tables.json")) ?? "{}") as {
    sessions?: Record<string, Omit<TableSession, "orders"> & { orders: EarlierOrder[] }>;
    counters?: Record<string, { day: string; last: number }>;
  };

  const sessions = Object.entries(saved.sessions ?? {}).filter(([key]) => mine(key));
  const atTable = new Set<string>();
  for (const [key, session] of sessions) {
    const live = !isOver(session as unknown as TableSession, restaurant, now);
    if (live) session.orders.forEach(({ id }) => atTable.add(id));
    visits.save(key, { ...session, orders: session.orders.map((order) => upgrade(restaurant, order, live ? "pending" : "completed")) });
  }
  const counter = saved.counters?.[slug];
  for (let last = 0; last < (counter?.last ?? 0); last++) visits.nextOrderNumber(slug, counter!.day);

  // Guests from before are long gone, so only what is on a table now still waits for an answer.
  for (const { table, sessionId, ...order } of lines<EarlierOrder & { table: string; sessionId: string }>(read(join(folder, "orders.jsonl")))) {
    if (!mine(table)) continue;
    visits.addOrder(slug, table.slice(slug.length + 1), sessionId, upgrade(restaurant, order, atTable.has(order.id) ? "pending" : "completed"));
  }
  for (const { table, stars, name, text, sentAt } of lines<Review & { table: string; sentAt: string }>(read(join(folder, "reviews.jsonl")))) {
    if (mine(table)) visits.addReview(slug, table.slice(slug.length + 1), { stars, name, text, sentAt });
  }
}

/** Prices stay what they were; names come from the menu, which has not changed since. */
function upgrade(restaurant: Restaurant, order: EarlierOrder, status: Order["status"]): Order {
  return settle({
    id: order.id, number: order.number, placedAt: order.placedAt, guest: order.guest, status, charges: { service: 0, tax: 0, taxIncluded: true },
    lines: order.lines.map((line) => ({ ...orderLine(restaurant.menu, line, line.mode), unitPrice: line.unitPrice, total: line.total })),
  });
}

