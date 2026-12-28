import { type CSSProperties, useEffect, useState } from "react";
import { type Plan, type Room, spaceOf, turnPlan } from "../../../shared/floor.ts";
import type { StaffTable } from "../../../shared/staff.ts";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import { TableSpot, thingNames, ThingSpot, Walls } from "./drawings.tsx";
import styles from "./room.module.css";

const NARROW = "(max-width: 700px)";

export function useNarrow() {
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => {
    const query = matchMedia(NARROW);
    const update = () => setNarrow(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

export const planOf = (tables: StaffTable[], room: Room): Plan => ({ room, places: Object.fromEntries(tables.map(({ id, place }) => [id, place])) });
/** A room that is wider than a phone is turned a quarter, so it still fits as a whole. */
export const turns = (room: Room, narrow: boolean) => narrow && room.width > room.height;

/** It draws itself when the page is first opened, not every time someone comes back to it. */
let wasDrawn = false;

/** The restaurant from above, as it is right now. */
export function FloorPlan({ tables, room, describe, onOpen }: { tables: StaffTable[]; room: Room; describe: (table: StaffTable) => string; onOpen: (id: string) => void }) {
  const t = useT();
  const { s } = useI18n();
  const money = useMoney(useStaff().me.restaurant.currency);
  const narrow = useNarrow();
  const [drawn] = useState(!wasDrawn);
  useEffect(() => void (wasDrawn = true), []);
  const usual = planOf(tables, room);
  const plan = turns(room, narrow) ? turnPlan(usual) : usual;
  const names = thingNames(t);
  const order = [...tables].sort((a, b) => plan.places[a.id]!.y - plan.places[b.id]!.y || plan.places[a.id]!.x - plan.places[b.id]!.x).map(({ id }) => id);

  return (
    <>
      <Walls room={plan.room} drawn={drawn} role="group" aria-label={t("Floor plan")}>
        {plan.room.things.map((thing) => <ThingSpot key={thing.id} thing={thing} room={plan.room} name={names[thing.kind]} />)}
        {tables.map((table) => {
          const place = plan.places[table.id]!;
          const pending = table.orders.filter(({ status }) => status === "pending").length;
          const used = table.guests > 0 || table.choosing > 0 || table.orders.length > 0;
          const about = [describe(table), pending > 0 && t("{n} pending", { n: pending }), table.bill.total > 0 && money(table.bill.total), table.disabled && t("QR code off")].filter(Boolean) as string[];
          const near = [place.y - spaceOf(place).height / 2 < 14 && "top", place.x < 18 && "left", place.x > plan.room.width - 18 && "right"].filter(Boolean).join(" ");
          return (
            <TableSpot
              key={table.id} place={place} label={table.label} taken={used ? Math.max(1, Math.min(place.seats, table.guests)) : 0}
              aria-label={[s.table(table.label), ...about].join(", ")} data-off={table.disabled || undefined} data-pending={pending > 0 || undefined} data-near={near}
              style={{ "--order": Math.min(order.indexOf(table.id), 14) } as CSSProperties} onClick={() => onOpen(table.id)}
              tip={<><strong>{s.table(table.label)}</strong>{about.map((line) => <span key={line}>{line}<br /></span>)}</>}
            >
              {/* Drawn by the style sheet: the name of the button already says it in words. */}
              {pending > 0 && <span className={styles.badge} data-count={pending} />}
            </TableSpot>
          );
        })}
      </Walls>
      <ul className={styles.key} aria-label={t("What the drawing shows")}>
        <li><Sample />{t("Free")}</li>
        <li><Sample fill="var(--ink)" />{t("In use")}</li>
        <li><Sample fill="var(--ink)" count />{t("New order")}</li>
        <li><Sample dashed />{t("QR code off")}</li>
      </ul>
    </>
  );
}

function Sample({ fill = "var(--ground)", count, dashed }: { fill?: string; count?: boolean; dashed?: boolean }) {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="8" fill={fill} stroke={dashed ? "#8a8a8a" : "var(--ink)"} strokeWidth="1.3" strokeDasharray={dashed ? "3 2.4" : undefined} />
      {count && <circle cx="15" cy="3" r="4.6" fill="var(--count)" stroke="var(--ground)" strokeWidth="1.2" />}
    </svg>
  );
}
