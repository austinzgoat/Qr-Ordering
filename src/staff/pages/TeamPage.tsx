import { type FormEvent, useState } from "react";
import { type Account, type Activity, MIN_PASSWORD, type Permission, PERMISSIONS, type Role, ROLES, USUAL_PERMISSIONS } from "../../../shared/staff.ts";
import { Dialog } from "../../components/Dialog.tsx";
import { Icon } from "../../components/icons.tsx";
import { useMoney } from "../../i18n/index.tsx";
import { ACTIVITY } from "../activity.ts";
import { ask } from "../api.ts";
import { useReasonNames, useTimes } from "../parts/order.tsx";
import { Button, Confirm, Empty, Failed, Input, Page, Segments, Select, Switch } from "../parts/ui.tsx";
import { useData, useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./TeamPage.module.css";

function useRoleNames(): Record<Role, string> {
  const t = useT();
  return { owner: t("Owner"), manager: t("Manager"), waiter: t("Waiter"), kitchen: t("Kitchen") };
}

function usePermissionNames(): Record<Permission, [name: string, hint: string]> {
  const t = useT();
  return {
    orders: [t("Orders"), t("See, accept, reject and print orders, and mark dishes as sold out")],
    tables: [t("Tables"), t("Add and delete tables, and manage QR codes")],
    menu: [t("Menu"), t("Change dishes, prices, pictures and options")],
    sales: [t("Sales"), t("See the overview, sales and reviews")],
    staff: [t("Staff"), t("Add people and see what everyone did")],
    settings: [t("Settings"), t("Change the restaurant's details, hours, tax and more")],
  };
}

export function TeamPage() {
  const t = useT();
  const [view, setView] = useState<"people" | "activity">("people");
  const [adding, setAdding] = useState(false);
  const { data, failed, load } = useData<{ team: Account[] }>("/team", ["team"]);
  if (failed) return <Failed onRetry={() => void load()} />;
  if (!data) return null;
  return (
    <Page narrow title={t("Staff")} actions={<Button kind="main" onClick={() => setAdding(true)}><Icon name="plus" size={20} />{t("Add someone")}</Button>}>
      <div className={styles.views}><Segments label={t("Show")} value={view} onValue={setView} options={[["people", t("People")], ["activity", t("Activity")]]} /></div>
      {view === "people" ? <People team={data.team} /> : <ActivityList team={data.team} />}
      {adding && <PersonDialog onClose={() => setAdding(false)} />}
    </Page>
  );
}

function People({ team }: { team: Account[] }) {
  const t = useT();
  const roles = useRoleNames();
  const names = usePermissionNames();
  const { me: { account: mine } } = useStaff();
  const { date, time } = useTimes();
  const [opened, setOpened] = useState<string>();
  const shown = team.find(({ id }) => id === opened);
  return (
    <>
      <ul className={styles.people}>
        {team.map((person) => (
          <li key={person.id}>
            <button type="button" onClick={() => setOpened(person.id)} data-off={!person.active || undefined}>
              <span className={styles.who}><strong>{person.name}{person.id === mine.id && ` (${t("you")})`}</strong><small>{person.login}</small></span>
              <span className={styles.role}>{roles[person.role]}<small>{person.role === "owner" ? t("Everything") : person.permissions.map((key) => names[key][0]).join(", ") || t("Nothing yet")}</small></span>
              <span className={styles.seen}>{!person.active ? <b>{t("Switched off")}</b> : person.invited ? t("Invited, not joined yet") : person.lastSeenAt ? `${date(person.lastSeenAt)}, ${time(person.lastSeenAt)}` : t("Never signed in")}</span>
            </button>
          </li>
        ))}
      </ul>
      {shown && <PersonDialog person={shown} onClose={() => setOpened(undefined)} />}
    </>
  );
}

function PersonDialog({ person, onClose }: { person?: Account; onClose: () => void }) {
  const t = useT();
  const roles = useRoleNames();
  const names = usePermissionNames();
  const { run, me: { account: mine } } = useStaff();
  const [name, setName] = useState(person?.name ?? "");
  const [login, setLogin] = useState(person?.login ?? "");
  const [role, setRole] = useState<Role>(person?.role ?? "waiter");
  const [permissions, setPermissions] = useState<Permission[]>(person?.permissions ?? USUAL_PERMISSIONS.waiter);
  const [way, setWay] = useState<"link" | "password">("link");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string>();
  const [removing, setRemoving] = useState(false);
  const isMe = person?.id === mine.id;
  // Nobody can give away more than they have themselves, and only an owner can change an owner.
  const locked = mine.role !== "owner" && person?.role === "owner";
  const giveable = ROLES.filter((key) => mine.role === "owner" || key !== "owner");

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const details = { name, login, role, permissions: role === "owner" ? [...PERMISSIONS] : permissions };
    if (person) {
      const saved = await run(() => ask("PATCH", `/team/${person.id}`, isMe ? { name, login } : details), t("Saved"));
      if (saved) onClose();
    } else {
      const added = await run(() => ask<{ link?: string }>("POST", "/team", { ...details, ...(way === "password" && { password }) }), way === "password" ? t("{name} can sign in now", { name }) : undefined);
      if (added?.link) setLink(added.link);
      else if (added) onClose();
    }
    setBusy(false);
  };

  if (link) return <LinkDialog name={name} link={link} onClose={onClose} />;
  if (removing && person) {
    return (
      <Confirm title={t("Remove {name}?", { name: person.name })} yes={t("Remove")} onClose={() => setRemoving(false)} onYes={async () => {
        if (await run(() => ask("DELETE", `/team/${person.id}`), t("{name} removed", { name: person.name }))) onClose();
        else setRemoving(false);
      }}>
        <p>{t("They are signed out everywhere at once. What they did stays in the activity list.")}</p>
      </Confirm>
    );
  }

  return (
    <Dialog title={person?.name ?? t("Add someone")} onClose={onClose} shape="side">
      <form className={styles.form} onSubmit={(event) => void save(event)}>
        <fieldset disabled={locked}>
          <Input label={t("Name")} value={name} onValue={setName} maxLength={80} required />
          <Input label={t("Email or username")} hint={t("They sign in with this.")} value={login} onValue={setLogin} autoCapitalize="none" spellCheck={false} minLength={3} maxLength={120} pattern="\S+" required />
          {isMe ? <p className={styles.soft}>{t("You can't change your own role. Another owner can.")}</p> : (
            <>
              <Select label={t("Role")} value={role} onValue={(next) => { setRole(next as Role); setPermissions(USUAL_PERMISSIONS[next as Role].filter((key) => mine.permissions.includes(key))); }} options={giveable.map((key) => [key, roles[key]] as const)} />
              {role === "owner" ? <p className={styles.soft}>{t("An owner can do everything, also change other owners.")}</p> : (
                <div className={styles.permissions}>
                  <h3>{t("May use")}</h3>
                  {PERMISSIONS.map((key) => (
                    <Switch
                      key={key} label={names[key][0]} hint={names[key][1]} on={permissions.includes(key)} disabled={locked || !mine.permissions.includes(key)}
                      onChange={(on) => setPermissions(on ? [...permissions, key] : permissions.filter((other) => other !== key))}
                    />
                  ))}
                </div>
              )}
            </>
          )}
          {!person && (
            <div className={styles.way}>
              <h3>{t("How do they get in?")}</h3>
              <Segments label={t("How do they get in?")} value={way} onValue={setWay} options={[["link", t("Invite with a link")], ["password", t("Set a password")]]} />
              {way === "link" ? <p className={styles.soft}>{t("You get a link to send them by message. They choose their own password.")}</p>
                : <Input label={t("Password")} type="text" autoComplete="off" hint={t("At least {n} characters. They can change it after signing in.", { n: MIN_PASSWORD })} minLength={MIN_PASSWORD} maxLength={200} value={password} onValue={setPassword} required />}
            </div>
          )}
          <Button kind="main" type="submit" busy={busy}>{person ? t("Save") : way === "link" ? t("Make the link") : t("Create account")}</Button>
        </fieldset>
      </form>
      {person && !isMe && !locked && (
        <div className={styles.account}>
          <Switch
            label={t("Account is active")} hint={person.active ? t("Switch it off when someone is away or has left. They are signed out at once.") : t("They can't sign in now.")} on={person.active}
            onChange={(active) => void run(() => ask("PATCH", `/team/${person.id}`, { active }), active ? t("{name} can sign in again", { name: person.name }) : t("{name} can't sign in any more", { name: person.name }))}
          />
          {person.active && (
            <Button onClick={async () => {
              const made = await run(() => ask<{ link: string }>("POST", `/team/${person.id}/link`));
              if (made) setLink(made.link);
            }}>{person.invited ? t("New invitation link") : t("Link for a new password")}</Button>
          )}
          <Button kind="danger" onClick={() => setRemoving(true)}>{t("Remove from staff")}</Button>
        </div>
      )}
    </Dialog>
  );
}

function LinkDialog({ name, link, onClose }: { name: string; link: string; onClose: () => void }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const address = `${location.origin}/staff/welcome/${link}`;
  return (
    <Dialog title={t("Link for {name}", { name })} onClose={onClose} shape="side">
      <p className={styles.soft}>{t("Send this to {name} only. It works once, for 7 days, and lets them choose a password.", { name })}</p>
      <p className={styles.link}>{address}</p>
      <div className={styles.share}>
        <Button kind="main" onClick={() => void navigator.clipboard.writeText(address).then(() => setCopied(true)).catch(() => undefined)}>{copied ? t("Copied") : t("Copy link")}</Button>
        {"share" in navigator && <Button onClick={() => void navigator.share({ url: address }).catch(() => undefined)}>{t("Send")}</Button>}
        <Button onClick={onClose}>{t("Done")}</Button>
      </div>
    </Dialog>
  );
}

function useActivityText() {
  const t = useT();
  const roles = useRoleNames();
  const reasons = useReasonNames();
  const money = useMoney(useStaff().me.restaurant.currency);
  return ({ what, details }: Activity): string => {
    const d = { ...details } as Record<string, string | number>;
    for (const key of ["price", "from", "to"]) if (typeof d[key] === "number") d[key] = money(d[key]);
    if (typeof d.role === "string") d.role = roles[d.role as Role];
    if (typeof d.reason === "string") d.reason = reasons[d.reason as keyof typeof reasons] ?? d.reason;
    return t(ACTIVITY[what] ?? what, d);
  };
}

function ActivityList({ team }: { team: Account[] }) {
  const t = useT();
  const { run } = useStaff();
  const { date, time } = useTimes();
  const say = useActivityText();
  const [who, setWho] = useState("");
  const query = who ? `who=${encodeURIComponent(who)}` : "";
  const { data, load, failed } = useData<{ activity: Activity[]; more: boolean }>(`/activity?${query}`, ["orders", "tables", "restaurant", "team", "records"]);
  const [older, setOlder] = useState<{ query: string; activity: Activity[]; more: boolean }>();
  if (failed) return <Failed onRetry={() => void load()} />;
  if (!data) return null;
  const extra = older?.query === query ? older : undefined;
  const list = [...data.activity, ...(extra?.activity ?? []).filter(({ id }) => !data.activity.some((other) => other.id === id))];
  let day = "";
  return (
    <div className={styles.activity}>
      <div className={styles.filter}><Select label={t("Person")} value={who} onValue={setWho} options={[["", t("Everyone")], ...team.map(({ name }) => [name, name] as const)]} /></div>
      {!list.length && <Empty title={t("Nothing here yet.")} />}
      <ul>
        {list.map((entry) => {
          const today = date(entry.at);
          const first = today !== day;
          day = today;
          return (
            <li key={entry.id}>
              {first && <h2>{today}</h2>}
              <p><span className={styles.time}>{time(entry.at)}</span><strong>{entry.who}</strong><span>{say(entry)}</span></p>
            </li>
          );
        })}
      </ul>
      {(extra ? extra.more : data.more) && (
        <Button onClick={async () => {
          const next = await run(() => ask<{ activity: Activity[]; more: boolean }>("GET", `/activity?${query}&before=${list.at(-1)!.id}`));
          if (next) setOlder({ query, activity: [...(extra?.activity ?? []), ...next.activity], more: next.more });
        }}>{t("Show earlier")}</Button>
      )}
    </div>
  );
}
