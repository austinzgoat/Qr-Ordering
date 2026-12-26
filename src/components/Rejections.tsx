import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import type { Rejection } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import { recall, remember } from "../state/device.ts";
import { useTable } from "../state/table.tsx";
import { Dialog } from "./Dialog.tsx";
import styles from "./Rejections.module.css";

const KEY = "qr-rejections";

export function useReason() {
  const { s } = useI18n();
  return ({ reason, text }: Rejection) => [s.reasons[reason], text].filter(Boolean).join(" ");
}

/** The restaurant cannot make something. Said once on every phone at the table, wherever the guest is, until they have seen it. */
export function Rejections() {
  const { s, tr } = useI18n();
  const { view, mode } = useTable();
  const { restaurant, token } = useParams();
  const navigate = useNavigate();
  const reasonOf = useReason();
  const [seen, setSeen] = useState<string[]>(() => (recall(KEY) ?? "").split(" ").filter(Boolean));

  const all = useMemo(() => view.orders.flatMap((order) =>
    order.rejected
      ? [{ key: order.id, order, dishes: order.lines.filter((line) => !line.rejected), rejection: order.rejected, whole: true }]
      : order.lines.flatMap((line) => (line.rejected ? [{ key: line.id, order, dishes: [line], rejection: line.rejected, whole: false }] : [])),
  ), [view.orders]);
  const news = all.filter(({ key }) => !seen.includes(key));

  const markSeen = () => {
    const keys = all.map(({ key }) => key);
    setSeen(keys);
    remember(KEY, keys.join(" "));
  };
  // Someone who only just sat down has nothing to do with what was turned down before.
  useEffect(() => {
    if (!mode && news.length) markSeen();
  });
  // A dish that was brought back can be turned down again, and then it is news again.
  useEffect(() => {
    if (seen.some((key) => !all.some((entry) => entry.key === key))) setSeen(seen.filter((key) => all.some((entry) => entry.key === key)));
  }, [all, seen]);

  if (!mode || !news.length) return null;
  const [only] = news;
  const title = news.length > 1 ? s.rejectedDishes : only!.whole ? s.rejectedOrder(only!.order.number) : s.rejectedDish(tr(only!.dishes[0]!.name));
  const rest = news.some(({ order }) => order.status !== "rejected");
  return (
    <Dialog key={news.map(({ key }) => key).join()} shape="centre" title={title} onClose={markSeen} bare>
      <ul className={styles.list}>
        {news.map(({ key, dishes, rejection, whole }) => (
          <li key={key}>
            {(news.length > 1 || whole) && <strong>{dishes.map((line) => `${line.quantity}× ${tr(line.name)}`).join(", ")}</strong>}
            <p>{reasonOf(rejection)}</p>
          </li>
        ))}
      </ul>
      <p className={styles.note}>{rest ? s.restStays : s.nothingToPay}</p>
      <button type="button" className={styles.main} onClick={() => { markSeen(); void navigate(`/t/${restaurant}/${token}`); }}>
        {s.chooseElse}
      </button>
      <button type="button" className={styles.other} onClick={markSeen}>{s.ok}</button>
    </Dialog>
  );
}
