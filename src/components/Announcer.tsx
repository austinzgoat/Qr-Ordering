import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { useI18n } from "../i18n/index.tsx";
import { type Happening, useTable } from "../state/table.tsx";
import styles from "./Announcer.module.css";

const VISIBLE_MS = 3_800;

/** One short message at a time about what others at the table did, or why something did not work. */
export function Announcer() {
  const { s, tr } = useI18n();
  const { onHappening, live } = useTable();
  const { pathname } = useLocation();
  const [message, setMessage] = useState<{ id: number; happening: Happening }>();

  useEffect(() => onHappening((happening) => setMessage({ id: Date.now() + Math.random(), happening })), [onHappening]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(undefined), message.happening.type === "failed" ? VISIBLE_MS * 1.6 : VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  const words = (happening: Happening) => {
    if (happening.type === "failed") return s.errors[happening.code];
    if (happening.type === "ordered") return s.someoneOrdered(s.guest(happening.guest));
    return s.someoneAdded(s.guest(happening.guest), tr(happening.item.name));
  };

  return (
    <div className={styles.stack}>
      <div role="status">{!live && <p className={styles.message}>{s.offline}</p>}</div>
      <div role="status">
        {message && !(message.happening.type === "ordered" && pathname.includes("/placed/")) && (
          <p key={message.id} className={styles.message} data-kind={message.happening.type}>{words(message.happening)}</p>
        )}
      </div>
    </div>
  );
}
