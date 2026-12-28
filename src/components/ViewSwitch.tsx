import { flushSync } from "react-dom";
import { useI18n } from "../i18n/index.tsx";
import { recall, remember } from "../state/device.ts";
import { Icon } from "./icons.tsx";
import styles from "./ViewSwitch.module.css";

/** Two dishes per row, a list, or as many small ones per row as fit. */
export const VIEWS = ["pair", "list", "small"] as const;
export type View = (typeof VIEWS)[number];

const KEY = "qr-view";
export const chosenView = (): View => VIEWS.find((view) => view === recall(KEY)) ?? "pair";

export function ViewSwitch({ view, onView }: { view: View; onView: (view: View) => void }) {
  const { s } = useI18n();
  const choose = (next: View) => {
    if (next === view) return;
    remember(KEY, next);
    // One soft change from the old menu to the new one, where the phone can do it.
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) onView(next);
    else document.startViewTransition(() => flushSync(() => onView(next)));
  };
  return (
    <div className={styles.views} role="group" aria-label={s.view}>
      {VIEWS.map((one) => (
        <button key={one} type="button" aria-pressed={one === view} aria-label={s.views[one]} onClick={() => choose(one)}>
          <Icon name={one} size={21} />
        </button>
      ))}
    </div>
  );
}
