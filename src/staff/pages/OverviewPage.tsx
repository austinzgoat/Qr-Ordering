import { useState } from "react";
import { Link } from "react-router";
import type { Overview, StaffOrder, StaffReview } from "../../../shared/staff.ts";
import { Dialog } from "../../components/Dialog.tsx";
import { Icon } from "../../components/icons.tsx";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { Columns, Compared, Dishes, Figure, Figures } from "../parts/figures.tsx";
import { OrderDialog, Status, useTimes } from "../parts/order.tsx";
import { Button, Failed, Page } from "../parts/ui.tsx";
import { useData, useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./OverviewPage.module.css";

/** Dates like "2027-01-31" are days, not moments, so they are written out in UTC. */
export function useDayNames() {
  const { language } = useI18n();
  const locale = language === "en" ? "en-GB" : language;
  const format = (date: string, options: Intl.DateTimeFormatOptions) => new Date(date).toLocaleDateString(locale, { timeZone: "UTC", ...options });
  return {
    weekday: (date: string) => format(date, { weekday: "short" }),
    full: (date: string) => format(date, { weekday: "long", day: "numeric", month: "long" }),
    short: (date: string) => format(date, { day: "numeric", month: "short" }),
    month: (date: string) => format(date, { month: "long", year: "numeric" }),
  };
}

export function OverviewPage() {
  const t = useT();
  const { me: { restaurant }, can } = useStaff();
  const money = useMoney(restaurant.currency);
  const { weekday, full } = useDayNames();
  const { time, date } = useTimes();
  const { data, failed, load } = useData<Overview>("/overview", ["orders", "reviews", "records", "restaurant"]);
  const [opened, setOpened] = useState<StaffOrder>();
  const [reading, setReading] = useState(false);
  if (failed) return <Failed onRetry={() => void load()} />;
  if (!data) return null;
  const { today, yesterdaySoFar: before, days, popular, unpopular, recent, rating } = data;
  const than = t("yesterday at this time");
  const shown = opened && (recent.find(({ id }) => id === opened.id) ?? opened);
  const most = popular[0]?.quantity ?? 0;

  return (
    <Page title={t("Today")} note={full(data.date)}>
      <Figures>
        <Figure label={t("Today's sales")} value={money(today.revenue)} big><Compared now={today.revenue} before={before.revenue} than={than} /></Figure>
        <Figure label={t("Orders today")} value={today.placed}><Compared brief now={today.placed} before={before.placed} than={than} /></Figure>
        <Figure label={t("Average order")} value={money(today.average)}><Compared brief now={today.average} before={before.average} than={than} /></Figure>
        <Figure label={t("Pending orders")} value={<span className={styles.pending} data-some={today.pending > 0 || undefined}>{today.pending}</span>}>
          {can("orders") && today.pending > 0 && <Link to="/staff/orders" className={styles.answer}>{t("Answer now")}</Link>}
        </Figure>
      </Figures>

      <div className={styles.grid}>
        <section>
          <Columns
            title={t("Sales, today and the 7 days before")} head={t("Day")}
            columns={days.map((day, index) => {
              const isToday = index === days.length - 1;
              return { key: day.date, mark: isToday ? t("Today") : weekday(day.date), name: isToday ? t("Today") : full(day.date), revenue: day.revenue, orders: day.orders, strong: isToday };
            })}
          />
        </section>

        <section>
          <header><h2>{t("Recent orders")}</h2>{can("orders") && <Link to="/staff/orders?view=all">{t("All orders")}</Link>}</header>
          {recent.length ? (
            <ul className={styles.recent}>
              {recent.map((order) => (
                <li key={order.id}>
                  <button type="button" onClick={() => setOpened(order)}>
                    <span><strong>{t("Table {table}", { table: order.table.label })}</strong><small>{t("Order {n}", { n: order.number })}, {order.day === data.date ? time(order.placedAt) : date(order.placedAt)}</small></span>
                    <span className={styles.right}>{money(order.total)}<small><Status status={order.status} /></small></span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className={styles.none}>{t("No orders yet.")}</p>}
        </section>

        <section>
          <header><h2>{t("Most popular")}</h2><span>{t("Last 30 days")}</span></header>
          {popular.length ? <Dishes dishes={popular} most={most} /> : <p className={styles.none}>{t("Shows once orders have been accepted.")}</p>}
        </section>

        <section>
          <header><h2>{t("Least popular")}</h2><span>{t("Last 30 days")}</span></header>
          {popular.length ? <Dishes dishes={unpopular} most={most} /> : <p className={styles.none}>{t("Shows once orders have been accepted.")}</p>}
        </section>
      </div>

      {rating.count > 0 && (
        <section className={styles.reviews}>
          <header>
            <h2><Icon name="star" size={20} /> {rating.average.toFixed(1)}</h2>
            <span>{rating.count === 1 ? t("1 review") : t("{n} reviews", { n: rating.count })}</span>
            <Button small onClick={() => setReading(true)}>{t("Read all")}</Button>
          </header>
          <ul>{data.reviews.map((review) => <ReviewText key={review.id} review={review} />)}</ul>
        </section>
      )}
      {shown && <OrderDialog order={shown} onClose={() => setOpened(undefined)} />}
      {reading && <Reviews onClose={() => setReading(false)} />}
    </Page>
  );
}

function ReviewText({ review }: { review: StaffReview }) {
  const t = useT();
  const { date } = useTimes();
  return (
    <li className={styles.review}>
      <p className={styles.stars} role="img" aria-label={t("{n} of 5 stars", { n: review.stars })}>{Array.from({ length: 5 }, (_, index) => <Icon key={index} name="star" size={16} data-on={index < review.stars || undefined} />)}</p>
      {review.text && <p>{review.text}</p>}
      <p className={styles.by}>{[review.name || t("No name"), t("Table {table}", { table: review.table }), date(review.sentAt)].join(", ")}</p>
    </li>
  );
}

function Reviews({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { data } = useData<{ reviews: StaffReview[] }>("/reviews", ["reviews"]);
  return (
    <Dialog title={t("Reviews")} onClose={onClose} shape="side">
      <ul className={styles.all}>{data?.reviews.map((review) => <ReviewText key={review.id} review={review} />)}</ul>
    </Dialog>
  );
}
