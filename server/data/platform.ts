import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { TableSession } from "../../shared/session.ts";
import type { StaffSettings } from "../../shared/staff.ts";
import { TableService } from "../../shared/tables.ts";
import type { Restaurant, Table } from "../../shared/types.ts";
import { Activities } from "./activities.ts";
import { Database } from "./database.ts";
import { takeOverEarlierFiles } from "./earlier-files.ts";
import { Hub } from "./hub.ts";
import { Restaurants } from "./restaurants.ts";
import { SalesReport } from "./sales.ts";
import { Team } from "./team.ts";
import { type StaffEvent, Visits } from "./visits.ts";

const usualSettings = (restaurant: Restaurant): StaffSettings => ({
  notifications: { sound: true, repeat: true, popup: false, lateMinutes: 5 },
  ticket: { width: 80, language: restaurant.defaultLanguage, auto: false },
});

export interface PlatformOptions {
  /** Holds the database, uploaded pictures and copies of the database. ":memory:" keeps nothing, for tests. */
  folder: string;
  /** Put in the database when they are not there yet. After that, the staff screens decide what they are like. */
  restaurants: { restaurant: Restaurant; tables: Table[] }[];
  /** Makes the link for the first owner of each restaurant. */
  secret: string;
  now?: () => number;
  newId?: () => string;
}

/** Everything the server knows and can do, for every restaurant. */
export class Platform {
  readonly pictures: string;
  readonly restaurants: Restaurants;
  readonly activities: Activities;
  readonly visits: Visits;
  readonly sales: SalesReport;
  readonly team: Team;
  readonly service: TableService;
  readonly staffEvents = new Hub<StaffEvent>();
  /** Tells phones that the menu, the opening hours or the tables of their restaurant changed. */
  readonly restaurantChanged = new Hub<void>();
  readonly db: Database;
  readonly now: () => number;
  readonly newId: () => string;
  private readonly copies: string;

  constructor({ folder, restaurants, secret, now = Date.now, newId = randomUUID }: PlatformOptions) {
    const inMemory = folder === ":memory:";
    this.now = now;
    this.newId = newId;
    this.db = new Database(inMemory ? folder : join(folder, "restaurants.db"));
    this.pictures = inMemory ? "" : join(folder, "uploads");
    this.copies = inMemory ? "" : join(folder, "backups");
    this.activities = new Activities(this.db, now);
    this.restaurants = new Restaurants(this.db);
    const phones = new Hub<TableSession>();
    this.visits = new Visits(this.db, this.restaurants, this.activities, phones, this.staffEvents, newId, now);
    this.sales = new SalesReport(this.db, this.restaurants, this.visits, now);
    this.team = new Team(this.db, this.activities, newId, now, secret);
    this.service = new TableService(this.restaurants, this.visits, newId, now);

    for (const { restaurant, tables } of restaurants) {
      if (this.restaurants.has(restaurant.slug)) continue;
      this.db.transaction(() => {
        this.restaurants.create({ restaurant, settings: usualSettings(restaurant) }, tables);
        if (!inMemory) takeOverEarlierFiles(folder, restaurant.slug, this.restaurants, this.visits, now());
      });
    }
  }

  /** The restaurant itself or its tables changed: everyone looking at them gets the new version. */
  tellAboutRestaurant(slug: string, what: "restaurant" | "tables" = "restaurant") {
    this.db.afterCommit(() => {
      this.staffEvents.tell(slug, { type: "changed", what });
      this.restaurantChanged.tell(slug, undefined);
    });
  }

  /** Once a day: a copy of the database for each of the last seven days, and out with what nobody needs any more. */
  tidy() {
    this.team.tidy();
    this.visits.tidy();
    this.activities.tidy();
    if (!this.copies) return;
    mkdirSync(this.copies, { recursive: true });
    const today = join(this.copies, `${new Date(this.now()).toISOString().slice(0, 10)}.db`);
    rmSync(today, { force: true });
    this.db.copyTo(today);
    for (const old of readdirSync(this.copies).sort().slice(0, -7)) rmSync(join(this.copies, old));
    this.removeUnusedPictures();
  }

  private removeUnusedPictures() {
    for (const slug of this.restaurants.slugs()) {
      const folder = join(this.pictures, slug);
      const used = JSON.stringify(this.restaurants.get(slug).restaurant);
      let files: string[];
      try {
        files = readdirSync(folder);
      } catch {
        continue; // This restaurant has no pictures of its own.
      }
      for (const file of files) {
        // Half a day, so a picture chosen for a dish that is still being written is left alone.
        const old = this.now() - statSync(join(folder, file)).mtimeMs > 12 * 3600_000;
        if (old && !used.includes(file.split(/[-.]/)[0]!)) rmSync(join(folder, file));
      }
    }
  }
}
