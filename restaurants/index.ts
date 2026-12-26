import type { Directory } from "../shared/tables.ts";
import type { Restaurant, Table } from "../shared/types.ts";
import { tondo } from "./tondo/restaurant.ts";
import tondoTables from "./tondo/tables.json" with { type: "json" };

/** Every restaurant on the platform. A database replaces this list when the admin side is built. */
export const restaurants: { restaurant: Restaurant; tables: Table[] }[] = [{ restaurant: tondo, tables: tondoTables }];

export const directoryOf = (entries: typeof restaurants): Directory => ({
  find(slug, token) {
    const entry = entries.find(({ restaurant }) => restaurant.slug === slug);
    const table = entry?.tables.find((candidate) => candidate.token === token);
    return entry && table ? { restaurant: entry.restaurant, table } : undefined;
  },
});

/** With the codes from tables.json: for development, tests and the preview. */
export const directory = directoryOf(restaurants);
