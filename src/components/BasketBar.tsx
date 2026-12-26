import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { unitPrice } from "../../shared/menu.ts";
import { useI18n, useMoney } from "../i18n/index.tsx";
import { justAdded } from "../state/added.ts";
import { useTable } from "../state/table.tsx";
import styles from "./BasketBar.module.css";
import { Icon } from "./icons.tsx";

const FLIGHT_MS = 600;

export function BasketBar() {
  const { s } = useI18n();
  const { restaurant, view } = useTable();
  const money = useMoney(restaurant.currency);
  const [added] = useState(() => justAdded.current);
  const [landed, setLanded] = useState(!added);
  const badge = useRef<HTMLSpanElement>(null);
  const flier = useRef<HTMLSpanElement>(null);

  const count = view.basket.reduce((sum, line) => sum + line.quantity, 0);
  const total = view.basket.reduce((sum, line) => sum + line.quantity * unitPrice(restaurant.menu, line), 0);
  // The badge counts what is on its way only once it has arrived.
  const shown = landed || !added ? count : Math.max(0, count - added.quantity);
  const [shownFirst] = useState(shown);

  // After adding a dish, its number travels once from that dish to the cart.
  useEffect(() => {
    justAdded.current = undefined;
    if (!added) return;
    const target = badge.current?.getBoundingClientRect();
    const across = flier.current;
    const down = across?.firstElementChild;
    if (!target || !across || !down || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLanded(true);
      return;
    }
    const middle = (box: DOMRect) => [box.left + box.width / 2, box.top + box.height / 2] as const;
    const picture = document.querySelector(`[data-dish="${added.itemId}"] > :first-child`)?.getBoundingClientRect();
    const [fromX, pictureY] = picture ? middle(picture) : [innerWidth / 2, innerHeight / 2];
    const [toX, toY] = middle(target);
    // A dish that is partly out of sight still sends its number from its own side of the screen.
    const fromY = Math.min(Math.max(pictureY, 120), toY - 120);
    // Sideways at an even pace while falling faster and faster makes the path a gentle curve.
    const timing = { duration: FLIGHT_MS, fill: "both" } as const;
    const sideways = across.animate(
      [{ transform: `translateX(${fromX}px)`, opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: `translateX(${toX}px)`, opacity: 1 }], timing,
    );
    const falling = down.animate(
      [{ transform: `translateY(${fromY}px) scale(1.4)` }, { transform: `translateY(${toY}px) scale(1)` }], { ...timing, easing: "cubic-bezier(0.45, 0, 0.85, 0.7)" },
    );
    falling.onfinish = () => setLanded(true);
    return () => {
      sideways.cancel();
      falling.cancel();
    };
  }, [added]);

  if (!count && !view.orders.length) return null;
  return (
    <>
      <div className={styles.dock}>
        {count > 0 ? (
          <Link to="basket" className={styles.bar} data-still={Boolean(added) || undefined} aria-label={`${s.viewBasket}, ${s.items(count)}, ${money(total)}`}>
            <span className={styles.cart}>
              <Icon name="cart" size={26} />
              <span key={shown} ref={badge} className={styles.count} data-empty={!shown || undefined} data-changed={shown !== shownFirst || undefined}>{shown}</span>
            </span>
            <span className={styles.label}>{s.viewBasket}</span>
            <span className={styles.total}>{money(total)}</span>
          </Link>
        ) : (
          <Link to="basket" className={`${styles.bar} ${styles.quiet}`}>
            <Icon name="receipt" size={22} />
            <span className={styles.label}>{s.seeOrders}</span>
          </Link>
        )}
      </div>
      {added && !landed && (
        <span ref={flier} className={styles.flier} aria-hidden="true"><span><span className={styles.count}>{added.quantity}</span></span></span>
      )}
    </>
  );
}
