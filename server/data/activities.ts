import type { Activity, ActivityType } from "../../shared/staff.ts";
import type { Database } from "./database.ts";

const PAGE = 60;

/** Who did what, for the owner to look back at. Names are written in, so they stay right after someone leaves. */
export class Activities {
  constructor(private readonly db: Database, private readonly now: () => number) {}

  add(restaurant: string, who: string, what: ActivityType, details: Activity["details"] = {}) {
    this.db.run(
      "INSERT INTO activity (restaurant, at, who, what, details) VALUES (?, ?, ?, ?, ?)",
      restaurant, new Date(this.now()).toISOString(), who, what, JSON.stringify(details),
    );
  }

  list(restaurant: string, { before, who }: { before?: number; who?: string }): { activity: Activity[]; more: boolean } {
    const rows = this.db.all<Omit<Activity, "details"> & { details: string }>(
      `SELECT id, at, who, what, details FROM activity WHERE restaurant = ? AND id < ? ${who ? "AND who = ?" : ""} ORDER BY id DESC LIMIT ${PAGE + 1}`,
      restaurant, before ?? Number.MAX_SAFE_INTEGER, ...(who ? [who] : []),
    );
    return {
      activity: rows.slice(0, PAGE).map((row) => ({ ...row, details: JSON.parse(row.details) as Activity["details"] })),
      more: rows.length > PAGE,
    };
  }

  tidy() {
    this.db.run("DELETE FROM activity WHERE at < ?", new Date(this.now() - 400 * 24 * 3600_000).toISOString());
  }
}
