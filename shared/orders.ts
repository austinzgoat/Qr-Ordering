import { categoryOf, chosenOptions, defaultSelection, groupsOf, unitPrice } from "./menu.ts";
import type {
  BasketLine, Charges, ChosenOption, Menu, Money, Order, OrderLine, OrderStatus, Rejection, Selection, ServiceMode,
} from "./types.ts";

export interface Bill {
  subtotal: Money;
  service: Money;
  tax: Money;
  total: Money;
}

export function bill(subtotal: Money, { service, tax, taxIncluded }: Charges): Bill {
  const serviceCharge = Math.round((subtotal * service) / 100);
  const taxed = subtotal + serviceCharge;
  if (taxIncluded) return { subtotal, service: serviceCharge, tax: taxed - Math.round(taxed / (1 + tax / 100)), total: taxed };
  const added = Math.round((taxed * tax) / 100);
  return { subtotal, service: serviceCharge, tax: added, total: taxed + added };
}

/** Several orders of one table together, as the guests pay them. Orders turned down cost nothing. */
export function billFor(orders: Order[]): Bill {
  const sum: Bill = { subtotal: 0, service: 0, tax: 0, total: 0 };
  for (const order of orders) {
    if (order.status === "rejected") continue;
    for (const part of Object.keys(sum) as (keyof Bill)[]) sum[part] += order[part];
  }
  return sum;
}

function optionsAsOrdered(menu: Menu, selection: Selection): ChosenOption[] {
  const item = menu.items[selection.itemId];
  if (!item) return [];
  const chosen = chosenOptions(menu, selection);
  const usual = chosenOptions(menu, defaultSelection(menu, item));
  return groupsOf(menu, item).flatMap((group) =>
    group.options.filter((option) => chosen.includes(option)).map((option) => ({
      group: group.name, name: option.name, price: option.price, usual: usual.includes(option),
    })),
  );
}

/** A basket line as it is written into an order, with everything needed to read it later. */
export function orderLine(menu: Menu, line: BasketLine, mode: ServiceMode): OrderLine {
  const price = unitPrice(menu, line);
  return {
    ...line, mode, unitPrice: price, total: price * line.quantity,
    name: menu.items[line.itemId]?.name ?? { en: line.itemId, vi: line.itemId, ko: line.itemId },
    category: categoryOf(menu, line.itemId)?.id ?? "",
    options: optionsAsOrdered(menu, line),
  };
}

export const coming = (order: Order) => (order.status === "rejected" ? [] : order.lines.filter((line) => !line.rejected));

/** Orders that count as sales. */
export const COUNTED: OrderStatus[] = ["accepted", "ready", "completed"];
/** Orders someone still has to do something about. */
export const OPEN: OrderStatus[] = ["pending", "accepted", "ready"];

export function settle(order: Omit<Order, keyof Bill>): Order {
  const subtotal = order.lines.reduce((sum, line) => sum + (line.rejected ? 0 : line.total), 0);
  return { ...order, ...bill(subtotal, order.charges) };
}

export type OrderChange =
  | { type: "status"; status: Exclude<OrderStatus, "rejected"> }
  | { type: "reject"; rejection: Rejection }
  | { type: "rejectLines"; lineIds: string[]; rejection: Rejection }
  | { type: "restoreLine"; lineId: string };

/** The usual way forward, and one step back for a wrong tap. */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ["accepted"],
  accepted: ["ready", "completed", "pending"],
  ready: ["completed", "accepted"],
  completed: ["ready"],
  rejected: ["pending"],
};

/** What the staff do with an order. Undefined when it makes no sense for the state the order is in. */
export function changeOrder(order: Order, change: OrderChange): Order | undefined {
  const { rejected: _, ...rest } = order;
  const unreject = (lines: OrderLine[]) => lines.map(({ rejected: _gone, ...line }) => line);
  const all = (lines: OrderLine[]) => lines.every((line) => line.rejected);
  switch (change.type) {
    case "status":
      if (!NEXT[order.status].includes(change.status)) return undefined;
      return settle({ ...rest, status: change.status, lines: all(order.lines) ? unreject(order.lines) : order.lines });

    case "reject":
      if (!OPEN.includes(order.status)) return undefined;
      return { ...order, status: "rejected", rejected: change.rejection };

    case "rejectLines": {
      const known = change.lineIds.every((id) => order.lines.some((line) => line.id === id && !line.rejected));
      if (!OPEN.includes(order.status) || !change.lineIds.length || !known) return undefined;
      const lines = order.lines.map((line) => (change.lineIds.includes(line.id) ? { ...line, rejected: change.rejection } : line));
      // Nothing left to make: the whole order is off. Each dish keeps its own reason.
      return settle({ ...rest, lines, status: all(lines) ? "rejected" : order.status });
    }

    case "restoreLine": {
      const line = order.lines.find((candidate) => candidate.id === change.lineId);
      const possible = OPEN.includes(order.status) || (order.status === "rejected" && !order.rejected);
      if (!line?.rejected || !possible) return undefined;
      const lines = order.lines.map((candidate) => (candidate === line ? unreject([line])[0]! : candidate));
      return settle({ ...rest, lines, status: order.status === "rejected" ? "pending" : order.status });
    }
  }
}
