import { useEffect, useMemo, useRef, useState } from "react";
import { matchesSigns, searchMenu } from "../../shared/menu.ts";
import type { MenuItem, Sign } from "../../shared/types.ts";
import { BasketBar } from "../components/BasketBar.tsx";
import { Dialog } from "../components/Dialog.tsx";
import { DishCard } from "../components/DishCard.tsx";
import { FilterSheet } from "../components/FilterSheet.tsx";
import { Icon } from "../components/icons.tsx";
import { LanguagePicker } from "../components/LanguagePicker.tsx";
import { ModeGate } from "../components/ModeChoice.tsx";
import { ClosedNote, Contact } from "../components/RestaurantNotes.tsx";
import { chosenView, type View, ViewSwitch } from "../components/ViewSwitch.tsx";
import { useI18n, useMoney } from "../i18n/index.tsx";
import { useTable } from "../state/table.tsx";
import styles from "./MenuPage.module.css";

const ALL = "all";

/** How many pictures are on the first screen, and load straight away. */
const FIRST: Record<View, number> = { pair: 4, list: 6, small: 9 };

/** Kept while the guest visits a dish and comes back. */
const kept: { category: string; wanted: Sign[]; query: string | null } = { category: ALL, wanted: [], query: null };

export function MenuPage() {
  const { s, tr, language } = useI18n();
  const { restaurant, table, mode, opening } = useTable();
  const { menu } = restaurant;
  const money = useMoney(restaurant.currency);
  const [category, setCategory] = useState(kept.category);
  const [wanted, setWanted] = useState(kept.wanted);
  const [query, setQuery] = useState(kept.query);
  const [view, setView] = useState(chosenView);
  const [sheet, setSheet] = useState<"language" | "filter">();
  const tabs = useRef<HTMLElement>(null);
  const searching = query !== null;

  useEffect(() => void Object.assign(kept, { category, wanted, query }), [category, wanted, query]);
  useEffect(() => void (document.title = `${restaurant.name}, ${s.table(table.label)}`), [restaurant, table, s]);
  // On a narrow phone the row of categories scrolls: keep the chosen one in view.
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && tab) row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: "smooth" });
  }, [category, language, searching]);

  const fits = (item: MenuItem | undefined): item is MenuItem => Boolean(item && matchesSigns(menu, item, wanted));
  const shown = menu.categories
    .filter(({ id }) => category === ALL || category === id)
    .map(({ id, name, items }) => ({ id, name, items: items.map((item) => menu.items[item]).filter(fits) }))
    .filter(({ items }) => items.length);
  // A category that is gone from the menu, or has nothing in it, has no tab.
  const tabbed = menu.categories.filter(({ items }) => items.length);
  useEffect(() => {
    if (category !== ALL && !tabbed.some(({ id }) => id === category)) setCategory(ALL);
  });
  const matching = useMemo(() => (query?.trim() ? searchMenu(menu, query) : []), [menu, query]);
  const found = matching.filter(fits);

  const views = mode && <ViewSwitch view={view} onView={setView} />;
  const cards = (items: MenuItem[], first: boolean) => (
    <ul className={styles.dishes} data-view={view}>
      {items.map((item, index) => (
        <li key={item.id}><DishCard menu={menu} item={item} price={money(item.price)} wanted={wanted} view={view} eager={first && index < FIRST[view]} /></li>
      ))}
    </ul>
  );

  const clearFilter = { label: s.clearFilter, run: () => setWanted([]) };

  return (
    <>
      <header className={styles.header}>
        <div className={`column ${styles.top}`}>
          <h1 className={styles.logo}><img src={restaurant.logo} alt={restaurant.name} height={22} /></h1>
          <p className={styles.place}>{s.table(table.label)}</p>
          <button
            type="button" className={styles.tool} aria-expanded={searching} aria-label={s.search}
            onClick={() => setQuery(searching ? null : "")}
          >
            <Icon name="search" size={22} />
          </button>
          <button
            type="button" className={styles.tool} onClick={() => setSheet("filter")}
            aria-label={wanted.length ? `${s.filter}: ${wanted.map((sign) => s.signs[sign]).join(", ")}` : s.filter}
          >
            <Icon name="filter" size={22} />
            {wanted.length > 0 && <span className={styles.badge}>{wanted.length}</span>}
          </button>
          <button type="button" className={styles.tool} onClick={() => setSheet("language")}>
            {language.toUpperCase()}<span className="unseen">, {s.chooseLanguage}: {s.languageName}</span>
          </button>
        </div>

        <div className="column">
          {searching ? (
            <form className={styles.search} role="search" onSubmit={(event) => { event.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
              <input
                type="search" autoFocus enterKeyHint="search" value={query} maxLength={60} aria-label={s.search} placeholder={s.searchPlaceholder}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button type="button" onClick={() => setQuery(null)} aria-label={s.close}><Icon name="close" size={20} /></button>
            </form>
          ) : (
            <nav ref={tabs} className={styles.tabs} aria-label={s.categories}>
              {[{ id: ALL, label: s.all }, ...tabbed.map(({ id, name }) => ({ id, label: tr(name) }))].map(({ id, label }) => (
                <button
                  key={id} type="button" className={styles.tab} aria-current={category === id || undefined}
                  onClick={() => { setCategory(id); window.scrollTo({ top: 0 }); }}
                >
                  {label}
                </button>
              ))}
            </nav>
          )}
        </div>
      </header>

      <main className={`column ${styles.menu}`}>
        <ClosedNote opening={opening} restaurant={restaurant} />
        {searching ? (
          query.trim() && (
            found.length ? (
              <>
                <div className={styles.head}><p role="status">{s.items(found.length)}</p>{views}</div>
                {cards(found, true)}
              </>
            )
              : matching.length ? <Empty title={s.filteredOut} action={clearFilter} />
                : <Empty title={s.noResults(query.trim())} hint={s.noResultsHint} />
          )
        ) : shown.length ? (
          shown.map(({ id, name, items }, index) => (
            <section key={id} aria-labelledby={`category-${id}`} className={styles.section}>
              <div className={styles.head}>
                <h2 id={`category-${id}`}>{tr(name)}</h2>
                {index === 0 && views}
              </div>
              {cards(items, index === 0)}
            </section>
          ))
        ) : (
          <Empty title={s.noMatches} action={clearFilter} />
        )}
        <Contact restaurant={restaurant} />
        <BasketBar />
      </main>

      {!mode && <ModeGate />}
      {sheet === "filter" && (
        <FilterSheet
          wanted={wanted} onChange={setWanted} onClose={() => setSheet(undefined)}
          matches={searching && query.trim() ? found.length : shown.reduce((sum, { items }) => sum + items.length, 0)}
        />
      )}
      {sheet === "language" && (
        <Dialog title={s.chooseLanguage} onClose={() => setSheet(undefined)}>
          <LanguagePicker languages={restaurant.languages} onPicked={() => setSheet(undefined)} />
        </Dialog>
      )}
    </>
  );
}

function Empty({ title, hint, action }: { title: string; hint?: string; action?: { label: string; run: () => void } }) {
  return (
    <div className={styles.empty} role="status">
      <h2>{title}</h2>
      {hint && <p>{hint}</p>}
      {action && <button type="button" onClick={action.run}>{action.label}</button>}
    </div>
  );
}
