import type { StaffTable } from "../../../shared/staff.ts";
import type { Language, Restaurant } from "../../../shared/types.ts";
import { strings } from "../../i18n/index.tsx";
import styles from "./Cards.module.css";

const SCAN: Record<Language, string> = { en: "Scan to order", vi: "Quét mã để gọi món", ko: "스캔하고 주문하세요" };
const ON_A_PAGE = 4;

/** The cards that stand on the tables, four on an A4 page. The thin outline is the line to cut along. */
export function Cards({ restaurant, tables }: { restaurant: Restaurant; tables: { table: StaffTable; code: string }[] }) {
  const { defaultLanguage, languages, logo, name } = restaurant;
  const ordered = [defaultLanguage, ...languages.filter((language) => language !== defaultLanguage)];
  const pages = Array.from({ length: Math.ceil(tables.length / ON_A_PAGE) }, (_, index) => tables.slice(index * ON_A_PAGE, (index + 1) * ON_A_PAGE));
  return pages.map((page, index) => (
    <section key={index} className={styles.page}>
      {page.map(({ table, code }) => (
        <article key={table.id}>
          <img className={styles.logo} src={logo} alt={name} />
          <p className={styles.table}>{strings[defaultLanguage].table(table.label)}</p>
          <img className={styles.code} src={code} alt="" />
          {ordered.map((language) => <p key={language} lang={language} className={styles.scan}>{SCAN[language]}</p>)}
        </article>
      ))}
    </section>
  ));
}
