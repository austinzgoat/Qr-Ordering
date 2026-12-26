import type { SyntheticEvent } from "react";
import type { MenuItem, Option } from "../../shared/types.ts";
import styles from "./DishPicture.module.css";

interface Props {
  item: Pick<MenuItem, "image" | "photo">;
  /** Chosen options; those with a layer are drawn on top of the dish. */
  toppings?: Option[];
  sizes: string;
  /** First pictures on screen load straight away, the rest as they come near. */
  eager?: boolean;
  className?: string;
}

const WIDTHS = [360, 600, 880];

/** On weak restaurant wifi a picture can fail; an empty space looks better than a broken-image mark. */
const hide = (event: SyntheticEvent<HTMLImageElement>) => (event.currentTarget.style.visibility = "hidden");

export function DishPicture({ item, toppings = [], sizes, eager, className = "" }: Props) {
  if (!item.image) return <span className={`${styles.picture} ${styles.none} ${className}`} />;
  return (
    <span className={`${styles.picture} ${className}`} data-photo={item.photo || undefined}>
      <img
        src={`${item.image}-600.webp`} srcSet={WIDTHS.map((width) => `${item.image}-${width}.webp ${width}w`).join(", ")} sizes={sizes}
        alt="" width={600} height={600} loading={eager ? "eager" : "lazy"} decoding="async" onError={hide}
      />
      {toppings.map((topping) => topping.layer && (
        <img key={topping.id} src={topping.layer} alt="" width={880} height={880} className={styles.layer} onError={hide} />
      ))}
    </span>
  );
}
