import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { chosenOptions, defaultSelection, MAX_QUANTITY, unitPrice } from "../../shared/menu.ts";
import type { BasketLine, Selection } from "../../shared/types.ts";
import { DishPicture } from "../components/DishPicture.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { RateRestaurant } from "../components/RateRestaurant.tsx";
import { Stepper } from "../components/Stepper.tsx";
import { useI18n, useMoney } from "../i18n/index.tsx";
import { useTable } from "../state/table.tsx";
import styles from "./BasketPage.module.css";

export function BasketPage() {
  const { s } = useI18n();
  const { restaurant, table, view, me, send, onHappening } = useTable();
  const { menu } = restaurant;
  const money = useMoney(restaurant.currency);
  const navigate = useNavigate();
  const [placing, setPlacing] = useState(false);

  useEffect(() => void (document.title = `${s.basketOf(s.table(table.label))}, ${restaurant.name}`), [s, table, restaurant]);
  // Another guest placed the order while this phone was on the basket: show the same screen here.
  useEffect(() => onHappening((happening) => {
    if (happening.type === "ordered") void navigate(`../placed/${happening.order.id}`, { replace: true });
  }), [onHappening, navigate]);

  const total = view.basket.reduce((sum, line) => sum + line.quantity * unitPrice(menu, line), 0);
  const ordered = view.orders.reduce((sum, order) => sum + order.total, 0);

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
            {view.orders.map((order) => (
              <div key={order.id} className={styles.order}>
                <h3>{s.order(order.number)}</h3>
                <ul>
                  {order.lines.map((line) => (
                    <li key={line.id}>
                      <span className={styles.times}>{line.quantity}×</span>
                      <span><DishName itemId={line.itemId} /><Details selection={line} /></span>
                      <span className={styles.amount}>{money(line.total)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <p className={styles.toPay}><span>{s.toPay}</span><span className={styles.amount}>{money(ordered)}</span></p>
            <RateRestaurant />
          </section>
        )}

        {view.basket.length > 0 && (
          <div className={styles.dock}>
            <div className="column">
              <p className={styles.hint}>{s.placeOrderHint}</p>
              <button type="button" className={styles.place} disabled={placing} onClick={() => void placeOrder()}>
                <span>{placing ? s.placing : s.placeOrder}</span>
                <span className={styles.amount}>{money(total)}</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function DishName({ itemId }: { itemId: string }) {
  const { tr } = useI18n();
  const item = useTable().restaurant.menu.items[itemId];
  return <>{item ? tr(item.name) : itemId}</>;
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
  const item = restaurant.menu.items[line.itemId];
  if (!item) return null;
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
