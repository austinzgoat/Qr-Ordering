import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import styles from "./Alarm.module.css";
import { Icon } from "../components/icons.tsx";
import { Button } from "./parts/ui.tsx";
import { allowSound, canRing, ring } from "./sound.ts";
import { useStaff } from "./state.tsx";
import { useT } from "./text.ts";

const AGAIN_MS = 30_000;

/** Makes sure nobody misses an order: a bell, again until someone answers, and a message when another page is in front. */
export function Alarm() {
  const t = useT();
  const { me: { settings: { notifications } }, orders, on } = useStaff();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [silent, setSilent] = useState(false);
  const pending = orders?.filter(({ status }) => status === "pending").length ?? 0;
  const go = useRef(navigate);
  go.current = navigate;

  // The first touch anywhere on the page is enough for the browser to allow sound.
  useEffect(() => {
    if (!notifications.sound) return setSilent(false);
    const allow = () => void allowSound().then((allowed) => setSilent(!allowed));
    allow();
    window.addEventListener("pointerdown", allow);
    window.addEventListener("keydown", allow);
    return () => {
      window.removeEventListener("pointerdown", allow);
      window.removeEventListener("keydown", allow);
    };
  }, [notifications.sound]);

  useEffect(() => on((_topic, order) => {
    if (!order) return;
    if (notifications.sound) ring();
    if (notifications.popup && document.hidden && "Notification" in window && Notification.permission === "granted") {
      const popup = new Notification(t("New order from table {table}", { table: order.table.label }), {
        body: order.lines.map((line) => `${line.quantity}× ${line.name.en}`).join(", "), tag: order.id,
      });
      popup.onclick = () => {
        window.focus();
        void go.current("/staff/orders");
      };
    }
  }), [on, notifications, t]);

  useEffect(() => {
    if (!pending || !notifications.sound || !notifications.repeat) return;
    const timer = setInterval(ring, AGAIN_MS);
    return () => clearInterval(timer);
  }, [pending, notifications.sound, notifications.repeat]);

  // The screen on the counter must not go dark in the middle of service.
  useEffect(() => {
    if (!pathname.startsWith("/staff/orders") || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let left = false;
    const stay = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((given) => (left ? void given.release() : (lock = given))).catch(() => undefined);
    };
    stay();
    document.addEventListener("visibilitychange", stay);
    return () => {
      left = true;
      document.removeEventListener("visibilitychange", stay);
      void lock?.release();
    };
  }, [pathname]);

  if (!silent || !notifications.sound) return null;
  return (
    <div className={styles.silent} role="status">
      <Icon name="sound" size={20} />
      <p>{t("Sound is off until you touch this page once.")}</p>
      <Button small onClick={() => void allowSound().then(() => { ring(); setSilent(!canRing()); })}>{t("Turn on sound")}</Button>
    </div>
  );
}
