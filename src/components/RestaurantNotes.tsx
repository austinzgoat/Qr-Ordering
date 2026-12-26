import { localTime, type Opening } from "../../shared/hours.ts";
import type { Restaurant } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import styles from "./RestaurantNotes.module.css";

/** Above the menu while the restaurant takes no orders. The menu itself stays open to look at. */
export function ClosedNote({ opening, restaurant }: { opening: Opening; restaurant: Restaurant }) {
  const { s, language } = useI18n();
  if (opening.open) return null;
  const { opens, message } = opening;
  let when = "";
  if (opens && "date" in opens) {
    when = s.onDay(new Date(opens.date).toLocaleDateString(language, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }), "");
  } else if (opens) {
    // 1 January 2024 was a Monday, the first day of the week here.
    const day = new Date(Date.UTC(2024, 0, 1 + opens.day)).toLocaleDateString(language, { timeZone: "UTC", weekday: "long" });
    const now = localTime(Date.now(), restaurant.timeZone);
    when = opens.day === now.weekday && now.time < opens.time ? s.todayAt(opens.time) : s.onDay(day, opens.time);
  }
  return (
    <div className={styles.closed} role="status">
      <h2>{s.closedTitle}</h2>
      <p>{[message, when && s.opensAt(when), s.closedHint].filter(Boolean).join(" ")}</p>
    </div>
  );
}

/** Where to find the restaurant, small at the end of the menu. */
export function Contact({ restaurant: { contact } }: { restaurant: Restaurant }) {
  if (!contact.address && !contact.phone && !contact.email) return null;
  return (
    <footer className={styles.contact}>
      {contact.address && <p>{contact.address}</p>}
      {contact.phone && <p><a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}>{contact.phone}</a></p>}
      {contact.email && <p><a href={`mailto:${contact.email}`}>{contact.email}</a></p>}
    </footer>
  );
}
