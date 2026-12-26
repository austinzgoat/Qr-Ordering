import { useEffect, useMemo } from "react";
import { Outlet, useParams } from "react-router";
import type { ApiFactory } from "../api/types.ts";
import { Announcer } from "../components/Announcer.tsx";
import { Rejections } from "../components/Rejections.tsx";
import { useI18n } from "../i18n/index.tsx";
import { TableProvider, useTableState } from "../state/table.tsx";
import { Message } from "./Message.tsx";
import styles from "./TablePage.module.css";

/** Opens the table from the scanned link and keeps it live for every screen below. */
export function TablePage({ createApi }: { createApi: ApiFactory }) {
  const { restaurant = "", token = "" } = useParams();
  const { s, offer } = useI18n();
  const state = useTableState(useMemo(() => createApi(restaurant, token), [createApi, restaurant, token]));
  const restaurantOpen = state.status === "ready" ? state.table.restaurant : undefined;
  const theme = restaurantOpen?.theme;

  useEffect(() => {
    if (restaurantOpen) offer(restaurantOpen.languages, restaurantOpen.defaultLanguage);
  }, [restaurantOpen, offer]);

  useEffect(() => {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(theme ?? {})) root.style.setProperty(name, value);
    return () => Object.keys(theme ?? {}).forEach((name) => root.style.removeProperty(name));
  }, [theme]);

  if (state.status === "failed") {
    if (state.code === "unknownTable") return <Message title={s.errors.unknownTable}>{s.unknownTableHint}</Message>;
    if (state.code === "tableOff") {
      return <Message title={s.errors.tableOff} action={{ label: s.tryAgain, run: state.retry }}>{s.tableOffHint}</Message>;
    }
    if (state.code === "sessionEnded") {
      return <Message title={s.errors.sessionEnded} action={{ label: s.startAgain, run: state.retry }}>{s.sessionEndedHint}</Message>;
    }
    return <Message title={s.loadFailed} action={{ label: s.tryAgain, run: state.retry }}>{s.errors.offline}</Message>;
  }
  if (state.status === "loading") return <Skeleton />;
  return (
    <TableProvider table={state.table}>
      <Outlet />
      <Announcer />
      <Rejections />
    </TableProvider>
  );
}

function Skeleton() {
  return (
    <div className={styles.skeleton} aria-busy="true">
      <div className={styles.bar} />
      <div className={`column ${styles.blocks}`}>
        {Array.from({ length: 4 }, (_, index) => <span key={index} />)}
      </div>
    </div>
  );
}
