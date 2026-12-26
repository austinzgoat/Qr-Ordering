import { useEffect, useRef } from "react";
import { Link, Navigate, useParams } from "react-router";
import { chosenOptions } from "../../shared/menu.ts";
import { DishPicture } from "../components/DishPicture.tsx";
import { DoneIcon } from "../components/icons.tsx";
import { RateRestaurant } from "../components/RateRestaurant.tsx";
import { useI18n } from "../i18n/index.tsx";
import { useTable } from "../state/table.tsx";
import styles from "./PlacedPage.module.css";

const PICTURED = 3;

export function PlacedPage() {
  const { s } = useI18n();
  const { orderId } = useParams();
  const { restaurant, view, mode } = useTable();
  const title = useRef<HTMLHeadingElement>(null);
  const order = view.orders.find((candidate) => candidate.id === orderId);

  useEffect(() => void (document.title = `${s.placedTitle}, ${restaurant.name}`), [s, restaurant]);
  // Screen readers start here, so the good news is the first thing they say.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  if (!order) return <Navigate to=".." replace />;

  const { menu } = restaurant;
  const dishes = [...new Map(order.lines.map((line) => [line.itemId, line])).values()].slice(0, PICTURED);
  return (
    <main className={styles.page}>
      <div className={styles.plate} aria-hidden="true" data-count={dishes.length}>
        {dishes.map((line) => {
          const item = menu.items[line.itemId];
          return item && <DishPicture key={line.id} item={item} toppings={chosenOptions(menu, line)} sizes="260px" eager />;
        })}
      </div>
      <div className={`column ${styles.words}`}>
        <div className={styles.title}><DoneIcon size={30} /><h1 ref={title} tabIndex={-1}>{s.placedTitle}</h1></div>
        <p className={styles.number}>{s.order(order.number)}</p>
        <p className={styles.pay}>{mode === "takeAway" ? s.payLaterAway : s.payLater}</p>
        <Link to=".." className={styles.more}>{s.orderMore}</Link>
        <Link to="../basket" className={styles.all}>{s.seeOrders}</Link>
        <RateRestaurant />
      </div>
    </main>
  );
}
