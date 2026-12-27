import { memo } from "react";
import { Link } from "react-router";
import { defaultSelection, isSoldOut, optionThatGives, signsFor } from "../../shared/menu.ts";
import type { Menu, MenuItem, Sign } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import styles from "./DishCard.module.css";
import { DishLabel } from "./DishLabel.tsx";
import { DishPicture } from "./DishPicture.tsx";
import { Icon } from "./icons.tsx";
import { Signs } from "./Signs.tsx";

interface Props {
  menu: Menu;
  item: MenuItem;
  price: string;
  wanted: Sign[];
  eager?: boolean;
}

export const DishCard = memo(function DishCard({ menu, item, price, wanted, eager }: Props) {
  const { s, tr } = useI18n();
  const name = tr(item.name);
  const soldOut = isSoldOut(menu, item);
  // "Gluten-free" is on, but this dish only fits with a different crust: say so before it is ordered wrong.
  const needed = wanted.map((sign) => optionThatGives(menu, item, sign)).find(Boolean);
  return (
    <article className={styles.card} data-dish={item.id} data-sold-out={soldOut || undefined}>
      <DishPicture item={item} sizes="(min-width: 640px) 300px, 45vw" eager={eager} className={styles.picture} />
      <DishLabel label={item.label} className={styles.label} />
      <h3 className={styles.name}>
        {/* The link stretches over the whole card, so a tap anywhere on it works. */}
        {soldOut ? name : <Link to={`item/${item.id}`} aria-label={s.addDish(name)}>{name}</Link>}
      </h3>
      <p className={styles.description}>{tr(item.description)}</p>
      {needed && <p className={styles.needed}>{s.withOption(tr(needed.name))}</p>}
      <Signs signs={signsFor(menu, defaultSelection(menu, item))} />
      <span className={styles.foot}>
        <span className={styles.price}>{price}</span>
        {soldOut ? <span className={styles.soldOut}>{s.soldOut}</span> : <span className={styles.add}><Icon name="plus" size={20} /></span>}
      </span>
    </article>
  );
});
