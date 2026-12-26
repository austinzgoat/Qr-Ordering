import { Link } from "react-router";
import { useI18n } from "../i18n/index.tsx";
import { Icon } from "./icons.tsx";
import styles from "./PageHeader.module.css";

export function BackLink({ to = "..", floating }: { to?: string; floating?: boolean }) {
  const { s } = useI18n();
  return (
    <Link to={to} className={`${styles.back} ${floating ? styles.floating : ""}`} aria-label={s.back}><Icon name="back" /></Link>
  );
}

export function PageHeader({ title, note }: { title: string; note?: string }) {
  return (
    <header className={styles.header}>
      <div className={`column ${styles.row}`}>
        <BackLink />
        <div>
          <h1 className={styles.title}>{title}</h1>
          {note && <p className={styles.note}>{note}</p>}
        </div>
      </div>
    </header>
  );
}
