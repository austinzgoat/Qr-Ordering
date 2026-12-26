import { type KeyboardEvent, type ReactNode, useMemo, useState } from "react";
import type { Dish } from "../../../shared/staff.ts";
import type { Money, Text } from "../../../shared/types.ts";
import { DishPicture } from "../../components/DishPicture.tsx";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./figures.module.css";
import { Button } from "./ui.tsx";

/** "1.2M" for the side of a chart, where only the size matters. */
function useShortMoney() {
  const { language } = useI18n();
  const { currency } = useStaff().me.restaurant;
  return useMemo(() => {
    const unit = 10 ** (new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2);
    const format = new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 1 });
    return { unit, short: (amount: Money) => format.format(amount / unit) };
  }, [language, currency]);
}

/** "12% more than yesterday". Said in words, because an arrow alone leaves the question "than what?". */
export function Compared({ now, before, than, brief }: { now: number; before: number; than: string; brief?: boolean }) {
  const t = useT();
  const quiet = brief ? "unseen" : styles.compared;
  if (!before) return <p className={quiet}>{now ? t("Nothing {than}", { than }) : t("Same as {than}", { than })}</p>;
  const percent = Math.round((now / before - 1) * 100);
  if (!percent) return <p className={quiet}>{t("Same as {than}", { than })}</p>;
  return (
    <p className={styles.compared}>
      <strong data-up={percent > 0 || undefined}>{percent > 0 ? `+${percent}` : `−${-percent}`}%</strong> <span className={brief ? "unseen" : undefined}>{t("compared with {than}", { than })}</span>
    </p>
  );
}

export function Figure({ label, value, big, children }: { label: string; value: ReactNode; big?: boolean; children?: ReactNode }) {
  return <div className={styles.figure} data-big={big || undefined}><dt>{label}</dt><dd>{value}{children}</dd></div>;
}

export function Figures({ children }: { children: ReactNode }) {
  return <dl className={styles.figures}>{children}</dl>;
}

export interface Column {
  key: string;
  /** Under the column. May be empty when there are too many to name each. */
  mark: string;
  /** In full, for the box above the column and for the table. */
  name: string;
  revenue: Money;
  orders: number;
  strong?: boolean;
}

/** Round steps for the side of the chart: 0, 500K, 1M, never 0, 437K, 874K. */
function stepsFor(top: number): number[] {
  if (top <= 0) return [0];
  const size = 10 ** Math.floor(Math.log10(top / 3));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * size).find((candidate) => candidate * 4 >= top)!;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, index) => index * step);
}

export function Columns({ title, columns, head }: { title: string; columns: Column[]; head: string }) {
  const t = useT();
  const money = useMoney(useStaff().me.restaurant.currency);
  const { unit, short } = useShortMoney();
  const [active, setActive] = useState<number>();
  const [asTable, setAsTable] = useState(false);
  const steps = stepsFor(Math.max(...columns.map(({ revenue }) => revenue)) / unit).map((step) => step * unit);
  const top = steps.at(-1) || 1;
  const shown = active === undefined ? undefined : columns[active];
  // One column stands out only when the others do not.
  const mixed = columns.some(({ strong }) => !strong);

  const move = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    setActive((now) => Math.min(columns.length - 1, Math.max(0, (now ?? (by > 0 ? -1 : columns.length)) + by)));
  };

  return (
    <figure className={styles.chart}>
      <figcaption>
        <h2>{title}</h2>
        <Button kind="quiet" small aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>{asTable ? t("Show as chart") : t("Show as table")}</Button>
      </figcaption>
      {asTable ? (
        <table className={styles.numbers}>
          <thead><tr><th>{head}</th><th>{t("Orders")}</th><th>{t("Sales")}</th></tr></thead>
          <tbody>{columns.map((column) => <tr key={column.key}><td>{column.name}</td><td>{column.orders}</td><td>{money(column.revenue)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className={styles.plot}>
          <div className={styles.steps} aria-hidden="true">
            {steps.map((step) => <span key={step} style={{ bottom: `${(step / top) * 100}%` }}>{short(step)}</span>)}
          </div>
          <div
            className={styles.columns} tabIndex={0} role="group"
            aria-label={t("{title}. Use the arrow keys to read each column.", { title })} onKeyDown={move} onBlur={() => setActive(undefined)} onPointerLeave={() => setActive(undefined)}
          >
            {steps.map((step) => <i key={step} style={{ bottom: `${(step / top) * 100}%` }} />)}
            {columns.map((column, index) => (
              <div
                key={column.key} className={styles.column} data-strong={column.strong || undefined} data-active={index === active || undefined}
                onPointerEnter={() => setActive(index)} onPointerDown={() => setActive(index)}
              >
                <span style={{ height: `${(column.revenue / top) * 100}%` }} />
              </div>
            ))}
            {shown && (
              <div className={styles.tip} style={{ left: `${((active! + 0.5) / columns.length) * 100}%` }} data-side={active! < columns.length / 3 ? "start" : active! > (columns.length * 2) / 3 ? "end" : undefined}>
                <strong>{money(shown.revenue)}</strong>
                <span>{shown.name}</span>
                <span>{shown.orders === 1 ? t("1 order") : t("{n} orders", { n: shown.orders })}</span>
              </div>
            )}
          </div>
          <div className={styles.marks} aria-hidden="true">{columns.map(({ key, mark, strong }) => <span key={key} data-strong={(mixed && strong) || undefined}>{mark}</span>)}</div>
          <p className="unseen" role="status">{shown && `${shown.name}: ${money(shown.revenue)}, ${t("{n} orders", { n: shown.orders })}`}</p>
        </div>
      )}
    </figure>
  );
}

/** Dishes with how many were sold. The line under each is its share of the best one, so the gap is visible at a glance. */
export function Dishes({ dishes, most, revenue }: { dishes: Dish[]; most: number; revenue?: boolean }) {
  const t = useT();
  const { tr } = useI18n();
  const { menu, currency } = useStaff().me.restaurant;
  const money = useMoney(currency);
  return (
    <ol className={styles.dishes}>
      {dishes.map((dish) => (
        <li key={dish.id}>
          <DishPicture item={{ image: dish.image, photo: menu.items[dish.id]?.photo }} sizes="44px" className={styles.picture} />
          <span className={styles.dish}>{tr(dish.name)}{!menu.items[dish.id] && <small>{t("Not on the menu any more")}</small>}</span>
          <span className={styles.sold}>{t("{n} sold", { n: dish.quantity })}{revenue && <small>{money(dish.revenue)}</small>}</span>
          <span className={styles.bar} aria-hidden="true"><span style={{ width: `${most ? (dish.quantity / most) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ol>
  );
}

/** Parts of the revenue, largest first, each with its share. */
export function Shares({ rows, total }: { rows: { id: string; name: Text; revenue: Money; quantity: number }[]; total: Money }) {
  const { tr } = useI18n();
  const t = useT();
  const money = useMoney(useStaff().me.restaurant.currency);
  return (
    <ul className={styles.shares}>
      {rows.map(({ id, name, revenue, quantity }) => (
        <li key={id}>
          <span>{tr(name)}<small>{t("{n} sold", { n: quantity })}</small></span>
          <span className={styles.sold}>{money(revenue)}<small>{total ? Math.round((revenue / total) * 100) : 0}%</small></span>
          <span className={styles.bar} aria-hidden="true"><span style={{ width: `${total ? (revenue / total) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}
