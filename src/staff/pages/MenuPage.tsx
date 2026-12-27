import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Category, Menu, Text } from "../../../shared/types.ts";
import { Dialog } from "../../components/Dialog.tsx";
import { DishLabel } from "../../components/DishLabel.tsx";
import { DishPicture } from "../../components/DishPicture.tsx";
import { Icon } from "../../components/icons.tsx";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { Button, Empty, Page, Segments, Switch, TextInputs } from "../parts/ui.tsx";
import { useSortable } from "../parts/sortable.ts";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./MenuPage.module.css";

export function MenuPage() {
  const t = useT();
  const { me: { restaurant: { menu } }, can } = useStaff();
  const [search, setSearch] = useSearchParams();
  const view = search.get("view") === "options" ? "options" : "dishes";
  const [arranging, setArranging] = useState(false);
  const edit = can("menu");
  return (
    <Page narrow
      title={t("Menu")} note={t("Changes show on the guests' phones at once.")}
      actions={edit && (view === "dishes" ? (
        <>
          <Button onClick={() => setArranging(true)}>{t("Categories")}</Button>
          <Link to="dish/new" className={styles.add}><Icon name="plus" size={20} />{t("Add dish")}</Link>
        </>
      ) : <Link to="options/new" className={styles.add}><Icon name="plus" size={20} />{t("Add options")}</Link>)}
    >
      <div className={styles.views}>
        <Segments label={t("Show")} value={view} onValue={(next) => setSearch(next === "options" ? { view: "options" } : {})} options={[["dishes", t("Dishes")], ["options", t("Customization options")]]} />
      </div>
      {view === "dishes" ? <DishList menu={menu} edit={edit} /> : <OptionList menu={menu} edit={edit} />}
      {arranging && <Arrange onClose={() => setArranging(false)} />}
    </Page>
  );
}

function DishList({ menu, edit }: { menu: Menu; edit: boolean }) {
  const t = useT();
  if (!Object.keys(menu.items).length) return <Empty title={menu.categories.length ? t("No dishes yet.") : t("Start with a category, for example Pizza. Then add dishes to it.")} />;
  return (
    <>
      {edit && <p className={styles.how}><Icon name="grip" size={18} />{t("Drag a dish to change the order. Guests see the first one first.")}</p>}
      {menu.categories.map((category) => <CategoryDishes key={category.id} menu={menu} category={category} edit={edit} />)}
    </>
  );
}

function CategoryDishes({ menu, category, edit }: { menu: Menu; category: Category; edit: boolean }) {
  const t = useT();
  const { tr } = useI18n();
  const { me: { restaurant }, run } = useStaff();
  const money = useMoney(restaurant.currency);
  const [said, setSaid] = useState("");
  const { order, row, handle } = useSortable(category.items, async (id, before) => {
    const place = before === null ? category.items.length : category.items.filter((other) => other !== id).indexOf(before) + 1;
    setSaid(t("{dish} is now number {number}", { dish: tr(menu.items[id]!.name), number: place }));
    return Boolean(await run(() => ask("POST", `/menu/items/${id}/move`, { before })));
  });
  const sortable = edit && order.length > 1;
  return (
    <section className={styles.category}>
      <h2>{tr(category.name)}<span>{category.items.length}</span></h2>
      <ul data-sortable={sortable || undefined}>
        {order.map((id) => {
          const item = menu.items[id];
          if (!item) return null;
          const name = tr(item.name);
          const about = (
            <>
              <DishPicture item={item} sizes="64px" className={styles.picture} />
              <span className={styles.about}><strong>{name}<DishLabel label={item.label} className={styles.label} /></strong><small>{tr(item.description)}</small></span>
            </>
          );
          return (
            <li key={id} data-sold-out={item.soldOut || undefined} {...row(id)}>
              {sortable && <button type="button" className={styles.handle} aria-label={t("Move {name}", { name })} title={t("Drag to move")} {...handle(id)}><Icon name="grip" size={22} /></button>}
              {edit ? <Link to={`dish/${id}`} draggable={false}>{about}</Link> : <span className={styles.row}>{about}</span>}
              <span className={styles.price}>{money(item.price)}</span>
              <span className={styles.available}>
                <span aria-hidden="true">{item.soldOut ? t("Sold out") : t("Available")}</span>
                <Switch bare label={t("{dish} is available", { dish: name })} on={!item.soldOut} onChange={(available) => void run(() => ask("POST", `/menu/items/${id}/availability`, { soldOut: !available }))} />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="unseen" role="status">{said}</p>
    </section>
  );
}

function OptionList({ menu, edit }: { menu: Menu; edit: boolean }) {
  const t = useT();
  const { tr } = useI18n();
  const { me: { restaurant }, run } = useStaff();
  const money = useMoney(restaurant.currency);
  const groups = Object.values(menu.groups);
  if (!groups.length) return <Empty title={t("No options yet. Add sizes, toppings or sauces once, then use them for as many dishes as you like.")} />;
  return groups.map((group) => {
    const used = Object.values(menu.items).filter((item) => item.groups.includes(group.id));
    return (
      <section key={group.id} className={styles.category}>
        <h2>
          {tr(group.name)}
          {edit && <Link to={`options/${group.id}`} className={styles.edit}>{t("Edit")}<span className="unseen"> {tr(group.name)}</span></Link>}
        </h2>
        <p className={styles.used}>{used.length ? t("Used for {dishes}", { dishes: used.map((item) => tr(item.name)).join(", ") }) : t("Not used for any dish yet")}</p>
        <ul>
          {group.options.map((option) => (
            <li key={option.id} data-sold-out={option.soldOut || undefined}>
              <span className={styles.row}><span className={styles.about}><strong>{tr(option.name)}</strong></span></span>
              <span className={styles.price}>{option.price ? `+${money(option.price)}` : t("No extra cost")}</span>
              <span className={styles.available}>
                <span aria-hidden="true">{option.soldOut ? t("Sold out") : t("Available")}</span>
                <Switch bare label={t("{dish} is available", { dish: tr(option.name) })} on={!option.soldOut} onChange={(available) => void run(() => ask("POST", `/menu/groups/${group.id}/options/${option.id}/availability`, { soldOut: !available }))} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}

type Draft = Omit<Category, "id"> & { id?: string; key: string };

function swap<Item>(list: Item[], from: number, to: number): Item[] {
  const next = [...list];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** Names of the categories, and the order in which guests see them. */
function Arrange({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { tr } = useI18n();
  const { me: { restaurant }, run } = useStaff();
  const { menu, languages, defaultLanguage } = restaurant;
  const [categories, setCategories] = useState<Draft[]>(() => menu.categories.map((category) => ({ ...category, key: category.id })));
  const [openKey, setOpenKey] = useState<string>();
  const [busy, setBusy] = useState(false);
  const empty = useMemo<Text>(() => ({ en: "", vi: "", ko: "" }), []);
  const change = (key: string, what: Partial<Draft>) => setCategories((now) => now.map((category) => (category.key === key ? { ...category, ...what } : category)));

  const Move = ({ name, index, count, onMove }: { name: string; index: number; count: number; onMove: (to: number) => void }) => (
    <span className={styles.move}>
      <button type="button" disabled={index === 0} aria-label={t("Move {name} up", { name })} onClick={() => onMove(index - 1)}><Icon name="up" size={20} /></button>
      <button type="button" disabled={index === count - 1} aria-label={t("Move {name} down", { name })} onClick={() => onMove(index + 1)}><Icon name="down" size={20} /></button>
    </span>
  );

  return (
    <Dialog title={t("Categories")} onClose={onClose} shape="side">
      <ol className={styles.arrange}>
        {categories.map((category, index) => {
          const name = tr(category.name) || t("New category");
          const isOpen = category.key === openKey;
          return (
            <li key={category.key}>
              <div className={styles.bar}>
                <button type="button" aria-expanded={isOpen} className={styles.unfold} onClick={() => setOpenKey(isOpen ? undefined : category.key)}>
                  <Icon name={isOpen ? "down" : "forward"} size={18} />{name}<small>{category.items.length}</small>
                </button>
                <Move name={name} index={index} count={categories.length} onMove={(to) => setCategories(swap(categories, index, to))} />
              </div>
              {isOpen && (
                <div className={styles.inside}>
                  <TextInputs label={t("Name")} value={category.name} onValue={(value) => change(category.key, { name: value })} languages={languages} own={defaultLanguage} maxLength={40} />
                  {category.items.length > 0
                    ? <p className={styles.hint}>{t("To delete this category, move or delete its dishes first.")}</p>
                    : <Button small kind="danger" onClick={() => setCategories(categories.filter(({ key }) => key !== category.key))}>{t("Delete category")}</Button>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <Button onClick={() => {
        const key = `new-${Date.now()}`;
        setCategories([...categories, { key, name: empty, items: [] }]);
        setOpenKey(key);
      }}><Icon name="plus" size={18} />{t("Add category")}</Button>
      <div className={styles.save}>
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <Button
          kind="main" busy={busy} disabled={categories.some(({ name }) => !name[defaultLanguage].trim())}
          onClick={async () => {
            setBusy(true);
            const saved = await run(() => ask("PUT", "/menu/categories", { categories: categories.map(({ id, name, items }) => ({ id, name, items })) }), t("Menu saved"));
            setBusy(false);
            if (saved) onClose();
          }}
        >{t("Save")}</Button>
      </div>
    </Dialog>
  );
}
