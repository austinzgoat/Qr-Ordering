import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  type Command, type ErrorCode, type MenuItem, type Order, OrderingError, type Restaurant, type ServiceMode, type TableView,
} from "../../shared/types.ts";
import type { OpenedTable, TableApi } from "../api/types.ts";
import { guestId, newId } from "./device.ts";

/** Things that happen at the table which the screens may want to announce. */
export type Happening =
  | { type: "added"; guest: number; item: MenuItem }
  | { type: "ordered"; guest: number; order: Order }
  | { type: "failed"; code: ErrorCode };

interface TableState extends OpenedTable {
  restaurant: Restaurant;
  view: TableView;
  me: number;
  mode: ServiceMode | null;
  live: boolean;
  /** Resolves to the new state of the table, or undefined after announcing what went wrong. */
  send: (command: Command) => Promise<TableView | undefined>;
  onHappening: (listener: (happening: Happening) => void) => () => void;
}

export type Loading =
  | { status: "loading" }
  | { status: "failed"; code: ErrorCode; retry: () => void }
  | { status: "ready"; table: TableState };

const Context = createContext<TableState | null>(null);

function whatChanged(before: TableView, after: TableView, restaurant: Restaurant): Happening[] {
  const order = after.orders.at(-1);
  if (order && after.orders.length > before.orders.length) return [{ type: "ordered", guest: order.guest, order }];
  return after.basket.flatMap((line): Happening[] => {
    const known = before.basket.find((candidate) => candidate.id === line.id);
    const item = restaurant.menu.items[line.itemId];
    return item && (!known || line.quantity > known.quantity) ? [{ type: "added", guest: line.guest, item }] : [];
  });
}

export function useTableState(api: TableApi): Loading {
  const [opened, setOpened] = useState<OpenedTable>();
  const [joined, setJoined] = useState<{ me: number; view: TableView }>();
  const [failure, setFailure] = useState<ErrorCode>();
  const [live, setLive] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const listeners = useRef(new Set<(happening: Happening) => void>());
  const current = useRef<{ me: number; view: TableView; restaurant: Restaurant } | undefined>(undefined);

  const announce = useCallback((happening: Happening) => {
    for (const listener of listeners.current) listener(happening);
  }, []);

  /** Takes in a newer state of the same visit. A different visit means the table was cleared for new guests. */
  const receive = useCallback((view: TableView, quiet = false) => {
    const now = current.current;
    if (!now) return;
    if (view.sessionId !== now.view.sessionId) {
      current.current = undefined;
      setFailure("sessionEnded");
      return;
    }
    if (view.revision <= now.view.revision) return;
    const happenings = quiet ? [] : whatChanged(now.view, view, now.restaurant).filter((h) => h.type !== "failed" && h.guest !== now.me);
    current.current = { ...now, view };
    setJoined({ me: now.me, view });
    happenings.forEach(announce);
  }, [announce]);

  useEffect(() => {
    let stopped = false;
    let stopWatching: (() => void) | undefined;
    setFailure(undefined);
    setJoined(undefined);
    current.current = undefined;

    void (async () => {
      try {
        const table = await api.open();
        const { guest, view } = await api.join(guestId());
        if (stopped) return;
        current.current = { me: guest, view, restaurant: table.restaurant };
        setOpened(table);
        setJoined({ me: guest, view });
        const reopen = () => void api.open().then((again) => {
          if (stopped) return;
          if (current.current) current.current = { ...current.current, restaurant: again.restaurant };
          setOpened(again);
        }).catch((error: unknown) => {
          // The table was switched off, or its code replaced. A lost connection sorts itself out.
          if (!stopped && error instanceof OrderingError && error.code !== "offline") setFailure(error.code);
        });
        let first = true;
        stopWatching = api.watch(receive, (isLive) => {
          setLive(isLive);
          if (!isLive) return;
          // Catch up on anything missed while the connection was down.
          void api.join(guestId()).then((again) => !stopped && receive(again.view)).catch(() => undefined);
          if (!first) reopen();
          first = false;
        }, reopen);
      } catch (error) {
        if (!stopped) setFailure(error instanceof OrderingError ? error.code : "offline");
      }
    })();

    return () => {
      stopped = true;
      stopWatching?.();
    };
  }, [api, attempt, receive]);

  const send = useCallback(async (command: Command) => {
    const now = current.current;
    if (!now) return undefined;
    try {
      const view = await api.send({ guestId: guestId(), sessionId: now.view.sessionId, commandId: newId(), command });
      receive(view, true);
      return view;
    } catch (error) {
      const known = error instanceof OrderingError ? error : new OrderingError("offline");
      if (known.code === "sessionEnded" || known.code === "tableOff" || known.code === "unknownTable") {
        setFailure(known.code);
        return undefined;
      }
      if (known.view) receive(known.view);
      // Two people pressed "Place order" together: this phone shows the order that went through, not an error.
      const beaten = known.code === "basketEmpty" && (known.view?.orders.length ?? 0) > now.view.orders.length;
      if (!beaten) announce({ type: "failed", code: known.code });
      return undefined;
    }
  }, [api, announce, receive]);

  const onHappening = useCallback((listener: (happening: Happening) => void) => {
    listeners.current.add(listener);
    return () => void listeners.current.delete(listener);
  }, []);

  return useMemo<Loading>(() => {
    if (failure) return { status: "failed", code: failure, retry: () => setAttempt((n) => n + 1) };
    if (!opened || !joined) return { status: "loading" };
    const mode = joined.view.guests.find((guest) => guest.number === joined.me)?.mode ?? null;
    return { status: "ready", table: { ...opened, ...joined, mode, live, send, onHappening } };
  }, [failure, opened, joined, live, send, onHappening]);
}

export function useTable(): TableState {
  const value = useContext(Context);
  if (!value) throw new Error("useTable needs a table that has finished loading");
  return value;
}

export function TableProvider({ table, children }: { table: TableState; children: ReactNode }) {
  return <Context value={table}>{children}</Context>;
}
