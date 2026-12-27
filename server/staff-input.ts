import { z } from "zod";
import { MOST_SEATS, ROOM_LIMITS, TABLE_SHAPES, THING_KINDS } from "../shared/floor.ts";
import { MIN_PASSWORD, PERIODS, PERMISSIONS, ROLES } from "../shared/staff.ts";
import { DISH_LABELS, LANGUAGES, ORDER_STATUSES, REJECT_REASONS } from "../shared/types.ts";

/** Everything the staff screens may send. Anything else is turned away before it reaches the database. */

const short = z.string().trim().max(80);
const named = short.min(1);
const id = z.string().min(1).max(64);
const date = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text = (max: number) => z.object({ en: z.string().trim().max(max), vi: z.string().trim().max(max), ko: z.string().trim().max(max) });
const money = z.number().int().min(0).max(1_000_000_000);
/** A picture on this site, never one from somewhere else. */
const path = z.string().max(200).regex(/^(\/[\w-]+)+(\.\w+)?$/);

const food = {
  diet: z.enum(["vegan", "vegetarian"]).optional(),
  spicy: z.boolean().optional(),
  allergens: z.array(z.enum(["gluten", "milk", "egg", "soy", "nuts", "sesame", "fish", "crustaceans", "mustard", "sulphites", "celery"])).max(11).optional(),
};

const rejection = z.object({ reason: z.enum(REJECT_REASONS), text: z.string().trim().max(200) })
  .refine(({ reason, text: words }) => reason !== "other" || words.length > 0);

export const orderChange = z.object({
  seen: z.enum(ORDER_STATUSES),
  change: z.discriminatedUnion("type", [
    z.object({ type: z.literal("status"), status: z.enum(["pending", "accepted", "ready", "completed"]) }),
    z.object({ type: z.literal("reject"), rejection }),
    z.object({ type: z.literal("rejectLines"), lineIds: z.array(id).min(1).max(60), rejection }),
    z.object({ type: z.literal("restoreLine"), lineId: id }),
  ]),
});

export const orderSearch = z.object({
  text: z.string().max(60).optional(), status: z.enum(ORDER_STATUSES).optional(), from: date.optional(), to: date.optional(), after: id.optional(),
});

export const newTables = z.object({ labels: z.array(z.string().trim().min(1).max(20)).min(1).max(100) });
export const tableChange = z.object({ label: z.string().trim().min(1).max(20), disabled: z.boolean() }).partial();

const spot = z.number().min(0).max(ROOM_LIMITS.most);
const side = z.number().int().min(ROOM_LIMITS.least).max(ROOM_LIMITS.most);
export const plan = z.object({
  room: z.object({
    width: side, height: side,
    things: z.array(z.object({ id, kind: z.enum(THING_KINDS), x: spot, y: spot, width: spot, height: spot, name: z.string().trim().max(24).optional() })).max(100),
  }),
  places: z.record(id, z.object({
    x: spot, y: spot, shape: z.enum(TABLE_SHAPES), seats: z.number().int().min(1).max(MOST_SEATS), turn: z.number().int().min(0).max(359),
  })),
});

export const optionGroup = z.object({
  name: text(80), hint: text(120).optional(), min: z.number().int().min(0).max(40), max: z.number().int().min(1).max(40),
  /** New options come without an id. `usual` is the one already chosen when the dish opens. */
  options: z.array(z.object({ id: id.optional(), name: text(80), price: money, soldOut: z.boolean().optional(), usual: z.boolean(), ...food })).min(1).max(40),
});

export const dish = z.object({
  category: id, name: text(80), description: text(300), price: money, image: z.union([path, z.literal("")]), photo: z.boolean().optional(),
  label: z.union([z.enum(DISH_LABELS), text(24)]).optional(),
  /** Options that are there already go by their id. Others are written here, and saved together with the dish. */
  groups: z.array(z.union([id, optionGroup.extend({ id: id.optional() })])).max(20), soldOut: z.boolean().optional(), ...food,
});
export const move = z.object({ before: id.nullable() });

export const availability = z.object({ soldOut: z.boolean() });
export const categories = z.object({ categories: z.array(z.object({ id: id.optional(), name: text(40), items: z.array(id).max(500) })).max(40) });

const day = z.object({ from: time, to: time }).nullable();
export const settings = z.object({
  name: named,
  logo: path,
  contact: z.object({ address: z.string().trim().max(200), phone: z.string().trim().max(40), email: z.union([z.literal(""), z.email().max(120)]) }),
  hours: z.array(day).length(7).nullable(),
  closure: z.object({ message: z.string().trim().max(200), until: date.nullable() }).nullable(),
  languages: z.array(z.enum(LANGUAGES)).min(1),
  defaultLanguage: z.enum(LANGUAGES),
  currency: z.string().regex(/^[A-Z]{3}$/),
  timeZone: z.string().max(60).refine((zone) => {
    try {
      return Boolean(new Intl.DateTimeFormat("en", { timeZone: zone }));
    } catch {
      return false;
    }
  }),
  charges: z.object({ service: z.number().min(0).max(100), tax: z.number().min(0).max(100), taxIncluded: z.boolean() }),
  tableIdleMinutes: z.number().int().min(30).max(24 * 60),
  notifications: z.object({ sound: z.boolean(), repeat: z.boolean(), popup: z.boolean(), lateMinutes: z.number().int().min(1).max(120) }),
  ticket: z.object({ width: z.union([z.literal(58), z.literal(80)]), language: z.enum(LANGUAGES), auto: z.boolean() }),
}).partial();

const login = z.string().trim().toLowerCase().min(3).max(120).regex(/^\S+$/);
const password = z.string().min(MIN_PASSWORD).max(200);
const person = z.object({ name: named, login, role: z.enum(ROLES), permissions: z.array(z.enum(PERMISSIONS)) });

export const signIn = z.object({ login: z.string().max(200), password: z.string().max(200) });
export const welcome = z.object({ name: named, login, password });
export const passwordChange = z.object({ current: z.string().max(200), next: password });
export const newPerson = person.extend({ password: password.optional() });
export const personChange = person.extend({ active: z.boolean() }).partial();

export const salesQuery = z.object({ period: z.enum(PERIODS), date: date.optional() });
export const activityQuery = z.object({ before: z.coerce.number().int().optional(), who: z.string().max(80).optional() });
