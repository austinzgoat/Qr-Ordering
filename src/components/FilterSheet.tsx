import type { Sign } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import { Dialog } from "./Dialog.tsx";
import styles from "./FilterSheet.module.css";
import { Icon, SignIcon } from "./icons.tsx";

export const FILTERS: Sign[] = ["vegan", "vegetarian", "glutenFree", "spicy"];

interface Props {
  wanted: Sign[];
  onChange: (wanted: Sign[]) => void;
  matches: number;
  onClose: () => void;
}

export function FilterSheet({ wanted, onChange, matches, onClose }: Props) {
  const { s } = useI18n();
  return (
    <Dialog title={s.filter} onClose={onClose}>
      <p className={styles.hint}>{s.filterHint}</p>
      <ul className={styles.list}>
        {FILTERS.map((sign) => {
          const on = wanted.includes(sign);
          return (
            <li key={sign}>
              <button
                type="button" role="switch" aria-checked={on} className={styles.choice} data-sign={sign}
                onClick={() => onChange(on ? wanted.filter((other) => other !== sign) : [...wanted, sign])}
              >
                <span className={styles.sign}><SignIcon sign={sign} size={20} /></span>
                {s.signs[sign]}
                <span className={styles.box}>{on && <Icon name="check" size={16} strokeWidth={2.6} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className={styles.hint}>{s.tellStaff}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.clear} disabled={!wanted.length} onClick={() => onChange([])}>{s.clear}</button>
        <button type="button" className={styles.show} onClick={onClose}>{s.showDishes(matches)}</button>
      </div>
    </Dialog>
  );
}
