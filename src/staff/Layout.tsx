import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router";
import { MIN_PASSWORD, type Permission } from "../../shared/staff.ts";
import { LANGUAGES } from "../../shared/types.ts";
import { Dialog } from "../components/Dialog.tsx";
import { Icon } from "../components/icons.tsx";
import { LanguagePicker } from "../components/LanguagePicker.tsx";
import { useI18n } from "../i18n/index.tsx";
import { Alarm } from "./Alarm.tsx";
import { ask } from "./api.ts";
import styles from "./Layout.module.css";
import { DishPage } from "./pages/DishPage.tsx";
import { MenuPage } from "./pages/MenuPage.tsx";
import { OptionsPage } from "./pages/OptionsPage.tsx";
import { OrdersPage } from "./pages/OrdersPage.tsx";
import { OverviewPage } from "./pages/OverviewPage.tsx";
import { SalesPage } from "./pages/SalesPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { TablesPage } from "./pages/TablesPage.tsx";
import { TeamPage } from "./pages/TeamPage.tsx";
import { Button, Empty, Input } from "./parts/ui.tsx";
import { PrintProvider } from "./parts/Ticket.tsx";
import { useStaff } from "./state.tsx";
import { useT } from "./text.ts";

type Place = { to: string; name: string; icon: Parameters<typeof Icon>[0]["name"]; needs: Permission[] };

function usePlaces() {
  const t = useT();
  const { can } = useStaff();
  return useMemo(() => {
    const all: Place[] = [
      { to: "/staff", name: t("Overview"), icon: "overview", needs: ["sales"] },
      { to: "/staff/orders", name: t("Orders"), icon: "orders", needs: ["orders"] },
      { to: "/staff/tables", name: t("Tables"), icon: "tables", needs: ["tables", "orders"] },
      { to: "/staff/menu", name: t("Menu"), icon: "menu", needs: ["menu", "orders"] },
      { to: "/staff/sales", name: t("Sales"), icon: "sales", needs: ["sales"] },
      { to: "/staff/team", name: t("Staff"), icon: "staff", needs: ["staff"] },
      { to: "/staff/settings", name: t("Settings"), icon: "settings", needs: ["settings"] },
    ];
    return all.filter(({ needs }) => can(...needs));
  }, [t, can]);
}

const ON_PHONE = 4;

export function Layout() {
  const t = useT();
  const { offer } = useI18n();
  const { me: { account, restaurant }, orders, live, message, can } = useStaff();
  const places = usePlaces();
  const { pathname } = useLocation();
  const [sheet, setSheet] = useState<"account" | "more">();
  const pending = orders?.filter(({ status }) => status === "pending").length ?? 0;

  // Dish names without a translation show in the restaurant's own language. The staff may read any of the three.
  useEffect(() => offer([...LANGUAGES], restaurant.defaultLanguage), [offer, restaurant.defaultLanguage]);
  useEffect(() => setSheet(undefined), [pathname]);
  useEffect(() => {
    const here = places.findLast(({ to }) => pathname === to || pathname.startsWith(`${to}/`))?.name;
    document.title = `${pending ? `(${pending}) ` : ""}${here ?? t("Staff")}, ${restaurant.name}`;
    window.scrollTo(0, 0);
  }, [pathname, places, pending, restaurant.name, t]);

  const link = ({ to, name, icon }: Place) => (
    <NavLink key={to} to={to} end={to === "/staff"} className={styles.link}>
      <span className={styles.icon}><Icon name={icon} size={22} />{to === "/staff/orders" && pending > 0 && <span className={styles.badge}>{pending}</span>}</span>
      <span>{name}{to === "/staff/orders" && pending > 0 && <span className="unseen">, {t("{n} pending", { n: pending })}</span>}</span>
    </NavLink>
  );

  return (
    <PrintProvider>
      <div className={styles.layout}>
        <nav className={styles.nav} aria-label={t("Staff pages")}>
          <Link to={places[0]?.to ?? "/staff"} className={styles.logo}><img src={restaurant.logo} alt={restaurant.name} /></Link>
          <div className={styles.links}>{places.map((place, index) => <span key={place.to} data-extra={index >= ON_PHONE || undefined}>{link(place)}</span>)}</div>
          {places.length > ON_PHONE && (
            <button type="button" className={`${styles.link} ${styles.moreButton}`} aria-current={places.slice(ON_PHONE).some(({ to }) => pathname.startsWith(to)) ? "page" : undefined} onClick={() => setSheet("more")}>
              <span className={styles.icon}><Icon name="more" size={22} /></span><span>{t("More")}</span>
            </button>
          )}
          <button type="button" className={`${styles.link} ${styles.account}`} onClick={() => setSheet("account")}>
            <span className={styles.icon}><Icon name="person" size={22} /></span><span className={styles.name}>{account.name}</span>
          </button>
        </nav>

        <div className={styles.content}>
          <div role="status">{!live && <p className={styles.offline}>{t("No connection. New orders will show as soon as it is back.")}</p>}</div>
          {can("orders") && <Alarm />}
          <Routes>
            {places.some(({ to }) => to === "/staff") && <Route index element={<OverviewPage />} />}
            {can("orders") && <Route path="orders" element={<OrdersPage />} />}
            {can("orders", "tables") && <Route path="tables" element={<TablesPage />} />}
            {can("menu", "orders") && <Route path="menu" element={<MenuPage />} />}
            {can("menu") && <Route path="menu/dish/:id" element={<DishPage />} />}
            {can("menu") && <Route path="menu/options/:id" element={<OptionsPage />} />}
            {can("sales") && <Route path="sales" element={<SalesPage />} />}
            {can("staff") && <Route path="team" element={<TeamPage />} />}
            {can("settings") && <Route path="settings" element={<SettingsPage />} />}
            <Route path="*" element={places[0] ? <Navigate to={places[0].to} replace /> : <Empty title={t("Nothing here for you yet. Ask the owner what you may do.")} />} />
          </Routes>
        </div>
      </div>

      <div className={styles.messages} role="status">
        {message && <p key={message.id} data-failed={message.failed || undefined}>{message.text}</p>}
      </div>

      {sheet === "more" && (
        <Dialog title={t("More")} onClose={() => setSheet(undefined)}>
          <div className={styles.more}>
            {places.slice(ON_PHONE).map(link)}
            <button type="button" className={styles.link} onClick={() => setSheet("account")}><span className={styles.icon}><Icon name="person" size={22} /></span><span>{account.name}</span></button>
          </div>
        </Dialog>
      )}
      {sheet === "account" && <AccountSheet onClose={() => setSheet(undefined)} />}
    </PrintProvider>
  );
}

function AccountSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { me: { account }, signOut, run } = useStaff();
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={account.name} onClose={onClose} shape="side">
      <p className={styles.login}>{account.login}</p>
      <h3 className={styles.sub}>{t("Language on this screen")}</h3>
      <LanguagePicker languages={[...LANGUAGES]} />
      {changing ? (
        <form className={styles.password} onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          if (await run(() => ask("POST", "/password", { current, next }), t("Password changed. Other devices have to sign in again."))) onClose();
          setBusy(false);
        }}>
          <Input label={t("Current password")} type="password" autoComplete="current-password" value={current} onValue={setCurrent} required />
          <Input label={t("New password")} type="password" autoComplete="new-password" minLength={MIN_PASSWORD} value={next} onValue={setNext} required hint={t("At least {n} characters.", { n: MIN_PASSWORD })} />
          <Button kind="main" type="submit" busy={busy}>{t("Change password")}</Button>
        </form>
      ) : (
        <div className={styles.password}>
          <Button onClick={() => setChanging(true)}>{t("Change password")}</Button>
          <Button onClick={signOut}>{t("Sign out")}</Button>
        </div>
      )}
    </Dialog>
  );
}
