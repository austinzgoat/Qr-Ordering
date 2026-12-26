import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { OPEN } from "../../shared/orders.ts";
import { type Me, type Permission, StaffError, type StaffErrorCode, type StaffOrder } from "../../shared/staff.ts";
import { listen } from "../api/live.ts";
import { ask } from "./api.ts";
import { type Translate, useT } from "./text.ts";

/** What a page can be told about, so that it shows the change without anyone reloading it. */
export type Topic = "orders" | "restaurant" | "tables" | "team" | "reviews" | "records";

interface Staff {
  me: Me;
  can: (...any: Permission[]) => boolean;
  /** Everything that is not finished yet, oldest first. Undefined until it has loaded. */
  orders: StaffOrder[] | undefined;
  keep: (order: StaffOrder) => void;
  live: boolean;
  /** Does something on the server. Says so when it worked, or why it did not. */
  run: <T>(work: () => Promise<T>, done?: string) => Promise<T | undefined>;
  message: { id: number; text: string; failed: boolean } | undefined;
  on: (listener: (topic: Topic | "all", newOrder?: StaffOrder) => void) => () => void;
  signOut: () => void;
}

const Context = createContext<Staff | null>(null);

export const problems = (t: Translate): Record<StaffErrorCode, string> => ({
  signedOut: t("You are signed out. Please sign in again."),
  notAllowed: t("Your account doesn't allow this. Ask the owner."),
  notFound: t("That no longer exists. Someone may have removed it."),
  changed: t("Someone else has just changed this order. This is how it is now."),
  invalid: t("Something here isn't right. Please check it and try again."),
  taken: t("That name is already used. Choose another."),
  inUse: t("There are still orders to deal with here."),
  wrongPassword: t("That name or password isn't right."),
  tooManyTries: t("Too many tries. Wait 15 minutes, then try again."),
  linkUsed: t("This link has been used or has run out. Ask for a new one."),
  tooLarge: t("That picture is too large."),
  offline: t("That didn't go through. Check the connection and try again."),
});

export function StaffProvider({ me: first, onSignedOut, children }: { me: Me; onSignedOut: () => void; children: ReactNode }) {
  const t = useT();
  const [me, setMe] = useState(first);
  const [orders, setOrders] = useState<Map<string, StaffOrder>>();
  const [live, setLive] = useState(true);
  const [message, setMessage] = useState<Staff["message"]>();
  const listeners = useRef(new Set<(topic: Topic | "all", newOrder?: StaffOrder) => void>());

  const tell = useCallback((topic: Topic | "all", newOrder?: StaffOrder) => {
    for (const listener of [...listeners.current]) listener(topic, newOrder);
  }, []);
  // Always the same function: a new one would make every page subscribe again and drop the refresh it was waiting for.
  const on = useCallback<Staff["on"]>((listener) => {
    listeners.current.add(listener);
    return () => void listeners.current.delete(listener);
  }, []);
  const can = useCallback((...any: Permission[]) => any.some((permission) => me.account.permissions.includes(permission)), [me]);

  const keep = useCallback((order: StaffOrder) => setOrders((now) => {
    if (!now) return now;
    const next = new Map(now);
    if (OPEN.includes(order.status)) next.set(order.id, order);
    else next.delete(order.id);
    return next;
  }), []);

  const seesOrders = can("orders");
  useEffect(() => {
    const failed = (error: unknown) => {
      if (error instanceof StaffError && error.code === "signedOut") onSignedOut();
    };
    const loadOrders = () => {
      if (!seesOrders) return;
      void ask<{ orders: StaffOrder[] }>("GET", "/orders/open").then((open) => setOrders(new Map(open.orders.map((order) => [order.id, order])))).catch(failed);
    };
    const loadMe = () => void ask<Me>("GET", "/me").then(setMe).catch(failed);
    loadOrders();
    let first = true;
    return listen("/api/staff/events", {
      order: (data) => {
        const { order, isNew } = JSON.parse(data) as { order: StaffOrder; isNew: boolean };
        keep(order);
        tell("orders", isNew ? order : undefined);
      },
      changed: (data) => {
        const { what } = JSON.parse(data) as { what: Topic };
        if (what === "restaurant" || what === "team") loadMe();
        if (what === "records") loadOrders();
        tell(what);
      },
      signedOut: onSignedOut,
    }, (isLive) => {
      setLive(isLive);
      // A connection also breaks because the account was switched off. Then this leads to the sign-in form.
      if (!isLive) loadMe();
      // Whatever happened while the connection was down is fetched again.
      if (isLive && !first) {
        loadOrders();
        loadMe();
        tell("all");
      }
      if (isLive) first = false;
    });
  }, [seesOrders, keep, tell, onSignedOut]);

  const run = useCallback(async <T,>(work: () => Promise<T>, done?: string) => {
    try {
      const result = await work();
      if (done) setMessage({ id: Date.now(), text: done, failed: false });
      return result;
    } catch (error) {
      const known = error instanceof StaffError ? error : new StaffError("offline");
      if (known.code === "signedOut") onSignedOut();
      if (known.order) keep(known.order);
      setMessage({ id: Date.now(), text: problems(t)[known.code], failed: true });
      return undefined;
    }
  }, [t, keep, onSignedOut]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(undefined), message.failed ? 7_000 : 3_000);
    return () => clearTimeout(timer);
  }, [message]);

  const value = useMemo<Staff>(() => ({
    me, can, keep, live, run, message,
    orders: orders && [...orders.values()].sort((a, b) => a.placedAt.localeCompare(b.placedAt) || a.number - b.number),
    on, signOut: () => void ask("POST", "/sign-out").catch(() => undefined).then(onSignedOut),
  }), [me, can, keep, live, run, message, orders, on, onSignedOut]);

  return <Context value={value}>{children}</Context>;
}

export function useStaff(): Staff {
  const value = useContext(Context);
  if (!value) throw new Error("useStaff needs someone who is signed in");
  return value;
}

/** Something from the server that stays up to date. While it is fetched again, the old version stays on the screen. */
export function useData<T>(path: string, topics: Topic[] = []) {
  const { on, run } = useStaff();
  const [state, setState] = useState<{ path: string; data: T }>();
  const [failed, setFailed] = useState(false);
  const turns = useRef({ asked: 0, shown: 0 });
  const wanted = topics.join();

  const load = useCallback(async (quiet = false) => {
    const turn = ++turns.current.asked;
    const get = () => ask<T>("GET", path);
    const data = quiet ? await get().catch(() => undefined) : await run(get);
    // Only an answer that comes in after a newer one is of no use.
    if (turn < turns.current.shown) return;
    turns.current.shown = turn;
    if (data !== undefined) setState({ path, data });
    setFailed(data === undefined);
  }, [path, run]);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = on((topic) => {
      if (topic !== "all" && !wanted.split(",").includes(topic)) return;
      // Several changes in a row are fetched once. The first one sets the time: on a busy evening they never stop coming.
      timer ??= setTimeout(() => {
        timer = undefined;
        void load(true);
      }, 250);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [on, load, wanted]);

  return { data: state?.data, old: state !== undefined && state.path !== path, failed: failed && !state, load };
}
