import { createHmac, randomInt } from "node:crypto";
import type { Table } from "../shared/types.ts";

/** Without 0/O, 1/l/I, so a code can still be read out or typed if a card gets damaged. */
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
const LENGTH = 16;

export const newToken = () => Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/**
 * The tables with the codes used in the real QR links. The tokens in tables.json can be read by anyone who can read
 * the project, so a real site mixes them with a secret that is kept on the server only. Without the secret nobody
 * can work out a table's link, and giving a table a new token still gives it a new link.
 */
export function withLiveCodes<Entry extends { restaurant: { slug: string }; tables: Table[] }>(entries: Entry[], secret: string): Entry[] {
  return entries.map((entry) => ({
    ...entry,
    tables: entry.tables.map((table) => {
      const bytes = createHmac("sha256", secret).update(`${entry.restaurant.slug}/${table.id}/${table.token}`).digest();
      return { ...table, token: Array.from(bytes.subarray(0, LENGTH), (byte) => ALPHABET[byte % ALPHABET.length]).join("") };
    }),
  }));
}

/** Long enough that it cannot be guessed. */
export const isStrongSecret = (secret: string | undefined): secret is string => (secret?.length ?? 0) >= 32;
