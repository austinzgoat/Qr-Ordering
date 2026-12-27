export const LANGUAGES = ["en", "vi", "ko"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Text a customer reads, in every language the platform offers. An empty one falls back to the restaurant's own language. */
export type Text = Record<Language, string>;

/** Money is always a whole number of the currency's smallest unit (pence, dong, won). */
export type Money = number;

export type ServiceMode = "dineIn" | "takeAway";

export type Allergen =
  | "gluten" | "milk" | "egg" | "soy" | "nuts" | "sesame" | "fish" | "crustaceans" | "mustard" | "sulphites" | "celery";

/** Food without meat or fish is "vegetarian"; "vegan" also has no animal products. */
export type Diet = "vegan" | "vegetarian";

/** The small signs shown under a dish. They are worked out from diet, allergens and spice. */
export type Sign = "vegan" | "vegetarian" | "glutenFree" | "spicy";

interface Food {
  diet?: Diet;
  spicy?: boolean;
  /** An empty list means "none of them". Left out means nobody has said yet, so no promise may be made about it. */
  allergens?: Allergen[];
}

export interface Option extends Food {
  id: string;
  name: Text;
  /** Added to the dish price. */
  price: Money;
  /** Small picture in the option list. */
  image?: string;
  /** Transparent picture laid over the dish while this option is chosen. */
  layer?: string;
  soldOut?: boolean;
}

export interface OptionGroup {
  id: string;
  name: Text;
  hint?: Text;
  /** Fewest and most options that may be chosen. 1 and 1 means "pick one". */
  min: number;
  max: number;
  options: Option[];
  /** Chosen when the page opens. */
  defaults: string[];
  /** How the choices are drawn. */
  display: "segments" | "list" | "tiles";
}

/** Words over a dish on the menu that draw the eye. The first three are known in every language; anything else is the restaurant's own. */
export const DISH_LABELS = ["bestseller", "signature", "new"] as const;
export type DishLabel = (typeof DISH_LABELS)[number] | Text;

export interface MenuItem extends Food {
  id: string;
  name: Text;
  description: Text;
  price: Money;
  label?: DishLabel;
  /** Base name: `${image}-360.webp`, `-600.webp` and `-880.webp` exist. Empty while there is no picture. */
  image: string;
  /** The picture is an ordinary photo that fills its square, not a dish cut out of its background. */
  photo?: boolean;
  /** Ids of option groups, in the order they are shown. */
  groups: string[];
  /** Extra words that find this in the search, for what its name and description leave out. */
  keywords?: Text;
  soldOut?: boolean;
}

export interface Category {
  id: string;
  name: Text;
  items: string[];
}

export interface Menu {
  categories: Category[];
  items: Record<string, MenuItem>;
  groups: Record<string, OptionGroup>;
}

/** In percent of what the guests ordered. */
export interface Charges {
  service: number;
  tax: number;
  /** The menu prices already contain the tax, so it is shown but not added. */
  taxIncluded: boolean;
}

/** Times like "09:30". Closing at or before the opening time means after midnight. */
export interface Day {
  from: string;
  to: string;
}

/** Monday first. A day without times is a day off. */
export type Week = (Day | null)[];

/** Closed for now, whatever the opening hours say. */
export interface Closure {
  /** Shown to the guests as typed. May be empty. */
  message: string;
  /** The first day it is open again, like "2027-01-31". Null means until someone opens it. */
  until: string | null;
}

export interface Restaurant {
  slug: string;
  name: string;
  logo: string;
  currency: string;
  /** Order numbers start again at 1 at midnight here. */
  timeZone: string;
  languages: Language[];
  defaultLanguage: Language;
  /** Any CSS custom property from src/styles/tokens.css can be overridden here. */
  theme: Record<string, string>;
  /** A table with no activity for this long starts fresh for the next guests. */
  tableIdleMinutes: number;
  contact: { address: string; phone: string; email: string };
  charges: Charges;
  /** Null means guests can order at any time. */
  hours: Week | null;
  closure: Closure | null;
  menu: Menu;
}

export interface Table {
  id: string;
  label: string;
  /** Unguessable part of this table's QR link. */
  token: string;
  /** Its code opens a message to ask the staff, until it is switched on again. */
  disabled?: boolean;
}

/** What someone chose for one dish. */
export interface Selection {
  itemId: string;
  /** Option ids by group id. */
  choices: Record<string, string[]>;
  note: string;
}

export interface BasketLine extends Selection {
  id: string;
  quantity: number;
  guest: number;
}

/** One choice as it was when the dish was ordered, so an old order still reads right after the menu changes. */
export interface ChosenOption {
  group: Text;
  name: Text;
  price: Money;
  /** This is what the dish comes with unless the guest changes it. */
  usual: boolean;
}

export const REJECT_REASONS = ["soldOut", "cantChange", "tooBusy", "closing", "other"] as const;

/** Why the restaurant said no. The phone shows the reason in the guest's language and the text as typed. */
export interface Rejection {
  reason: (typeof REJECT_REASONS)[number];
  text: string;
}

export interface OrderLine extends BasketLine {
  mode: ServiceMode;
  name: Text;
  /** Id of the category it was in. */
  category: string;
  options: ChosenOption[];
  unitPrice: Money;
  total: Money;
  /** This dish is not coming, though the rest of the order may be. */
  rejected?: Rejection;
}

/**
 * pending: waiting for the staff. accepted: the kitchen has it. ready: can be served or picked up.
 * completed: done. rejected: none of it is coming.
 */
export const ORDER_STATUSES = ["pending", "accepted", "ready", "completed", "rejected"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface Order {
  id: string;
  /** Short number to call out, restarting every day. */
  number: number;
  placedAt: string;
  guest: number;
  status: OrderStatus;
  /** Set when the whole order was turned down. */
  rejected?: Rejection;
  lines: OrderLine[];
  /** The percentages on the day it was ordered. */
  charges: Charges;
  /** The dishes that are coming, then what is added, then what the guests pay. */
  subtotal: Money;
  service: Money;
  tax: Money;
  total: Money;
}

export interface Guest {
  number: number;
  mode: ServiceMode | null;
  /** Only that a review was sent. What it says is for the restaurant, not for the other phones at the table. */
  reviewed: boolean;
}

export interface Review {
  /** 1 to 5. */
  stars: number;
  /** Name and text may be left empty: stars alone are a review too. */
  name: string;
  text: string;
}

export const REVIEW_LIMITS = { stars: 5, name: 60, text: 1000 } as const;

/** Everything the phones at one table share. */
export interface TableView {
  sessionId: string;
  /** Goes up with every change, so phones can ignore anything older than what they show. */
  revision: number;
  /** The revision at which the basket itself last changed. */
  basketRevision: number;
  guests: Guest[];
  basket: BasketLine[];
  orders: Order[];
}

export type Command =
  | { type: "setMode"; mode: ServiceMode }
  | { type: "add"; selection: Selection; quantity: number }
  | { type: "edit"; lineId: string; selection: Selection; quantity: number }
  | { type: "changeQuantity"; lineId: string; by: number }
  | { type: "remove"; lineId: string }
  | { type: "placeOrder"; seenBasket: number }
  | { type: "review"; review: Review };

export type ErrorCode =
  | "unknownTable" | "tableOff" | "closed" | "sessionEnded" | "basketChanged" | "basketEmpty" | "lineGone" | "soldOut" | "invalid"
  | "tooMany" | "offline";

export class OrderingError extends Error {
  constructor(readonly code: ErrorCode, readonly view?: TableView) {
    super(code);
  }
}
