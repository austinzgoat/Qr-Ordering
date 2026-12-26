import type { Sign } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import { SignIcon } from "./icons.tsx";
import styles from "./Signs.module.css";

/** Small signs on a menu card, or signs with their names on the dish page. */
export function Signs({ signs, named }: { signs: Sign[]; named?: boolean }) {
  const { s } = useI18n();
  if (!signs.length) return null;
  return (
    <ul className={`${styles.signs} ${named ? styles.named : ""}`}>
      {signs.map((sign) => (
        <li key={sign} className={styles.sign} data-sign={sign} title={s.signs[sign]}>
          <SignIcon sign={sign} size={18} />
          <span className={named ? undefined : "unseen"}>{s.signs[sign]}</span>
        </li>
      ))}
    </ul>
  );
}
