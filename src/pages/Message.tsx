import type { ReactNode } from "react";
import styles from "./Message.module.css";

/** A whole page with one thing to say, used when there is no menu to show. */
export function Message({ title, children, action }: { title: string; children?: ReactNode; action?: { label: string; run: () => void } }) {
  return (
    <main className={styles.page}>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
      {action && <button type="button" onClick={action.run}>{action.label}</button>}
    </main>
  );
}
