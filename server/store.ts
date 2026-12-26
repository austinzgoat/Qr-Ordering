import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { MemoryStore, type Saved } from "../shared/memory-store.ts";
import type { TableSession } from "../shared/session.ts";

/**
 * Copies the tables in memory to one file, so a restart does not empty anyone's basket.
 * Every placed order is also written at once to orders.jsonl next to it, and every review to reviews.jsonl.
 * Both stay there after the table is cleared.
 * Meant for a single server process. Swap for a database-backed SessionStore before running several.
 */
export class FileStore extends MemoryStore {
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly file: string) {
    super();
    mkdirSync(dirname(file), { recursive: true });
    try {
      this.saved = JSON.parse(readFileSync(file, "utf8")) as Saved;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  protected override changed(table: string, before: TableSession | undefined, after: TableSession) {
    const append = (file: string, record: object) =>
      appendFileSync(join(dirname(this.file), file), `${JSON.stringify({ table, sessionId: after.id, ...record })}\n`);
    const order = after.orders.at(-1);
    if (order && order.id !== before?.orders.at(-1)?.id) append("orders.jsonl", order);
    for (const { id, number, review } of after.guests) {
      const known = before?.id === after.id && before.guests.some((guest) => guest.id === id && guest.review);
      if (review && !known) append("reviews.jsonl", { guest: number, ...review });
    }
    this.timer ??= setTimeout(() => this.flush(), 200);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved));
    renameSync(`${this.file}.tmp`, this.file);
  }
}
