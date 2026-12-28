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
import type { View } from "./ViewSwitch.tsx";

const SIZES: Record<View, string> = { pair: "(min-width: 640px) 300px, 45vw", list: "96px", small: "(min-width: 560px) 145px, 30vw" };

interface Props {
  menu: Menu;
  item: MenuItem;
  price: string;
  wanted: Sign[];
  view: View;
  eager?: boolean;
}

export const DishCard = memo(function DishCard({ menu, item, price, wanted, view, eager }: Props) {
  const { s, tr } = useI18n();
  const name = tr(item.name);
  const soldOut = isSoldOut(menu, item);
  // "Gluten-free" is on, but this dish only fits with a different crust: say so before it is ordered wrong.
  const needed = wanted.map((sign) => optionThatGives(menu, item, sign)).find(Boolean);
  const signs = <Signs signs={signsFor(menu, defaultSelection(menu, item))} />;
  const add = !soldOut && <span className={styles.add}><Icon name="plus" size={view === "small" ? 17 : 20} /></span>;
  return (
    <article className={styles.card} data-view={view} data-dish={item.id} data-sold-out={soldOut || undefined}>
      <div className={styles.picture}>
        <DishPicture item={item} sizes={SIZES[view]} eager={eager} />
        {view === "small" && add}
      </div>
      <div className={styles.text}>
        <DishLabel label={item.label} className={styles.label} />
        <h3 className={styles.name}>
          {/* The link stretches over the whole card, so a tap anywhere on it works. */}
          {soldOut ? name : <Link to={`item/${item.id}`} aria-label={s.addDish(name)}>{name}</Link>}
        </h3>
        {/* Among small dishes there is only room for the name. The rest is one tap away. */}
        {view !== "small" && <p className={styles.description}>{tr(item.description)}</p>}
        {needed && <p className={styles.needed}>{s.withOption(tr(needed.name))}</p>}
        {view === "pair" && signs}
        <div className={styles.foot}>
          <span className={styles.price}>{price}</span>
          {view !== "pair" && signs}
          {soldOut && <span className={styles.soldOut}>{s.soldOut}</span>}
          {view !== "small" && add}
        </div>
      </div>
    </article>
  );
});
