export const LANGUAGES = ["en", "vi", "ko"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Text a customer reads, in every language the platform offers. */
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

export interface MenuItem extends Food {
  id: string;
  name: Text;
  description: Text;
  price: Money;
  /** Base name: `${image}-360.webp`, `-600.webp` and `-880.webp` exist. */
  image: string;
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
  menu: Menu;
}

export interface Table {
  id: string;
  label: string;
  /** Unguessable part of this table's QR link. */
  token: string;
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

export interface OrderLine extends BasketLine {
  mode: ServiceMode;
  unitPrice: Money;
  total: Money;
}

export interface Order {
  id: string;
  /** Short number to call out, restarting every day. */
  number: number;
  placedAt: string;
  guest: number;
  lines: OrderLine[];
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
  | "unknownTable" | "sessionEnded" | "basketChanged" | "basketEmpty" | "lineGone" | "soldOut" | "invalid" | "tooMany"
  | "offline";

export class OrderingError extends Error {
  constructor(readonly code: ErrorCode, readonly view?: TableView) {
    super(code);
  }
}
