import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { localTime, openingOf } from "../../../shared/hours.ts";
import type { StaffSettings } from "../../../shared/staff.ts";
import { type Language, LANGUAGES, type Restaurant, type Week } from "../../../shared/types.ts";
import { strings } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { Button, Checks, Confirm, Field, Input, Page, Segments, Select, Switch } from "../parts/ui.tsx";
import { uploadLogo } from "../picture.ts";
import { allowSound, ring } from "../sound.ts";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import { EditSection } from "./DishPage.tsx";
import styles from "./SettingsPage.module.css";

const CURRENCIES = ["VND", "KRW", "USD", "EUR", "GBP", "JPY", "CNY", "THB", "SGD", "MYR", "IDR", "PHP", "TWD", "HKD", "AUD", "NZD", "CAD", "CHF"];

/** A part of the settings with its own save button, so changing one thing never saves another half-finished one. */
function useDraft<Values extends object>(saved: Values) {
  const [draft, setDraft] = useState(saved);
  const now = JSON.stringify(saved);
  const before = useRef(now);
  // Someone else saved this part: show theirs, unless there are changes here.
  useEffect(() => {
    if (now === before.current) return;
    setDraft((mine) => (JSON.stringify(mine) === before.current ? JSON.parse(now) as Values : mine));
    before.current = now;
  }, [now]);
  return { draft, set: (change: Partial<Values>) => setDraft((mine) => ({ ...mine, ...change })), changed: JSON.stringify(draft) !== now, reset: () => setDraft(saved) };
}

function Part({ title, hint, changed, onSave, onReset, children }: { title: string; hint?: string; changed: boolean; onSave: () => Promise<unknown>; onReset: () => void; children: ReactNode }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <form onSubmit={async (event: FormEvent) => {
      event.preventDefault();
      setBusy(true);
      await onSave();
      setBusy(false);
    }}>
      <EditSection title={title} hint={hint}>
        {children}
        {changed && <div className={styles.save}><Button onClick={onReset}>{t("Undo changes")}</Button><Button kind="main" type="submit" busy={busy}>{t("Save")}</Button></div>}
      </EditSection>
    </form>
  );
}

export function SettingsPage() {
  const t = useT();
  const { me: { restaurant, settings, account }, run } = useStaff();
  const save = (change: Partial<Restaurant & StaffSettings>) => run(() => ask("PATCH", "/settings", change), t("Settings saved"));
  return (
    <Page narrow title={t("Settings")}>
      <div>
        <Closing save={save} />
        <Identity save={save} />
        <Hours save={save} />
        <Money save={save} />
        <Languages save={save} />
        <Notifications settings={settings} save={save} />
        <Ticket settings={settings} languages={restaurant.languages} save={save} />
        {account.role === "owner" && <Records />}
      </div>
    </Page>
  );
}

type Save = { save: (change: Partial<Restaurant & StaffSettings>) => Promise<unknown> };

function Closing({ save }: Save) {
  const t = useT();
  const { me: { restaurant } } = useStaff();
  const [asking, setAsking] = useState(false);
  const { closure } = restaurant;
  const [message, setMessage] = useState("");
  const [until, setUntil] = useState("");
  const opening = openingOf(restaurant, Date.now());
  const today = localTime(Date.now(), restaurant.timeZone).date;
  return (
    <EditSection title={t("Taking orders")} hint={t("Close for a holiday or when the kitchen can't keep up. Guests can still look at the menu.")}>
      <div className={styles.state}>
        <p data-open={opening.open || undefined}>{opening.open ? t("Open. Guests can order now.") : closure ? t("Closed by you. Guests can't order.") : t("Closed now, because of the opening hours.")}</p>
        {closure ? (
          <>
            {(closure.message || closure.until) && <p className={styles.soft}>{[closure.message && `“${closure.message}”`, closure.until && t("Opens again on {date}", { date: closure.until })].filter(Boolean).join(" ")}</p>}
            <Button kind="main" onClick={() => void save({ closure: null })}>{t("Open again")}</Button>
          </>
        ) : !asking && <Button onClick={() => setAsking(true)}>{t("Close for now")}</Button>}
      </div>
      {asking && !closure && (
        <form className={styles.close} onSubmit={async (event) => {
          event.preventDefault();
          if (await save({ closure: { message: message.trim(), until: until || null } })) setAsking(false);
        }}>
          <Input label={t("Message for guests (optional)")} hint={t("Shown exactly as you type it.")} value={message} onValue={setMessage} maxLength={200} />
          <Input label={t("First day open again (optional)")} hint={t("Leave it empty to open it yourself.")} type="date" min={today} value={until} onValue={setUntil} />
          <div className={styles.save}><Button onClick={() => setAsking(false)}>{t("Cancel")}</Button><Button kind="danger" type="submit">{t("Close now")}</Button></div>
        </form>
      )}
    </EditSection>
  );
}

function Identity({ save }: Save) {
  const t = useT();
  const { run, me: { restaurant: { name, logo, contact } } } = useStaff();
  const { draft, set, changed, reset } = useDraft({ name, logo, contact });
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const about = (change: Partial<typeof contact>) => set({ contact: { ...draft.contact, ...change } });
  return (
    <Part title={t("Restaurant")} hint={t("Guests see the logo at the top and the address and phone number below the menu.")} changed={changed} onReset={reset} onSave={() => save(draft)}>
      <Input label={t("Name")} value={draft.name} onValue={(value) => set({ name: value })} maxLength={80} required />
      <Field label={t("Logo")} hint={t("A wide logo without a background works best.")}>
        {(id) => (
          <div className={styles.logo}>
            <span><img src={draft.logo} alt={t("Current logo")} /></span>
            <input ref={file} id={id} type="file" accept="image/*" className="unseen" tabIndex={-1} onChange={async (event) => {
              const chosen = event.target.files?.[0];
              event.target.value = "";
              if (!chosen) return;
              setBusy(true);
              const uploaded = await run(() => uploadLogo(chosen));
              setBusy(false);
              if (uploaded) set({ logo: uploaded });
            }} />
            <Button small busy={busy} onClick={() => file.current?.click()}>{busy ? t("Uploading…") : t("Change logo")}</Button>
          </div>
        )}
      </Field>
      <Input label={t("Address")} value={draft.contact.address} onValue={(address) => about({ address })} maxLength={200} autoComplete="off" />
      <div className={styles.pair}>
        <Input label={t("Phone")} type="tel" value={draft.contact.phone} onValue={(phone) => about({ phone })} maxLength={40} autoComplete="off" />
        <Input label={t("Email")} type="email" value={draft.contact.email} onValue={(email) => about({ email })} maxLength={120} autoComplete="off" />
      </div>
    </Part>
  );
}

const WORKDAY = { from: "10:00", to: "22:00" };

function Hours({ save }: Save) {
  const t = useT();
  const { me: { restaurant: { hours } } } = useStaff();
  const { draft, set, changed, reset } = useDraft<{ hours: Week | null }>({ hours });
  const days = [t("Monday"), t("Tuesday"), t("Wednesday"), t("Thursday"), t("Friday"), t("Saturday"), t("Sunday")];
  const change = (index: number, day: Week[number]) => set({ hours: draft.hours!.map((old, at) => (at === index ? day : old)) });
  return (
    <Part title={t("Opening hours")} hint={t("Outside these hours guests can read the menu but not order. A closing time after midnight is fine, for example 18:00 to 01:00.")} changed={changed} onReset={reset} onSave={() => save(draft)}>
      <Switch label={t("Only take orders during opening hours")} hint={draft.hours ? undefined : t("Now guests can order at any time.")} on={draft.hours !== null} onChange={(on) => set({ hours: on ? hours ?? days.map(() => WORKDAY) : null })} />
      {draft.hours && (
        <ul className={styles.week}>
          {draft.hours.map((day, index) => (
            <li key={days[index]}>
              <Switch label={days[index]!} on={day !== null} onChange={(on) => change(index, on ? draft.hours!.find(Boolean) ?? WORKDAY : null)} />
              {day ? (
                <span className={styles.times}>
                  <input type="time" required aria-label={t("{day}, opens at", { day: days[index]! })} value={day.from} onChange={(event) => change(index, { ...day, from: event.target.value })} />
                  <span>{t("to")}</span>
                  <input type="time" required aria-label={t("{day}, closes at", { day: days[index]! })} value={day.to} onChange={(event) => change(index, { ...day, to: event.target.value })} />
                </span>
              ) : <span className={styles.soft}>{t("Closed")}</span>}
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function Money({ save }: Save) {
  const t = useT();
  const { me: { restaurant: { currency, charges, timeZone } } } = useStaff();
  const { draft, set, changed, reset } = useDraft({ currency, charges: { ...charges, service: String(charges.service), tax: String(charges.tax) }, timeZone });
  const zones = useMemo(() => [...new Set([timeZone, ...Intl.supportedValuesOf("timeZone")])], [timeZone]);
  const names = useMemo(() => new Intl.DisplayNames("en", { type: "currency" }), []);
  const add = (change: Partial<typeof draft.charges>) => set({ charges: { ...draft.charges, ...change } });
  return (
    <Part
      title={t("Money and time")} hint={t("Service charge and tax show in the guests' basket and are added to the total. Orders that are already placed don't change.")} changed={changed} onReset={reset}
      onSave={() => save({ currency: draft.currency, timeZone: draft.timeZone, charges: { service: Number(draft.charges.service), tax: Number(draft.charges.tax), taxIncluded: draft.charges.taxIncluded } })}
    >
      <div className={styles.pair}>
        <Input label={t("Service charge, %")} type="number" min={0} max={100} step="any" value={draft.charges.service} onValue={(service) => add({ service })} required />
        <Input label={t("Tax, %")} type="number" min={0} max={100} step="any" value={draft.charges.tax} onValue={(tax) => add({ tax })} required />
      </div>
      <Switch label={t("Menu prices already include tax")} hint={t("Then the tax is shown but not added.")} on={draft.charges.taxIncluded} onChange={(taxIncluded) => add({ taxIncluded })} />
      <div className={styles.pair}>
        <Select label={t("Currency")} value={draft.currency} onValue={(value) => set({ currency: value })} options={[...new Set([currency, ...CURRENCIES])].map((code) => [code, `${code}, ${names.of(code)}`] as const)} />
        <Select label={t("Time zone")} value={draft.timeZone} onValue={(value) => set({ timeZone: value })} options={zones.map((zone) => [zone, zone.replaceAll("_", " ")] as const)} />
      </div>
      {draft.currency !== currency && <p className={styles.warning} role="alert">{t("Prices are not converted. After changing the currency, enter every price on the menu again.")}</p>}
    </Part>
  );
}

function Languages({ save }: Save) {
  const t = useT();
  const { me: { restaurant: { languages, defaultLanguage } } } = useStaff();
  const { draft, set, changed, reset } = useDraft({ languages, defaultLanguage });
  const name = (language: Language) => strings[language].languageName;
  return (
    <Part title={t("Languages")} hint={t("Guests can switch between these. A dish without a translation shows in the main language.")} changed={changed} onReset={reset} onSave={() => save(draft)}>
      <Checks label={t("Guests can choose")} value={draft.languages} options={LANGUAGES.map((language) => [language, name(language)] as const)} onValue={(chosen) => {
        if (!chosen.length) return;
        const ordered = LANGUAGES.filter((language) => chosen.includes(language));
        set({ languages: ordered, defaultLanguage: ordered.includes(draft.defaultLanguage) ? draft.defaultLanguage : ordered[0]! });
      }} />
      <Select label={t("Main language")} value={draft.defaultLanguage} onValue={(value) => set({ defaultLanguage: value as Language })} options={draft.languages.map((language) => [language, name(language)] as const)} />
    </Part>
  );
}

function Notifications({ settings, save }: Save & { settings: StaffSettings }) {
  const t = useT();
  const { draft, set, changed, reset } = useDraft({ ...settings.notifications, lateMinutes: String(settings.notifications.lateMinutes) });
  const [blocked, setBlocked] = useState(false);
  return (
    <Part title={t("New order alerts")} hint={t("These apply to every screen that is signed in and may see orders.")} changed={changed} onReset={reset} onSave={() => save({ notifications: { ...draft, lateMinutes: Number(draft.lateMinutes) } })}>
      <Switch label={t("Sound for every new order")} on={draft.sound} onChange={(sound) => set({ sound })} />
      {draft.sound && <Switch label={t("Repeat every 30 seconds until someone answers")} on={draft.repeat} onChange={(repeat) => set({ repeat })} />}
      {draft.sound && <div><Button small onClick={() => void allowSound().then(ring)}>{t("Play the sound")}</Button></div>}
      <Switch
        label={t("Show a message when another page is open")} hint={blocked ? t("This browser blocks messages from this page. Allow them in the browser's settings.") : t("Each device asks once whether it may.")} on={draft.popup}
        onChange={async (popup) => {
          set({ popup });
          setBlocked(popup && (!("Notification" in window) || (await Notification.requestPermission()) !== "granted"));
        }}
      />
      <Input label={t("Mark an order as late after, minutes")} type="number" min={1} max={120} value={draft.lateMinutes} onValue={(lateMinutes) => set({ lateMinutes })} required />
    </Part>
  );
}

function Ticket({ settings, languages, save }: Save & { settings: StaffSettings; languages: Language[] }) {
  const t = useT();
  const { draft, set, changed, reset } = useDraft(settings.ticket);
  return (
    <Part title={t("Kitchen tickets")} hint={t("For a receipt printer. Any printer that works on this computer or tablet will do.")} changed={changed} onReset={reset} onSave={() => save({ ticket: draft })}>
      <Field label={t("Paper width")}>{() => <div><Segments label={t("Paper width")} value={String(draft.width) as "58" | "80"} onValue={(width) => set({ width: Number(width) as 58 | 80 })} options={[["80", "80 mm"], ["58", "58 mm"]]} /></div>}</Field>
      <Select label={t("Language on the ticket")} value={draft.language} onValue={(language) => set({ language: language as Language })} options={[...new Set([...languages, draft.language])].map((language) => [language, strings[language].languageName] as const)} />
      <Switch label={t("Open the print window as soon as an order is accepted")} on={draft.auto} onChange={(auto) => set({ auto })} />
    </Part>
  );
}

function Records() {
  const t = useT();
  const { run } = useStaff();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <EditSection title={t("Start fresh")} hint={t("For when you have finished testing, before the first real guests.")}>
      <div><Button kind="danger" onClick={() => setAsking(true)}>{t("Delete all orders and reviews")}</Button></div>
      {asking && (
        <Confirm title={t("Delete all orders and reviews?")} yes={t("Delete everything")} busy={busy} onClose={() => setAsking(false)} onYes={async () => {
          setBusy(true);
          await run(() => ask("POST", "/records/clear"), t("All orders and reviews are deleted"));
          setBusy(false);
          setAsking(false);
        }}>
          <p>{t("Every order, all sales figures and all reviews go for good. The menu, tables, QR codes and staff stay.")}</p>
        </Confirm>
      )}
    </EditSection>
  );
}
