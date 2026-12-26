import { useI18n } from "../i18n/index.tsx";
import { Icon } from "./icons.tsx";
import styles from "./Stepper.module.css";

interface Props {
  value: number;
  onChange: (by: 1 | -1) => void;
  /** Below this, minus is off, or becomes a bin when `binAtOne` is set. */
  binAtOne?: boolean;
  max: number;
  what: string;
}

export function Stepper({ value, onChange, binAtOne, max, what }: Props) {
  const { s } = useI18n();
  const last = value <= 1;
  return (
    <div className={styles.stepper} role="group" aria-label={`${s.quantity}: ${what}`}>
      <button type="button" onClick={() => onChange(-1)} disabled={last && !binAtOne} aria-label={last && binAtOne ? `${s.remove}: ${what}` : s.fewer}>
        <Icon name={last && binAtOne ? "bin" : "minus"} size={20} />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(1)} disabled={value >= max} aria-label={s.more}><Icon name="plus" size={20} /></button>
    </div>
  );
}
