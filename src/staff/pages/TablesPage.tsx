import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import type { Room } from "../../../shared/floor.ts";
import { OPEN } from "../../../shared/orders.ts";
import type { StaffOrder, StaffTable } from "../../../shared/staff.ts";
import { Dialog } from "../../components/Dialog.tsx";
import { Icon } from "../../components/icons.tsx";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { Cards } from "../parts/Cards.tsx";
import { OrderDialog, Status, useTimes } from "../parts/order.tsx";
import { usePrint } from "../parts/Ticket.tsx";
import { Button, Confirm, Empty, Failed, Input, Page, Segments, Switch } from "../parts/ui.tsx";
import { codeAsImage, downloadPng, downloadSvg, linkFor } from "../qr.ts";
import { ArrangeRoom } from "../room/ArrangeRoom.tsx";
import { FloorPlan } from "../room/FloorPlan.tsx";
import { useData, useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./TablesPage.module.css";

const isUsed = (table: StaffTable) => table.guests > 0 || table.choosing > 0 || table.orders.length > 0;
const busyWith = (table: StaffTable) => table.orders.filter(({ status }) => OPEN.includes(status));

export function TablesPage() {
  const t = useT();
  const { s } = useI18n();
  const { can, me: { restaurant } } = useStaff();
  const money = useMoney(restaurant.currency);
  const { data, failed, load } = useData<{ tables: StaffTable[]; room: Room }>("/tables", ["orders", "tables", "records"]);
  const [opened, setOpened] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [search, setSearch] = useSearchParams();
  const view = search.get("view") === "list" ? "list" : "plan";
  if (failed) return <Failed onRetry={() => void load()} />;
  if (!data) return null;
  const { tables, room } = data;
  if (arranging) return <ArrangeRoom tables={tables} room={room} onClose={() => setArranging(false)} />;
  const shown = tables.find(({ id }) => id === opened);
  const used = tables.filter(isUsed).length;

  const state = (table: StaffTable) => {
    const busy = busyWith(table);
    if (busy.length) return busy.length === 1 ? t("1 order in progress") : t("{n} orders in progress", { n: busy.length });
    if (table.orders.length) return t("Served");
    if (table.choosing) return t("Choosing");
    if (table.guests) return t("Reading the menu");
    return table.disabled ? "" : t("Free");
  };

  return (
    <Page
      title={t("Tables")} note={t("{used} of {all} in use", { used, all: tables.length })}
      actions={can("tables") && (
        <>
          {view === "plan" && tables.length > 0 && <Button onClick={() => setArranging(true)}>{t("Change the floor plan")}</Button>}
          <Button onClick={() => setPrinting(true)} disabled={!tables.length}><Icon name="print" size={20} />{t("Print QR cards")}</Button>
          <Button kind="main" onClick={() => setAdding(true)}><Icon name="plus" size={20} />{t("Add tables")}</Button>
        </>
      )}
    >
      {tables.length > 0 && (
        <div className={styles.views}>
          <Segments label={t("Show")} value={view} onValue={(next) => setSearch(next === "list" ? { view: "list" } : {})} options={[["plan", t("Floor plan")], ["list", t("List")]]} />
        </div>
      )}
      {tables.length > 0 && view === "plan" ? <FloorPlan tables={tables} room={room} describe={state} onOpen={setOpened} /> : tables.length ? (
        <ul className={styles.room}>
          {tables.map((table) => {
            const pending = table.orders.filter(({ status }) => status === "pending").length;
            return (
              <li key={table.id}>
                <button type="button" className={styles.tile} data-used={isUsed(table) || undefined} data-off={table.disabled || undefined} onClick={() => setOpened(table.id)}>
                  <strong>{s.table(table.label)}</strong>
                  <span className={styles.state}>{state(table)}{table.disabled && <b>{t("QR code off")}</b>}</span>
                  {table.bill.total > 0 && <span className={styles.bill}>{money(table.bill.total)}</span>}
                  {pending > 0 && <span className={styles.badge}>{t("{n} pending", { n: pending })}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      ) : <Empty title={t("No tables yet. Add the first ones to get their QR codes.")} />}
      {shown && <TableDialog table={shown} onClose={() => setOpened(undefined)} />}
      {adding && <AddTables tables={tables} onClose={() => setAdding(false)} />}
      {printing && <PrintCards tables={tables} onClose={() => setPrinting(false)} />}
    </Page>
  );
}

function useCode(link: string) {
  const [code, setCode] = useState<string>();
  useEffect(() => {
    let current = true;
    void codeAsImage(link).then((made) => current && setCode(made));
    return () => void (current = false);
  }, [link]);
  return code;
}

function TableDialog({ table, onClose }: { table: StaffTable; onClose: () => void }) {
  const t = useT();
  const { s } = useI18n();
  const { run, can, me: { restaurant } } = useStaff();
  const money = useMoney(restaurant.currency);
  const { time } = useTimes();
  const [asking, setAsking] = useState<"clear" | "code" | "remove">();
  const [order, setOrder] = useState<StaffOrder>();
  const [label, setLabel] = useState(table.label);
  const [busy, setBusy] = useState(false);
  const link = linkFor(restaurant, table.token);
  const code = useCode(link);
  const name = s.table(table.label);

  const act = async (work: () => Promise<unknown>, done: string, close = false) => {
    const answered = asking;
    setBusy(true);
    const worked = await run(work, done);
    setBusy(false);
    // Only takes away the question it belongs to, not one that was opened while this was on its way.
    setAsking((now) => (now === answered ? undefined : now));
    if (worked && close) onClose();
  };

  if (order) return <OrderDialog order={table.orders.find(({ id }) => id === order.id) ?? order} onClose={() => setOrder(undefined)} />;
  if (asking === "clear") {
    return (
      <Confirm title={t("Clear {table}?", { table: name })} yes={t("Clear table")} danger={false} busy={busy} onClose={() => setAsking(undefined)}
        onYes={() => void act(() => ask("POST", `/tables/${table.id}/clear`), t("{table} is free", { table: name }), true)}>
        <p>{t("Do this when the guests have paid and left. The next guests start with an empty basket. The orders stay in the list of all orders.")}</p>
      </Confirm>
    );
  }
  if (asking === "code") {
    return (
      <Confirm title={t("Make a new code for {table}?", { table: name })} yes={t("Make new code")} busy={busy} onClose={() => setAsking(undefined)}
        onYes={() => void act(() => ask("POST", `/tables/${table.id}/code`), t("New code made. Print a new card for this table."))}>
        <p>{t("The card on the table stops working at once. You need to print a new one.")}</p>
      </Confirm>
    );
  }
  if (asking === "remove") {
    return (
      <Confirm title={t("Delete {table}?", { table: name })} yes={t("Delete table")} busy={busy} onClose={() => setAsking(undefined)}
        onYes={() => void act(() => ask("DELETE", `/tables/${table.id}`), t("{table} deleted", { table: name }), true)}>
        <p>{t("Its QR code stops working for good. Earlier orders from this table are kept.")}</p>
      </Confirm>
    );
  }

  return (
    <Dialog title={name} onClose={onClose} shape="side">
      {isUsed(table) ? (
        <section className={styles.now}>
          <p className={styles.soft}>{[table.guests === 1 ? t("1 phone") : t("{n} phones", { n: table.guests }), table.choosing > 0 && t("{n} dishes in the basket, not ordered yet", { n: table.choosing })].filter(Boolean).join(", ")}</p>
          {table.orders.length > 0 && (
            <ul className={styles.orders}>
              {table.orders.map((each) => (
                <li key={each.id}>
                  <button type="button" onClick={() => setOrder(each)}>
                    <span>{t("Order {n}", { n: each.number })}<small>{time(each.placedAt)}</small></span>
                    <Status status={each.status} /><span className={styles.amount}>{money(each.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {table.orders.length > 0 && <p className={styles.toPay}><span>{t("To pay")}</span><span>{money(table.bill.total)}</span></p>}
          <Button kind="main" onClick={() => setAsking("clear")}>{t("Paid, clear table")}</Button>
        </section>
      ) : <p className={styles.soft}>{t("Nobody is using this table.")}</p>}

      {can("tables") && (
        <>
          <section className={styles.part}>
            <h3>{t("QR code")}</h3>
            <div className={styles.codeRow}>
              {code && <img src={code} alt={t("QR code for {table}", { table: name })} className={styles.code} data-off={table.disabled || undefined} />}
              <div>
                <Button small onClick={() => void downloadPng(table.label, link)}>{t("Download picture (PNG)")}</Button>
                <Button small onClick={() => void downloadSvg(table.label, link)}>{t("Download for a print shop (SVG)")}</Button>
                <Button small kind="quiet" onClick={() => setAsking("code")}>{t("Make a new code")}</Button>
              </div>
            </div>
            <Switch
              label={t("QR code works")} hint={table.disabled ? t("Whoever scans it is asked to talk to the staff.") : t("Guests can scan it and order.")} on={!table.disabled} disabled={busy}
              onChange={(works) => void act(() => ask("PATCH", `/tables/${table.id}`, { disabled: !works }), works ? t("{table} can order again", { table: name }) : t("The QR code of {table} is off", { table: name }))}
            />
          </section>
          <form className={styles.part} onSubmit={(event) => {
            event.preventDefault();
            void act(() => ask("PATCH", `/tables/${table.id}`, { label: label.trim() }), t("Table renamed"));
          }}>
            <div className={styles.rename}>
              <Input label={t("Number or name")} hint={t("The QR code stays the same.")} value={label} onValue={setLabel} maxLength={20} required />
              <Button type="submit" disabled={label.trim() === table.label || !label.trim()} busy={busy}>{t("Save")}</Button>
            </div>
          </form>
          <div className={styles.part}><Button kind="danger" onClick={() => setAsking("remove")}>{t("Delete table")}</Button></div>
        </>
      )}
    </Dialog>
  );
}

/** "11" for one table, "11-20" for ten, or names like "Terrace 1, Bar". */
export function labelsFrom(text: string): string[] {
  return text.split(",").map((part) => part.trim()).filter(Boolean).flatMap((part) => {
    const range = /^(\D*?)(\d+)\s*[-–]\s*(\d+)$/.exec(part);
    if (!range) return [part];
    const [from, to] = [Number(range[2]), Number(range[3])];
    if (to < from || to - from > 99) return [part];
    return Array.from({ length: to - from + 1 }, (_, index) => `${range[1]}${from + index}`);
  });
}

function AddTables({ tables, onClose }: { tables: StaffTable[]; onClose: () => void }) {
  const t = useT();
  const { run } = useStaff();
  const next = Math.max(0, ...tables.map(({ label }) => Number(label) || 0)) + 1;
  const [text, setText] = useState(String(next));
  const [busy, setBusy] = useState(false);
  const labels = labelsFrom(text);
  const twice = labels.find((label, index) => labels.indexOf(label) !== index || tables.some((table) => table.label === label));
  const long = labels.find((label) => label.length > 20);
  return (
    <Dialog title={t("Add tables")} onClose={onClose} shape="side">
      <form className={styles.add} onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const added = await run(() => ask("POST", "/tables", { labels }), labels.length === 1 ? t("Table added. Its QR code is ready.") : t("{n} tables added. Their QR codes are ready.", { n: labels.length }));
        setBusy(false);
        if (added) onClose();
      }}>
        <Input
          label={t("Numbers or names")} value={text} onValue={setText} required
          hint={t("For example: {one}, or {many} for several, or names like Terrace 1, Bar.", { one: next, many: `${next}-${next + 9}` })}
          error={twice ? t("There is already a table {table}.", { table: twice }) : long ? t("Names can have up to 20 letters.") : undefined}
        />
        <Button kind="main" type="submit" busy={busy} disabled={!labels.length || labels.length > 100 || Boolean(twice || long)}>
          {labels.length === 1 ? t("Add 1 table") : t("Add {n} tables", { n: labels.length })}
        </Button>
      </form>
    </Dialog>
  );
}

function PrintCards({ tables, onClose }: { tables: StaffTable[]; onClose: () => void }) {
  const t = useT();
  const { s } = useI18n();
  const { me: { restaurant } } = useStaff();
  const { sheet } = usePrint();
  const [chosen, setChosen] = useState(() => tables.map(({ id }) => id));
  const every = chosen.length === tables.length;
  return (
    <Dialog title={t("Print QR cards")} onClose={onClose} shape="side">
      <p className={styles.soft}>{t("Four cards fit on an A4 page. Cut along the thin lines. To keep them as a file, choose “Save as PDF” in the print window.")}</p>
      <div className={styles.choose}>
        <label className={styles.every}><input type="checkbox" checked={every} onChange={() => setChosen(every ? [] : tables.map(({ id }) => id))} />{t("All tables")}</label>
        <div>
          {tables.map((table) => (
            <label key={table.id}>
              <input type="checkbox" checked={chosen.includes(table.id)} onChange={(event) => setChosen(event.target.checked ? [...chosen, table.id] : chosen.filter((id) => id !== table.id))} />
              {s.table(table.label)}
            </label>
          ))}
        </div>
      </div>
      <Button
        kind="main" className={styles.wide} disabled={!chosen.length}
        onClick={async () => {
          const cards = await Promise.all(tables.filter(({ id }) => chosen.includes(id)).map(async (table) => ({ table, code: await codeAsImage(linkFor(restaurant, table.token)) })));
          await sheet(<Cards restaurant={restaurant} tables={cards} />, 210, 297);
        }}
      >
        <Icon name="print" size={20} />{chosen.length === 1 ? t("Print 1 card") : t("Print {n} cards", { n: chosen.length })}
      </Button>
    </Dialog>
  );
}
