import { useState } from "react";
import { plusDays } from "../../../shared/days.ts";
import { localTime } from "../../../shared/hours.ts";
import type { Period, Sales } from "../../../shared/staff.ts";
import { Icon } from "../../components/icons.tsx";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { Columns, Compared, Dishes, Figure, Figures, Shares } from "../parts/figures.tsx";
import { Button, Failed, Page, Segments } from "../parts/ui.tsx";
import { useData, useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import { useDayNames } from "./OverviewPage.tsx";
import styles from "./SalesPage.module.css";

const FEW = 6;

/** The same day in another month, or that month's last day when it is shorter. */
function plusMonths(date: string, months: number): string {
  const [year, month] = date.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
}

export function SalesPage() {
  const t = useT();
  const { tr } = useI18n();
  const { me: { restaurant } } = useStaff();
  const money = useMoney(restaurant.currency);
  const names = useDayNames();
  const today = localTime(Date.now(), restaurant.timeZone).date;
  const [period, setPeriod] = useState<Period>("day");
  const [date, setDate] = useState(today);
  const [all, setAll] = useState(false);
  const { data, old, failed, load } = useData<Sales>(`/sales?period=${period}&date=${date}`, ["orders", "records", "restaurant"]);

  const step = (by: number) => {
    const next = period === "day" ? plusDays(date, by) : period === "week" ? plusDays(date, by * 7) : plusMonths(date, by);
    setDate(next > today ? today : next);
  };
  const isNow = data ? data.to >= today : true;
  const title = !data ? "" : data.period === "day" ? (data.from === today ? t("Today") : names.full(data.from))
    : data.period === "week" ? `${names.short(data.from)} – ${names.short(data.to)}` : names.month(data.from);
  const than = data?.running ? { day: t("yesterday at this time"), week: t("last week up to now"), month: t("last month up to now") }[data.period]
    : { day: t("the day before"), week: t("the week before"), month: t("the month before") }[data?.period ?? period];

  return (
    <Page
      title={t("Sales")}
      actions={<Segments label={t("Period")} value={period} onValue={setPeriod} options={[["day", t("Day")], ["week", t("Week")], ["month", t("Month")]]} />}
    >
      {failed && <Failed onRetry={() => void load()} />}
      {data && (
        <div className={styles.sales} data-old={old || undefined}>
          <div className={styles.when}>
            <Button small aria-label={t("Earlier")} onClick={() => step(-1)}><Icon name="backward" size={20} /></Button>
            <h2>{title}</h2>
            <Button small aria-label={t("Later")} disabled={isNow} onClick={() => step(1)}><Icon name="forward" size={20} /></Button>
            {!isNow && <Button small kind="quiet" onClick={() => setDate(today)}>{t("Back to now")}</Button>}
            <label className={styles.date}><span>{t("Go to a date")}</span><input type="date" value={date} max={today} onChange={(event) => event.target.value && setDate(event.target.value)} /></label>
          </div>

          <Figures>
            <Figure label={t("Sales")} value={money(data.revenue)} big><Compared now={data.revenue} before={data.before.revenue} than={than} /></Figure>
            <Figure label={t("Completed orders")} value={data.completed}><Compared brief now={data.completed} before={data.before.completed} than={than} /></Figure>
            <Figure label={t("Average order")} value={money(data.average)}><Compared brief now={data.average} before={data.before.average} than={than} /></Figure>
            <Figure label={t("Rejected orders")} value={data.rejected.orders}>{data.rejected.dishes > 0 && <p className={styles.small}>{data.rejected.dishes === 1 ? t("and 1 single dish") : t("and {n} single dishes", { n: data.rejected.dishes })}</p>}</Figure>
          </Figures>

          <Columns
            title={{ day: t("Sales by hour"), week: t("Sales by day"), month: t("Sales by day") }[data.period]} head={data.period === "day" ? t("Hour") : t("Day")}
            columns={data.parts.map((part, index) => {
              const isHour = data.period === "day";
              const day = Number(part.at.slice(8));
              return {
                key: part.at, revenue: part.revenue, orders: part.orders, strong: true,
                name: isHour ? `${part.at}:00 – ${part.at}:59` : names.full(part.at),
                mark: isHour ? (data.parts.length <= 13 || index % 3 === 0 ? part.at : "") : data.period === "week" ? names.weekday(part.at) : (day - 1) % 5 === 0 ? String(day) : "",
              };
            })}
          />

          <div className={styles.lists}>
            <section>
              <header><h2>{t("Dishes")}</h2>{data.dishes.length > FEW * 2 && <Button small kind="quiet" onClick={() => setAll(!all)}>{all ? t("Show fewer") : t("Show all {n}", { n: data.dishes.length })}</Button>}</header>
              {all || data.dishes.length <= FEW * 2 ? <Dishes dishes={data.dishes} most={data.dishes[0]?.quantity ?? 0} revenue /> : (
                <>
                  <h3>{t("Most popular")}</h3>
                  <Dishes dishes={data.dishes.slice(0, FEW)} most={data.dishes[0]!.quantity} revenue />
                  <h3>{t("Least popular")}</h3>
                  <Dishes dishes={data.dishes.slice(-FEW).reverse()} most={data.dishes[0]!.quantity} revenue />
                </>
              )}
            </section>
            <section>
              <header><h2>{t("By category")}</h2></header>
              {data.categories.length ? <Shares rows={data.categories} total={data.categories.reduce((sum, category) => sum + category.revenue, 0)} /> : <p className={styles.small}>{t("Nothing sold in this time.")}</p>}
              {(data.service > 0 || data.tax > 0) && (
                <dl className={styles.added}>
                  {data.service > 0 && <div><dt>{t("Service charge")}</dt><dd>{money(data.service)}</dd></div>}
                  {data.tax > 0 && <div><dt>{t("Tax")}</dt><dd>{money(data.tax)}</dd></div>}
                </dl>
              )}
            </section>
          </div>
          <p className="unseen" role="status">{old ? "" : `${title}, ${money(data.revenue)}${data.dishes[0] ? `, ${tr(data.dishes[0].name)}` : ""}`}</p>
        </div>
      )}
    </Page>
  );
}
