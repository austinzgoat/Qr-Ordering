import { checkSelection, MAX_LINES, MAX_QUANTITY } from "./menu.ts";
import { orderLine, settle } from "./orders.ts";
import {
  type BasketLine, type Charges, type Command, type Menu, type Order, type Review, type Selection, type ServiceMode, type TableView, OrderingError,
  REVIEW_LIMITS,
} from "./types.ts";

/** A table from the first scan until it is cleared. Guest ids are private to each phone; others see only numbers. */
export interface TableSession {
  id: string;
  revision: number;
  basketRevision: number;
  lastActivityAt: number;
  guests: { id: string; number: number; mode: ServiceMode | null; review?: Review & { sentAt: string } }[];
  basket: BasketLine[];
  orders: Order[];
  /** Commands already carried out, so a retry on bad wifi never adds a dish twice. */
  done: string[];
}

export interface Context {
  menu: Menu;
  charges: Charges;
  /** Whether the restaurant takes orders at this moment. */
  open: boolean;
  now: number;
  newId: () => string;
  /** Next number to call out for this restaurant today. */
  nextOrderNumber: () => number;
}

const REMEMBERED_COMMANDS = 300;
/** Far more phones than any table seats, so a leaked code cannot be used to fill the server. */
export const MAX_GUESTS = 100;

export function openSession(ctx: Pick<Context, "now" | "newId">): TableSession {
  return { id: ctx.newId(), revision: 1, basketRevision: 1, lastActivityAt: ctx.now, guests: [], basket: [], orders: [], done: [] };
}

export function toView(session: TableSession): TableView {
  return {
    sessionId: session.id,
    revision: session.revision,
    basketRevision: session.basketRevision,
    guests: session.guests.map(({ number, mode, review }) => ({ number, mode, reviewed: Boolean(review) })),
    basket: session.basket,
    orders: session.orders,
  };
}

/** Adds a phone to the table, or finds it again after a refresh. */
export function join(session: TableSession, guestId: string, now: number): { session: TableSession; number: number } {
  const known = session.guests.find((guest) => guest.id === guestId);
  if (known) return { session, number: known.number };
  if (session.guests.length >= MAX_GUESTS) throw new OrderingError("tooMany");
  const number = session.guests.length + 1;
  return {
    number,
    session: {
      ...session,
      revision: session.revision + 1,
      lastActivityAt: now,
      guests: [...session.guests, { id: guestId, number, mode: null }],
    },
  };
}

/** An order the staff changed, put back where the phones see it. */
export function withOrder(session: TableSession, order: Order, now: number): TableSession {
  return {
    ...session,
    revision: session.revision + 1,
    lastActivityAt: now,
    orders: session.orders.map((candidate) => (candidate.id === order.id ? order : candidate)),
  };
}

const sameSelection = (a: Selection, b: Selection) =>
  a.itemId === b.itemId &&
  a.note === b.note &&
  Object.keys(a.choices).length === Object.keys(b.choices).length &&
  Object.keys(a.choices).every((group) => a.choices[group]?.join() === b.choices[group]?.join());

const wholeQuantity = (quantity: number) => {
  if (!Number.isInteger(quantity) || quantity < 1) throw new OrderingError("invalid");
  if (quantity > MAX_QUANTITY) throw new OrderingError("tooMany");
  return quantity;
};

export function applyCommand(
  session: TableSession, guestId: string, commandId: string, command: Command, ctx: Context,
): TableSession {
  if (session.done.includes(commandId)) return session;
  const guest = session.guests.find((candidate) => candidate.id === guestId);
  if (!guest) throw new OrderingError("sessionEnded");

  const next = (change: Partial<TableSession>): TableSession => ({
    ...session,
    ...change,
    revision: session.revision + 1,
    basketRevision: change.basket ? session.revision + 1 : session.basketRevision,
    lastActivityAt: ctx.now,
    done: [...session.done, commandId].slice(-REMEMBERED_COMMANDS),
  });
  const lineOf = (id: string) => {
    const line = session.basket.find((candidate) => candidate.id === id);
    if (!line) throw new OrderingError("lineGone", toView(session));
    return line;
  };
  const replace = (line: BasketLine) => session.basket.map((candidate) => (candidate.id === line.id ? line : candidate));

  switch (command.type) {
    case "setMode":
      return next({
        guests: session.guests.map((candidate) => (candidate === guest ? { ...guest, mode: command.mode } : candidate)),
      });

    case "add": {
      const selection = checkSelection(ctx.menu, command.selection);
      const quantity = wholeQuantity(command.quantity);
      const same = session.basket.find((line) => line.guest === guest.number && sameSelection(line, selection));
      if (same) return next({ basket: replace({ ...same, quantity: wholeQuantity(same.quantity + quantity) }) });
      if (session.basket.length >= MAX_LINES) throw new OrderingError("tooMany");
      return next({ basket: [...session.basket, { ...selection, id: ctx.newId(), quantity, guest: guest.number }] });
    }

    case "edit": {
      const line = lineOf(command.lineId);
      const selection = checkSelection(ctx.menu, command.selection);
      return next({ basket: replace({ ...line, ...selection, quantity: wholeQuantity(command.quantity) }) });
    }

    case "changeQuantity": {
      const line = lineOf(command.lineId);
      if (!Number.isInteger(command.by)) throw new OrderingError("invalid");
      const quantity = line.quantity + command.by;
      if (quantity < 1) return next({ basket: session.basket.filter((candidate) => candidate !== line) });
      return next({ basket: replace({ ...line, quantity: wholeQuantity(quantity) }) });
    }

    case "remove":
      lineOf(command.lineId);
      return next({ basket: session.basket.filter((line) => line.id !== command.lineId) });

    case "placeOrder": {
      if (!session.basket.length) throw new OrderingError("basketEmpty", toView(session));
      if (!ctx.open) throw new OrderingError("closed");
      // Someone else changed the basket while this phone was looking at it: show the change before sending.
      if (command.seenBasket !== session.basketRevision) throw new OrderingError("basketChanged", toView(session));
      const modes = new Map(session.guests.map((candidate) => [candidate.number, candidate.mode]));
      const lines = session.basket.map((line) => {
        const mode = modes.get(line.guest) ?? guest.mode ?? "dineIn";
        return orderLine(ctx.menu, { ...line, ...checkSelection(ctx.menu, line) }, mode);
      });
      const order: Order = settle({
        id: ctx.newId(),
        number: ctx.nextOrderNumber(),
        placedAt: new Date(ctx.now).toISOString(),
        guest: guest.number,
        status: "pending",
        lines,
        charges: ctx.charges,
      });
      return next({ basket: [], orders: [...session.orders, order] });
    }

    case "review": {
      const { stars } = command.review;
      const [name, text] = [command.review.name.trim(), command.review.text.trim()];
      const fits = Number.isInteger(stars) && stars >= 1 && stars <= REVIEW_LIMITS.stars
        && name.length <= REVIEW_LIMITS.name && text.length <= REVIEW_LIMITS.text;
      // One per phone and visit, and only from a table that has ordered, so a photo of the code is not enough to post one.
      if (!fits || guest.review || !session.orders.length) throw new OrderingError("invalid");
      const review = { stars, name, text, sentAt: new Date(ctx.now).toISOString() };
      return {
        ...next({ guests: session.guests.map((candidate) => (candidate === guest ? { ...guest, review } : candidate)) }),
        // Often the last thing before leaving: it must not keep the table open for longer.
        lastActivityAt: session.lastActivityAt,
      };
    }
  }
}
