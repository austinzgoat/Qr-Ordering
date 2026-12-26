import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { plusDays } from "../../../shared/days.ts";
import { localTime } from "../../../shared/hours.ts";
import { coming } from "../../../shared/orders.ts";
import type { StaffOrder } from "../../../shared/staff.ts";
import { ORDER_STATUSES, type OrderLine, type OrderStatus } from "../../../shared/types.ts";
import { Icon } from "../../components/icons.tsx";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { Lines, OrderDialog, RejectDialog, RejectLine, Status, useNow, useOrderActions, useStatusNames, useTimes } from "../parts/order.tsx";
import { modeOf } from "../parts/Ticket.tsx";
import { Button, Empty, Failed, Page, Segments, Select } from "../parts/ui.tsx";
import { useData, useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./OrdersPage.module.css";

const COLUMNS = ["pending", "accepted", "ready"] as const;
type Column = (typeof COLUMNS)[number];

export function OrdersPage() {
  const t = useT();
  const [search, setSearch] = useSearchParams();
  const view = search.get("view") === "all" ? "all" : "open";
  return (
    <Page
      title={t("Orders")}
      actions={<Segments label={t("Which orders")} value={view} onValue={(next) => setSearch(next === "all" ? { view: "all" } : {})} options={[["open", t("Now")], ["all", t("All orders")]]} />}
    >
      {view === "open" ? <Board /> : <AllOrders />}
    </Page>
  );
}

/** The screen on the counter: what waits for an answer, what the kitchen is making, and what can go out. */
function Board() {
  const t = useT();
  const names = useStatusNames();
  const { orders } = useStaff();
  const now = useNow();
  const [column, setColumn] = useState<Column>("pending");
  const [opened, setOpened] = useState<string>();
  const [rejecting, setRejecting] = useState<{ id: string; line?: OrderLine }>();
  if (!orders) return null;
  const by = (status: Column) => orders.filter((order) => order.status === status);
  const find = (id?: string) => orders.find((order) => order.id === id);
  const [shown, refused] = [find(opened), find(rejecting?.id)];
  const nothing: Record<Column, string> = { pending: t("No new orders."), accepted: t("Nothing in the kitchen."), ready: t("Nothing to bring out.") };

  return (
    <>
      <div className={styles.tabs}>
        <Segments label={t("Status")} value={column} onValue={setColumn} options={COLUMNS.map((status) => [status, names[status], by(status).length, status === "pending" ? undefined : "calm"] as const)} />
      </div>
      <div className={styles.board} data-column={column}>
        {COLUMNS.map((status) => {
          const list = by(status);
          return (
            <section key={status} data-status={status} aria-labelledby={`column-${status}`}>
              <h2 id={`column-${status}`}>{names[status]}<span>{list.length}</span></h2>
              {list.length ? (
                <ul className={styles.cards}>
                  {list.map((order) => (
                    <li key={order.id}><Card order={order} now={now} onOpen={() => setOpened(order.id)} onReject={(line) => setRejecting({ id: order.id, line })} /></li>
                  ))}
                </ul>
              ) : <p className={styles.nothing}>{nothing[status]}</p>}
            </section>
          );
        })}
      </div>
      {shown && <OrderDialog order={shown} onClose={() => setOpened(undefined)} />}
      {refused && <RejectDialog order={refused} line={rejecting!.line} onClose={() => setRejecting(undefined)} />}
    </>
  );
}

/** Looks like the slip the kitchen gets. Black at the top means someone has to answer it. */
function Card({ order, now, onOpen, onReject }: { order: StaffOrder; now: number; onOpen: () => void; onReject: (line?: OrderLine) => void }) {
  const t = useT();
  const { me: { restaurant, settings } } = useStaff();
  const money = useMoney(restaurant.currency);
  const { waited, time } = useTimes();
  const { accept, move, print, busy } = useOrderActions();
  const { status } = order;
  const late = status === "pending" && now - Date.parse(order.placedAt) > settings.notifications.lateMinutes * 60_000;
  const mode = modeOf(order);
  const working = busy === order.id;
  const count = coming(order).reduce((sum, line) => sum + line.quantity, 0);

  return (
    <article className={styles.card} data-status={status} data-order={order.number}>
      <button type="button" className={styles.top} onClick={onOpen}>
        <strong>{/^\p{L}?\d+\p{L}?$/u.test(order.table.label) ? t("Table {table}", { table: order.table.label }) : order.table.label}</strong>
        <span className={styles.number}>{t("Order {n}", { n: order.number })}</span>
        <span>{mode ? (mode === "takeAway" ? <b>{t("Take away")}</b> : t("Dine in")) : <b>{t("Partly take away")}</b>}</span>
        <span className={styles.waited} data-late={late || undefined}>{waited(order.placedAt, now)}</span>
      </button>
      <div className={styles.body}>
        <Lines order={order} action={status === "ready" ? undefined : (line) => !line.rejected && <RejectLine line={line} onReject={() => onReject(line)} />} />
        <p className={styles.sum}><span>{count === 1 ? t("1 item") : t("{n} items", { n: count })}</span><span>{money(order.total)}</span></p>
        <div className={styles.buttons}>
          {status === "pending" && (
            <>
              <Button kind="danger" onClick={() => onReject()}>{t("Reject")}</Button>
              <Button kind="main" busy={working} onClick={() => void accept(order)}>{t("Accept")}</Button>
            </>
          )}
          {status === "accepted" && (
            <>
              <Button kind={order.prints ? "plain" : "main"} onClick={() => void print(order)}><Icon name="print" size={20} />{order.prints ? t("Print again") : t("Print")}</Button>
              <Button kind={order.prints ? "main" : "plain"} busy={working} onClick={() => void move(order, "ready")}>{t("Ready")}</Button>
            </>
          )}
          {status === "ready" && <Button kind="main" busy={working} onClick={() => void move(order, "completed")}>{t("Completed")}</Button>}
        </div>
        {status === "accepted" && order.printedAt && <p className={styles.printed}>{t("Printed at {time}", { time: time(order.printedAt) })}</p>}
      </div>
    </article>
  );
}

const RANGES = ["all", "today", "yesterday", "week", "month"] as const;

function AllOrders() {
  const t = useT();
  const names = useStatusNames();
  const { tr } = useI18n();
  const { me: { restaurant }, run } = useStaff();
  const money = useMoney(restaurant.currency);
  const { time, date } = useTimes();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const [status, setStatus] = useState("");
  const [range, setRange] = useState<(typeof RANGES)[number]>("all");
  const [opened, setOpened] = useState<StaffOrder>();
  const [more, setMore] = useState<{ query: string; orders: StaffOrder[]; more: boolean }>();

  useEffect(() => {
    const timer = setTimeout(() => setAsked(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const today = localTime(Date.now(), restaurant.timeZone).date;
  const from = { all: "", today, yesterday: plusDays(today, -1), week: plusDays(today, -6), month: plusDays(today, -29) }[range];
  const query = new URLSearchParams(Object.entries({ text: asked, status, from, to: range === "yesterday" ? from : "" }).filter(([, value]) => value)).toString();
  const { data, old, failed, load } = useData<{ orders: StaffOrder[]; more: boolean }>(`/orders?${query}`, ["orders", "records"]);
  const extra = more?.query === query ? more : undefined;
  // What was loaded further down can also be in the newest page again.
  const orders = data && [...data.orders, ...(extra?.orders ?? []).filter(({ id }) => !data.orders.some((order) => order.id === id))];
  const shown = opened && (orders?.find(({ id }) => id === opened.id) ?? opened);

  return (
    <>
      <div className={styles.filters}>
        <label className={styles.search}>
          <Icon name="search" size={20} />
          <span className="unseen">{t("Search orders")}</span>
          <input type="search" value={text} maxLength={60} placeholder={t("Order number or table")} onChange={(event) => setText(event.target.value)} />
        </label>
        <Select label={t("Status")} value={status} onValue={setStatus} options={[["", t("Any status")], ...ORDER_STATUSES.map((key): [OrderStatus, string] => [key, names[key]])]} />
        <Select
          label={t("When")} value={range} onValue={(next) => setRange(next as typeof range)}
          options={[["all", t("Any day")], ["today", t("Today")], ["yesterday", t("Yesterday")], ["week", t("Last 7 days")], ["month", t("Last 30 days")]]}
        />
      </div>
      {failed && <Failed onRetry={() => void load()} />}
      {orders && !orders.length && <Empty title={query ? t("No orders match this.") : t("No orders yet.")} />}
      {orders && orders.length > 0 && (
        <div className={styles.scroll} data-old={old || undefined}>
          <table className={styles.table}>
            <thead><tr><th>{t("Order")}</th><th>{t("Table")}</th><th>{t("Placed")}</th><th>{t("Dishes")}</th><th className={styles.right}>{t("Total")}</th><th>{t("Status")}</th></tr></thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} onClick={() => setOpened(order)}>
                  <td><button type="button" onClick={() => setOpened(order)} aria-label={t("Open order {n}", { n: order.number })}><span className={styles.word}>{t("Order")} </span>{order.number}</button></td>
                  <td><span className={styles.word}>{t("Table")} </span>{order.table.label}</td>
                  <td className={styles.when}>{order.day === today ? "" : `${date(order.placedAt)}, `}{time(order.placedAt)}</td>
                  <td className={styles.dishes}>{order.lines.map((line) => `${line.quantity}× ${tr(line.name)}`).join(", ")}</td>
                  <td className={styles.right}>{money(order.total)}</td>
                  <td><Status status={order.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {orders && (extra ? extra.more : data!.more) && (
        <div className={styles.moreOrders}>
          <Button onClick={async () => {
            const next = await run(() => ask<{ orders: StaffOrder[]; more: boolean }>("GET", `/orders?${query}&after=${orders.at(-1)!.id}`));
            if (next) setMore({ query, orders: [...(extra?.orders ?? []), ...next.orders], more: next.more });
          }}>{t("Show earlier orders")}</Button>
        </div>
      )}
      {shown && <OrderDialog order={shown} onClose={() => setOpened(undefined)} />}
    </>
  );
}
