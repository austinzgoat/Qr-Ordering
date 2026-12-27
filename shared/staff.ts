import type { Place } from "./floor.ts";
import type { Bill } from "./orders.ts";
import type { Language, Money, Order, OrderStatus, Restaurant, Review, Text } from "./types.ts";

/** What someone may do on the staff screens. Everyone who can sign in may look at the menu. */
export const PERMISSIONS = ["orders", "tables", "menu", "sales", "staff", "settings"] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLES = ["owner", "manager", "waiter", "kitchen"] as const;
export type Role = (typeof ROLES)[number];

/** What each role starts with. An owner always has everything; for the others it can be changed per person. */
export const USUAL_PERMISSIONS: Record<Role, Permission[]> = {
  owner: [...PERMISSIONS],
  manager: ["orders", "tables", "menu", "sales", "settings"],
  waiter: ["orders", "tables"],
  kitchen: ["orders"],
};

export interface Account {
  id: string;
  name: string;
  /** An email address or a made-up name, whatever the person signs in with. */
  login: string;
  role: Role;
  permissions: Permission[];
  active: boolean;
  /** Has not chosen a password yet. */
  invited: boolean;
  lastSeenAt: string | null;
}

export const MIN_PASSWORD = 8;

export interface StaffSettings {
  notifications: {
    sound: boolean;
    /** Again every half minute until someone answers the order. */
    repeat: boolean;
    /** A message from the browser while another page is open. */
    popup: boolean;
    /** An order waiting for longer than this stands out. */
    lateMinutes: number;
  };
  ticket: {
    /** Width of the paper in millimetres. */
    width: 58 | 80;
    language: Language;
    /** Print as soon as an order is accepted. */
    auto: boolean;
  };
}

export interface Me {
  account: Account;
  restaurant: Restaurant;
  settings: StaffSettings;
}

/** An order with what only the staff see. */
export interface StaffOrder extends Order {
  sessionId: string;
  table: { id: string; label: string };
  /** The date in the restaurant when it was placed. */
  day: string;
  prints: number;
  printedAt?: string;
  /** Who moved it to each state, and when. */
  handled: Partial<Record<OrderStatus, { at: string; by: string }>>;
}

export interface StaffTable {
  id: string;
  label: string;
  token: string;
  disabled: boolean;
  /** Phones at the table now. */
  guests: number;
  /** Dishes in the basket that have not been ordered yet. */
  choosing: number;
  /** Orders since the table was last cleared. */
  orders: StaffOrder[];
  bill: Bill;
  /** Where it stands in the room. */
  place: Place;
}

export interface Dish {
  id: string;
  name: Text;
  image: string;
  quantity: number;
  revenue: Money;
}

export interface Figures {
  revenue: Money;
  /** Accepted and later: what the revenue is made of. */
  orders: number;
  completed: number;
  average: Money;
}

export interface Overview {
  date: string;
  today: Figures & { placed: number; pending: number };
  /** Yesterday up to the same time of day, so the morning is not compared with a whole day. */
  yesterdaySoFar: Figures & { placed: number };
  /** Oldest first, today last. */
  days: { date: string; revenue: Money; orders: number }[];
  /** Over the last 30 days. */
  popular: Dish[];
  unpopular: Dish[];
  recent: StaffOrder[];
  rating: { average: number; count: number };
  reviews: StaffReview[];
}

export interface StaffReview extends Review {
  id: number;
  sentAt: string;
  table: string;
}

export const PERIODS = ["day", "week", "month"] as const;
export type Period = (typeof PERIODS)[number];

export interface Sales extends Figures {
  period: Period;
  from: string;
  to: string;
  before: Figures;
  /** The period is not over, so `before` stops at the same moment of the one before it. */
  running: boolean;
  /** By hour for a day ("13"), by date for a week or month ("2027-01-31"). */
  parts: { at: string; revenue: Money; orders: number }[];
  service: Money;
  tax: Money;
  /** Every dish on the menu and every dish sold, most sold first. */
  dishes: Dish[];
  categories: { id: string; name: Text; quantity: number; revenue: Money }[];
  rejected: { orders: number; dishes: number };
}

export interface Activity {
  id: number;
  at: string;
  who: string;
  what: ActivityType;
  /** The order, table, dish or person it was about, and what changed. */
  details: Record<string, string | number>;
}

export const ACTIVITY_TYPES = [
  "signedIn", "joined", "passwordChanged",
  "orderAccepted", "orderReady", "orderCompleted", "orderReopened", "orderRejected", "dishRejected", "dishRestored", "orderPrinted",
  "tableAdded", "tableRenamed", "tableRemoved", "tableOff", "tableOn", "tableNewCode", "tableCleared", "roomChanged",
  "dishAdded", "dishChanged", "priceChanged", "dishRemoved", "soldOut", "backOnMenu", "optionsChanged", "optionsRemoved", "categoriesChanged",
  "settingsChanged", "closed", "reopened", "recordsCleared",
  "staffInvited", "staffChanged", "staffOff", "staffOn", "staffRemoved", "staffLink",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export type StaffErrorCode =
  | "signedOut" | "notAllowed" | "notFound" | "changed" | "invalid" | "taken" | "inUse" | "wrongPassword" | "tooManyTries" | "linkUsed"
  | "tooLarge" | "offline";

export class StaffError extends Error {
  constructor(readonly code: StaffErrorCode, readonly order?: StaffOrder) {
    super(code);
  }
}
