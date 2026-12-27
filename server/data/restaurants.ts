import { completePlan, type Place, type Plan, type Room } from "../../shared/floor.ts";
import type { StaffSettings, StaffErrorCode } from "../../shared/staff.ts";
import { StaffError } from "../../shared/staff.ts";
import type { Directory } from "../../shared/tables.ts";
import type { Restaurant, Table } from "../../shared/types.ts";
import type { Database } from "./database.ts";

export interface RestaurantRecord {
  restaurant: Restaurant;
  settings: StaffSettings;
}

interface TableRow {
  id: string;
  label: string;
  token: string;
  disabled: number;
  place: string | null;
}

const toTable = ({ id, label, token, disabled }: TableRow): Table => ({ id, label, token, disabled: Boolean(disabled) });

const byLabel = new Intl.Collator("en", { numeric: true });

/** What each restaurant is like: its settings, menu and tables. Changed from the staff screens. */
export class Restaurants implements Directory {
  /** Read on every request of every phone, so kept at hand instead of being unpacked each time. */
  private readonly known = new Map<string, RestaurantRecord>();

  constructor(private readonly db: Database) {}

  find(slug: string, token: string) {
    const row = this.db.get<TableRow>("SELECT * FROM tables WHERE restaurant = ? AND token = ?", slug, token);
    return row && { restaurant: this.get(slug).restaurant, table: toTable(row) };
  }

  has = (slug: string) => Boolean(this.db.get("SELECT 1 FROM restaurants WHERE slug = ?", slug));

  slugs = () => this.db.all<{ slug: string }>("SELECT slug FROM restaurants").map(({ slug }) => slug);

  get(slug: string): RestaurantRecord {
    const known = this.known.get(slug);
    if (known) return known;
    const row = this.db.get<{ data: string; settings: string }>("SELECT data, settings FROM restaurants WHERE slug = ?", slug);
    if (!row) throw new StaffError("notFound");
    const record = { restaurant: JSON.parse(row.data) as Restaurant, settings: JSON.parse(row.settings) as StaffSettings };
    this.known.set(slug, record);
    return record;
  }

  create(record: RestaurantRecord, tables: Table[]) {
    const { slug } = record.restaurant;
    this.db.run("INSERT INTO restaurants (slug, data, settings) VALUES (?, ?, ?)", slug, JSON.stringify(record.restaurant), JSON.stringify(record.settings));
    for (const { id, label, token } of tables) this.addTable(slug, { id, label, token });
  }

  save(slug: string, change: Partial<RestaurantRecord>): RestaurantRecord {
    const record = { ...this.get(slug), ...change };
    this.db.run("UPDATE restaurants SET data = ?, settings = ? WHERE slug = ?", JSON.stringify(record.restaurant), JSON.stringify(record.settings), slug);
    this.db.afterCommit(() => this.known.set(slug, record));
    return record;
  }

  tables(slug: string): Table[] {
    const rows = this.db.all<TableRow>("SELECT * FROM tables WHERE restaurant = ?", slug);
    return rows.map(toTable).sort((a, b) => byLabel.compare(a.label, b.label));
  }

  table(slug: string, id: string): Table {
    const row = this.db.get<TableRow>("SELECT * FROM tables WHERE restaurant = ? AND id = ?", slug, id);
    if (!row) throw new StaffError("notFound");
    return toTable(row);
  }

  addTable(slug: string, { id, label, token }: Pick<Table, "id" | "label" | "token">) {
    this.unlessLabelIsUsed(slug, label);
    this.db.run("INSERT INTO tables (restaurant, id, label, token) VALUES (?, ?, ?, ?)", slug, id, label, token);
  }

  changeTable(slug: string, id: string, change: Partial<Omit<Table, "id">>) {
    const table = { ...this.table(slug, id), ...change };
    this.unlessLabelIsUsed(slug, table.label, id);
    this.db.run(
      "UPDATE tables SET label = ?, token = ?, disabled = ? WHERE restaurant = ? AND id = ?",
      table.label, table.token, table.disabled ? 1 : 0, slug, id,
    );
  }

  removeTable(slug: string, id: string) {
    this.db.run("DELETE FROM tables WHERE restaurant = ? AND id = ?", slug, id);
  }

  /** The room as it was drawn. Until then, and for tables that came later, there is a suggestion. */
  plan(slug: string): Plan {
    const saved = this.db.get<{ room: string | null }>("SELECT room FROM restaurants WHERE slug = ?", slug)?.room;
    const rows = this.db.all<TableRow>("SELECT * FROM tables WHERE restaurant = ?", slug).sort((a, b) => byLabel.compare(a.label, b.label));
    const places = Object.fromEntries(rows.flatMap(({ id, place }) => (place ? [[id, JSON.parse(place) as Place]] : [])));
    return completePlan(rows, saved ? (JSON.parse(saved) as Room) : undefined, places);
  }

  savePlan(slug: string, { room, places }: Plan) {
    this.db.run("UPDATE restaurants SET room = ? WHERE slug = ?", JSON.stringify(room), slug);
    for (const [id, place] of Object.entries(places)) {
      // A table that a colleague deleted in the meantime is simply not there any more.
      this.db.run("UPDATE tables SET place = ? WHERE restaurant = ? AND id = ?", JSON.stringify(place), slug, id);
    }
  }

  private unlessLabelIsUsed(slug: string, label: string, except = "") {
    const used = this.tables(slug).some((table) => table.id !== except && table.label.toLowerCase() === label.toLowerCase());
    if (used) throw new StaffError("taken" satisfies StaffErrorCode);
  }
}
