import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { checkSelection, chosenOptions, defaultSelection, MAX_QUANTITY, unitPrice } from "../../shared/menu.ts";
import { type Bill, bill, billFor } from "../../shared/orders.ts";
import type { BasketLine, Charges, Menu, Order, Selection } from "../../shared/types.ts";
import { DishPicture } from "../components/DishPicture.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { useReason } from "../components/Rejections.tsx";
import { RateRestaurant } from "../components/RateRestaurant.tsx";
import { Stepper } from "../components/Stepper.tsx";
import { useI18n, useMoney } from "../i18n/index.tsx";
import { useTable } from "../state/table.tsx";
import styles from "./BasketPage.module.css";

export function BasketPage() {
  const { s } = useI18n();
  const { restaurant, table, view, me, opening, send, onHappening } = useTable();
  const { menu } = restaurant;
  const money = useMoney(restaurant.currency);
  const navigate = useNavigate();
  const [placing, setPlacing] = useState(false);

  useEffect(() => void (document.title = `${s.basketOf(s.table(table.label))}, ${restaurant.name}`), [s, table, restaurant]);
  // Another guest placed the order while this phone was on the basket: show the same screen here.
  useEffect(() => onHappening((happening) => {
    if (happening.type === "ordered") void navigate(`../placed/${happening.order.id}`, { replace: true });
  }), [onHappening, navigate]);

  const basket = bill(view.basket.reduce((sum, line) => sum + line.quantity * unitPrice(menu, line), 0), restaurant.charges);
  const ordered = billFor(view.orders);
  const orderedCharges = view.orders.at(-1)?.charges ?? restaurant.charges;
  const blocked = view.basket.some((line) => problemWith(menu, line));

  const placeOrder = async () => {
    setPlacing(true);
    const done = await send({ type: "placeOrder", seenBasket: view.basketRevision });
    setPlacing(false);
    const order = done?.orders.at(-1);
    if (order) void navigate(`../placed/${order.id}`, { replace: true });
  };

  return (
    <div className={styles.page}>
      <PageHeader title={s.basketOf(s.table(table.label))} note={s.sharedHint} />
      <main className="column">
        {view.basket.length ? (
          <ul className={styles.lines}>
            {view.basket.map((line) => (
              <Line
                key={line.id} line={line} mine={line.guest === me} money={money}
                onQuantity={(by) => void send({ type: "changeQuantity", lineId: line.id, by })}
              />
            ))}
          </ul>
        ) : (
          <div className={styles.empty}>
            <h2>{s.basketEmpty}</h2>
            <p>{s.basketEmptyHint}</p>
            <Link to=".." className={styles.browse}>{view.orders.length ? s.orderMore : s.browseMenu}</Link>
          </div>
        )}

        {view.orders.length > 0 && (
          <section className={styles.ordered} aria-labelledby="ordered">
            <h2 id="ordered">{s.alreadyOrdered}</h2>
            {view.orders.map((order) => <Placed key={order.id} order={order} money={money} />)}
            <Added bill={ordered} charges={orderedCharges} money={money} />
            <p className={styles.toPay}><span>{s.toPay}</span><span className={styles.amount}>{money(ordered.total)}</span></p>
            <RateRestaurant />
          </section>
        )}

        {view.basket.length > 0 && (
          <div className={styles.dock}>
            <div className="column">
              <Added bill={basket} charges={restaurant.charges} money={money} />
              <p className={styles.hint}>{!opening.open ? s.errors.closed : blocked ? s.changeFirst : s.placeOrderHint}</p>
              <button type="button" className={styles.place} disabled={placing || blocked || !opening.open} onClick={() => void placeOrder()}>
                <span>{placing ? s.placing : s.placeOrder}</span>
                <span className={styles.amount}>{money(basket.total)}</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

/** Why a dish in the basket can no longer be ordered, after the restaurant changed its menu. */
function problemWith(menu: Menu, line: BasketLine): "soldOut" | "gone" | undefined {
  try {
    checkSelection(menu, line);
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code === "soldOut" ? "soldOut" : "gone";
  }
}

/** What comes on top of the dishes. Nothing, for a restaurant that adds nothing. */
function Added({ bill: { subtotal, service, tax }, charges, money }: { bill: Bill; charges: Charges; money: (amount: number) => string }) {
  const { s, language } = useI18n();
  const percent = (value: number) => value.toLocaleString(language);
  if (!subtotal || (!service && (!tax || charges.taxIncluded))) {
    return tax && charges.taxIncluded ? <p className={styles.included}>{s.taxIncluded(percent(charges.tax))}</p> : null;
  }
  const rows: [string, number][] = [[s.subtotal, subtotal]];
  if (service) rows.push([s.service(percent(charges.service)), service]);
  if (tax && !charges.taxIncluded) rows.push([s.tax(percent(charges.tax)), tax]);
  return (
    <dl className={styles.added}>
      {rows.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd className={styles.amount}>{money(amount)}</dd></div>)}
    </dl>
  );
}

function Placed({ order, money }: { order: Order; money: (amount: number) => string }) {
  const { s, tr } = useI18n();
  const reasonOf = useReason();
  return (
    <div className={styles.order} data-rejected={order.status === "rejected" || undefined}>
      <h3>{s.order(order.number)}{order.status !== "pending" && <span className={styles.status}>{s.status[order.status]}</span>}</h3>
      {order.rejected && <p className={styles.reason}>{reasonOf(order.rejected)}</p>}
      <ul>
        {order.lines.map((line) => (
          <li key={line.id} data-rejected={Boolean(line.rejected) || undefined}>
            <span className={styles.times}>{line.quantity}×</span>
            <span>
              <span className={styles.dish}>{tr(line.name)}</span>
              {line.rejected ? <span className={styles.reason}>{reasonOf(line.rejected)}</span> : <Details selection={line} />}
            </span>
            <span className={styles.amount}>{money(line.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Only what differs from the dish as listed: extras, swaps and the note. */
function Details({ selection }: { selection: Selection }) {
  const { tr } = useI18n();
  const { menu } = useTable().restaurant;
  const item = menu.items[selection.itemId];
  if (!item) return null;
  const usual = chosenOptions(menu, defaultSelection(menu, item));
  const chosen = chosenOptions(menu, selection);
  const changed = chosen.some((option) => !usual.includes(option)) || usual.some((option) => !chosen.includes(option));
  const picked = changed ? chosen.filter((option) => !usual.includes(option) || item.groups.some((id) => menu.groups[id]!.max > 1 && menu.groups[id]!.min > 0 && menu.groups[id]!.options.includes(option))) : [];
  return (
    <>
      {picked.length > 0 && <span className={styles.details}>{picked.map((option) => tr(option.name)).join(", ")}</span>}
      {selection.note && <span className={styles.note}>{selection.note}</span>}
    </>
  );
}

interface LineProps {
  line: BasketLine;
  mine: boolean;
  money: (amount: number) => string;
  onQuantity: (by: 1 | -1) => void;
}

function Line({ line, mine, money, onQuantity }: LineProps) {
  const { s, tr } = useI18n();
  const { restaurant } = useTable();
  const { send } = useTable();
  const item = restaurant.menu.items[line.itemId];
  const problem = problemWith(restaurant.menu, line);
  if (!item || problem) {
    return (
      <li className={styles.line}>
        <DishPicture item={item ?? { image: "" }} sizes="84px" eager className={`${styles.thumb} ${styles.faded}`} />
        <div className={styles.what}>
          {item && <h2>{tr(item.name)}</h2>}
          <p className={styles.reason}>{problem === "soldOut" ? s.soldOut : s.gone}</p>
          <p className={styles.who}>{mine ? s.addedByYou : s.addedBy(s.guest(line.guest))}</p>
        </div>
        <div className={styles.change}>
          {item && !item.soldOut && <Link to={`../item/${item.id}?line=${line.id}`} className={styles.edit}>{s.edit}</Link>}
          <button type="button" className={styles.edit} onClick={() => void send({ type: "remove", lineId: line.id })}>{s.remove}</button>
        </div>
      </li>
    );
  }
  return (
    <li className={styles.line}>
      <DishPicture item={item} toppings={chosenOptions(restaurant.menu, line)} sizes="84px" eager className={styles.thumb} />
      <div className={styles.what}>
        <h2>{tr(item.name)}</h2>
        <Details selection={line} />
        <p className={styles.who}>{mine ? s.addedByYou : s.addedBy(s.guest(line.guest))}</p>
      </div>
      <span className={styles.amount}>{money(line.quantity * unitPrice(restaurant.menu, line))}</span>
      <div className={styles.change}>
        <Link to={`../item/${item.id}?line=${line.id}`} className={styles.edit} aria-label={`${s.edit}: ${tr(item.name)}`}>{s.edit}</Link>
        <Stepper value={line.quantity} max={MAX_QUANTITY} binAtOne what={tr(item.name)} onChange={onQuantity} />
      </div>
    </li>
  );
}
