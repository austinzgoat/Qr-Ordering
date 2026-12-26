import { type ReactNode, useEffect, useState } from "react";
import { coming, type OrderChange } from "../../../shared/orders.ts";
import type { StaffOrder } from "../../../shared/staff.ts";
import { type OrderLine, type OrderStatus, REJECT_REASONS, type Rejection } from "../../../shared/types.ts";
import { Dialog } from "../../components/Dialog.tsx";
import { Icon } from "../../components/icons.tsx";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./order.module.css";
import { byGroup, modeOf, usePrint } from "./Ticket.tsx";
import { Button, Field, Switch } from "./ui.tsx";

export function useStatusNames(): Record<OrderStatus, string> {
  const t = useT();
  return { pending: t("Pending"), accepted: t("Accepted"), ready: t("Ready"), completed: t("Completed"), rejected: t("Rejected") };
}

export function Status({ status }: { status: OrderStatus }) {
  return <span className={styles.status} data-status={status}>{useStatusNames()[status]}</span>;
}

/** The time, again every so often, so "3 min" does not stand still. */
export function useNow(everyMs = 15_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

export function useTimes() {
  const { language } = useI18n();
  const { me: { restaurant: { timeZone } } } = useStaff();
  const t = useT();
  return {
    time: (at: string) => new Date(at).toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }),
    date: (at: string) => new Date(at).toLocaleDateString(language === "en" ? "en-GB" : language, { timeZone, weekday: "short", day: "numeric", month: "short" }),
    waited: (at: string, now: number) => {
      const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
      if (minutes < 1) return t("just now");
      return minutes < 90 ? t("{n} min", { n: minutes }) : t("{n} h", { n: Math.round(minutes / 60) });
    },
  };
}

export function useReasonNames(): Record<Rejection["reason"], string> {
  const t = useT();
  return {
    soldOut: t("Sold out"), cantChange: t("We can't make it that way"), tooBusy: t("Too busy right now"), closing: t("The kitchen is closing"), other: t("Another reason"),
  };
}

function useReason() {
  const names = useReasonNames();
  return ({ reason, text }: Rejection) => (reason === "other" ? text : [names[reason], text].filter(Boolean).join(". "));
}

/** Everything the staff can do with an order, from any page. */
export function useOrderActions() {
  const t = useT();
  const { run, keep, me: { settings: { ticket } } } = useStaff();
  const print = usePrint();
  const [busy, setBusy] = useState<string>();

  const change = async (order: StaffOrder, what: OrderChange, done?: string) => {
    setBusy(order.id);
    const changed = await run(() => ask<StaffOrder>("POST", `/orders/${order.id}`, { seen: order.status, change: what }), done);
    setBusy(undefined);
    if (changed) keep(changed);
    return changed;
  };
  return {
    busy, change, print: print.ticket,
    accept: async (order: StaffOrder) => {
      const accepted = await change(order, { type: "status", status: "accepted" }, ticket.auto ? undefined : t("Order {n} accepted", { n: order.number }));
      if (accepted && ticket.auto) await print.ticket(accepted);
      return accepted;
    },
    move: (order: StaffOrder, status: Exclude<OrderStatus, "rejected">) => change(order, { type: "status", status }),
  };
}

/** Quantity, dish, what the guest changed, and the note. The dishes that are not coming stay, crossed out. */
export function Lines({ order, full, action }: { order: StaffOrder; full?: boolean; action?: (line: OrderLine) => ReactNode }) {
  const { tr } = useI18n();
  const t = useT();
  const money = useMoney(useStaff().me.restaurant.currency);
  const reasonOf = useReason();
  const mode = modeOf(order);
  return (
    <ul className={styles.lines}>
      {order.lines.map((line) => (
        <li key={line.id} data-rejected={Boolean(line.rejected) || undefined}>
          <span className={styles.quantity}>{line.quantity}</span>
          <div>
            <p className={styles.dish}>{tr(line.name)}</p>
            {line.rejected && <p className={styles.reason}>{t("Rejected")}: {reasonOf(line.rejected)}</p>}
            {!mode && <p className={styles.changed}>{line.mode === "takeAway" ? t("Take away") : t("Dine in")}</p>}
            {byGroup(full ? line.options : line.options.filter(({ usual }) => !usual)).map(({ group, options }) => (
              <p key={group.en} className={styles.changed}><span>{tr(group)}</span> {options.map((option) => tr(option.name)).join(", ")}</p>
            ))}
            {line.note && <p className={styles.kitchen}>{line.note}</p>}
          </div>
          {full && <span className={styles.amount}>{money(line.total)}</span>}
          {action?.(line)}
        </li>
      ))}
    </ul>
  );
}

/** Asks why, because the guest wants to know. What is typed here is what they read. */
export function RejectDialog({ order, line, onClose }: { order: StaffOrder; line?: OrderLine; onClose: () => void }) {
  const t = useT();
  const { tr } = useI18n();
  const names = useReasonNames();
  const { run, can } = useStaff();
  const { change, busy } = useOrderActions();
  const [reason, setReason] = useState<Rejection["reason"]>();
  const [text, setText] = useState("");
  const [takeOff, setTakeOff] = useState(true);
  const dish = line && tr(line.name);
  const incomplete = !reason || (reason === "other" && !text.trim());

  const send = async () => {
    if (!reason) return;
    const rejection = { reason, text: text.trim() };
    const changed = await change(order, line ? { type: "rejectLines", lineIds: [line.id], rejection } : { type: "reject", rejection },
      line ? t("{dish} rejected. The guest can see why.", { dish: dish! }) : t("Order {n} rejected. The guest can see why.", { n: order.number }));
    if (changed && line && reason === "soldOut" && takeOff) await run(() => ask("POST", `/menu/items/${line.itemId}/availability`, { soldOut: true }));
    onClose();
  };

  return (
    <Dialog title={line ? t("Reject {dish}?", { dish: dish! }) : t("Reject order {n}?", { n: order.number })} onClose={onClose} shape="side">
      <p className={styles.explain}>
        {t("Table {table}", { table: order.table.label })}. {line ? t("The rest of the order stays. The guest sees the reason on their phone.") : t("The guest sees the reason on their phone.")}
      </p>
      <div role="radiogroup" aria-label={t("Reason")} className={styles.reasons}>
        {REJECT_REASONS.map((key) => (
          <label key={key}><input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key)} />{names[key]}</label>
        ))}
      </div>
      <Field label={reason === "other" ? t("What should the guest know?") : t("Add something (optional)")}>
        {(id) => <textarea id={id} rows={2} maxLength={200} value={text} onChange={(event) => setText(event.target.value)} className={styles.words} />}
      </Field>
      {line && reason === "soldOut" && can("menu", "orders") && (
        <Switch label={t("Mark {dish} as sold out on the menu", { dish: dish! })} on={takeOff} onChange={setTakeOff} />
      )}
      <div className={styles.buttons}>
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <Button kind="danger" disabled={incomplete} busy={busy === order.id} onClick={() => void send()}>{line ? t("Reject dish") : t("Reject order")}</Button>
      </div>
    </Dialog>
  );
}

/** One order in full, from the board, the list of all orders or a table. */
export function OrderDialog({ order, onClose }: { order: StaffOrder; onClose: () => void }) {
  const t = useT();
  const names = useStatusNames();
  const { me: { restaurant }, can } = useStaff();
  const money = useMoney(restaurant.currency);
  const { time, date } = useTimes();
  const { accept, move, change, print, busy } = useOrderActions();
  const [rejecting, setRejecting] = useState<OrderLine | true>();
  const mode = modeOf(order);
  const reasonOf = useReason();
  const { status } = order;
  const open = status === "pending" || status === "accepted" || status === "ready";
  const working = busy === order.id;

  if (rejecting) return <RejectDialog order={order} line={rejecting === true ? undefined : rejecting} onClose={() => setRejecting(undefined)} />;
  return (
    <Dialog title={t("Table {table}", { table: order.table.label })} onClose={onClose} shape="side">
      <p className={styles.explain}>{t("Order {n}", { n: order.number })}, {date(order.placedAt)}, {time(order.placedAt)}{mode && `, ${mode === "takeAway" ? t("Take away") : t("Dine in")}`}</p>
      <p className={styles.state}><Status status={status} />{order.rejected && <span>{reasonOf(order.rejected)}</span>}</p>

      <Lines order={order} full action={can("orders") ? (line) => {
        if (line.rejected && (open || !order.rejected)) {
          return <Button small kind="quiet" busy={working} onClick={() => void change(order, { type: "restoreLine", lineId: line.id })}>{t("Undo")}</Button>;
        }
        return open && !line.rejected && <RejectLine line={line} onReject={() => setRejecting(line)} />;
      } : undefined} />

      <dl className={styles.sums}>
        {(order.service > 0 || (order.tax > 0 && !order.charges.taxIncluded)) && <div><dt>{t("Dishes")}</dt><dd>{money(order.subtotal)}</dd></div>}
        {order.service > 0 && <div><dt>{t("Service charge {n}%", { n: order.charges.service })}</dt><dd>{money(order.service)}</dd></div>}
        {order.tax > 0 && <div><dt>{order.charges.taxIncluded ? t("Tax {n}%, included", { n: order.charges.tax }) : t("Tax {n}%", { n: order.charges.tax })}</dt><dd>{money(order.tax)}</dd></div>}
        <div className={styles.total}><dt>{t("Total")}</dt><dd>{money(status === "rejected" ? 0 : order.total)}</dd></div>
      </dl>

      {can("orders") && (
        <div className={styles.all}>
          {status === "pending" && <Button kind="main" busy={working} onClick={() => void accept(order)}>{t("Accept")}</Button>}
          {status === "accepted" && <Button kind="main" busy={working} onClick={() => void move(order, "ready")}>{t("Mark as ready")}</Button>}
          {(status === "accepted" || status === "ready") && <Button kind={status === "ready" ? "main" : "plain"} busy={working} onClick={() => void move(order, "completed")}>{t("Mark as completed")}</Button>}
          {status !== "pending" && status !== "rejected" && coming(order).length > 0 && (
            <Button onClick={() => void print(order)}><Icon name="print" size={20} />{order.prints ? t("Print again") : t("Print")}</Button>
          )}
          {open && <Button kind="danger" onClick={() => setRejecting(true)}>{t("Reject order")}</Button>}
          {status === "accepted" && <Button kind="quiet" busy={working} onClick={() => void move(order, "pending")}>{t("Back to pending")}</Button>}
          {status === "ready" && <Button kind="quiet" busy={working} onClick={() => void move(order, "accepted")}>{t("Back to accepted")}</Button>}
          {status === "completed" && <Button kind="quiet" busy={working} onClick={() => void move(order, "ready")}>{t("Back to ready")}</Button>}
          {status === "rejected" && <Button busy={working} onClick={() => void move(order, "pending")}>{t("Take back the rejection")}</Button>}
        </div>
      )}

      <ul className={styles.story}>
        {(Object.entries(order.handled) as [OrderStatus, { at: string; by: string }][])
          .sort(([, a], [, b]) => a.at.localeCompare(b.at))
          .map(([key, { at, by }]) => <li key={key}><span>{time(at)}</span>{t("{status} by {name}", { status: names[key], name: by })}</li>)}
        {order.printedAt && <li><span>{time(order.printedAt)}</span>{order.prints > 1 ? t("Printed {n} times", { n: order.prints }) : t("Printed")}</li>}
      </ul>
    </Dialog>
  );
}

export function RejectLine({ line, onReject }: { line: OrderLine; onReject: () => void }) {
  const t = useT();
  const { tr } = useI18n();
  return <button type="button" className={styles.cross} onClick={onReject} aria-label={t("Reject {dish}", { dish: tr(line.name) })} title={t("Reject this dish")}><Icon name="close" size={18} /></button>;
}
