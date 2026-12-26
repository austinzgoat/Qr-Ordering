import { createContext, type ReactNode, useCallback, useContext, useMemo } from "react";
import { coming } from "../../../shared/orders.ts";
import type { StaffOrder } from "../../../shared/staff.ts";
import type { ChosenOption, Language, ServiceMode, Text } from "../../../shared/types.ts";
import { strings } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { usePrinter } from "../print.tsx";
import { useStaff } from "../state.tsx";
import { translate } from "../text.ts";
import styles from "./Ticket.module.css";

/** "Extra toppings: Olives, Corn" is one line, however many were chosen. */
export function byGroup(options: ChosenOption[]): { group: Text; options: ChosenOption[] }[] {
  const groups: { group: Text; options: ChosenOption[] }[] = [];
  for (const option of options) {
    const known = groups.find(({ group }) => group.en === option.group.en && group.vi === option.group.vi);
    if (known) known.options.push(option);
    else groups.push({ group: option.group, options: [option] });
  }
  return groups;
}

/** One mode for the whole order, or undefined when some of it is taken away. */
export const modeOf = (order: Pick<StaffOrder, "lines">): ServiceMode | undefined =>
  new Set(order.lines.map(({ mode }) => mode)).size === 1 ? order.lines[0]!.mode : undefined;

/** What the kitchen gets: only what has to be made, big enough to read from an arm's length. */
export function Ticket({ order, language, own, timeZone, width }: { order: StaffOrder; language: Language; own: Language; timeZone: string; width: 58 | 80 }) {
  const s = strings[language];
  const tr = (text: Text) => text[language] || text[own] || text.en;
  const t = (text: string, values?: Record<string, string | number>) => translate(language, text, values);
  const mode = modeOf(order);
  const placed = new Date(order.placedAt);
  return (
    <article className={styles.ticket} data-width={width} lang={language}>
      <h1>{s.table(order.table.label)}</h1>
      <p className={styles.facts}>
        <strong>{s.order(order.number)}</strong>
        <span>{placed.toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" })}, {placed.toLocaleDateString("en-GB", { timeZone, day: "2-digit", month: "2-digit" })}</span>
      </p>
      <p className={styles.mode} data-away={mode === "takeAway" || undefined}>{mode ? s[mode] : `${s.dineIn} + ${s.takeAway}`}</p>
      {order.prints > 0 && <p className={styles.again}>{t("Printed again")}</p>}
      <ul>
        {coming(order).map((line) => (
          <li key={line.id}>
            <span className={styles.quantity}>{line.quantity}</span>
            <div>
              <h2>{tr(line.name)}</h2>
              {!mode && <p className={styles.away}>{s[line.mode]}</p>}
              {byGroup(line.options).map(({ group, options }) => (
                <p key={group.en}>
                  {tr(group)}: {options.map((option, index) => <span key={option.name.en}>{index > 0 && ", "}{option.usual ? tr(option.name) : <b>{tr(option.name)}</b>}</span>)}
                </p>
              ))}
              {line.note && <p className={styles.note}><span>{t("Note")}</span>{line.note}</p>}
            </div>
          </li>
        ))}
      </ul>
      <p className={styles.count}>{s.items(coming(order).reduce((sum, line) => sum + line.quantity, 0))}</p>
    </article>
  );
}

const Printing = createContext<{ ticket: (order: StaffOrder) => Promise<void>; sheet: (content: ReactNode, width: number, height: number) => Promise<void> } | null>(null);

export function PrintProvider({ children }: { children: ReactNode }) {
  const { me: { restaurant: { defaultLanguage, timeZone }, settings: { ticket: { width, language } } }, run, keep } = useStaff();
  const { print, paper } = usePrinter();

  const ticket = useCallback(async (order: StaffOrder) => {
    await print({ width, content: <Ticket order={order} language={language} own={defaultLanguage} timeZone={timeZone} width={width} /> });
    const printed = await run(() => ask<StaffOrder>("POST", `/orders/${order.id}/printed`));
    if (printed) keep(printed);
  }, [print, run, keep, width, language, defaultLanguage, timeZone]);
  const sheet = useCallback((content: ReactNode, paperWidth: number, height: number) => print({ content, width: paperWidth, height }), [print]);

  return <Printing value={useMemo(() => ({ ticket, sheet }), [ticket, sheet])}>{children}{paper}</Printing>;
}

export function usePrint() {
  const value = useContext(Printing);
  if (!value) throw new Error("PrintProvider is missing");
  return value;
}
