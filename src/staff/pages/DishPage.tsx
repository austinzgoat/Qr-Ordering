import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { categoryOf } from "../../../shared/menu.ts";
import type { MenuItem, Text } from "../../../shared/types.ts";
import { DishPicture } from "../../components/DishPicture.tsx";
import { Icon } from "../../components/icons.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { FoodInputs, MoneyInput } from "../parts/food.tsx";
import { Button, Confirm, Page, Select, Switch, TextInputs } from "../parts/ui.tsx";
import { uploadDish } from "../picture.ts";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./EditPage.module.css";

export const NO_TEXT: Text = { en: "", vi: "", ko: "" };

export function EditSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <section className={styles.section}><div><h2>{title}</h2>{hint && <p>{hint}</p>}</div><div className={styles.fields}>{children}</div></section>;
}

export function DishPage() {
  const { id = "" } = useParams();
  const { me: { restaurant: { menu } } } = useStaff();
  const item = menu.items[id];
  if (id !== "new" && !item) return <Navigate to="/staff/menu" replace />;
  return <DishForm key={id} item={item} />;
}

function DishForm({ item }: { item?: MenuItem }) {
  const t = useT();
  const { tr } = useI18n();
  const { run, me: { restaurant } } = useStaff();
  const { menu, languages, defaultLanguage } = restaurant;
  const navigate = useNavigate();
  const [dish, setDish] = useState<Omit<MenuItem, "id" | "price"> & { price?: number; category: string }>(() => ({
    ...(item ?? { name: NO_TEXT, description: NO_TEXT, image: "", groups: [], price: undefined }),
    category: (item && categoryOf(menu, item.id)?.id) ?? menu.categories[0]?.id ?? "",
  }));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (change: Partial<typeof dish>) => setDish((now) => ({ ...now, ...change }));

  if (!menu.categories.length) {
    return <Page narrow title={t("Add dish")}><p>{t("Add a category first, for example Pizza.")} <Link to="/staff/menu">{t("Back to the menu")}</Link></p></Page>;
  }

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const { name, description, price, category, image, photo, groups, soldOut, diet, spicy, allergens } = dish;
    // Options that were deleted in the meantime are left out.
    const body = { name, description, price, category, image, photo, groups: groups.filter((id) => menu.groups[id]), soldOut, diet, spicy, allergens };
    const saved = await run(() => (item ? ask("PUT", `/menu/items/${item.id}`, body) : ask("POST", "/menu/items", body)), item ? t("Dish saved") : t("Dish added to the menu"));
    setSaving(false);
    if (saved) void navigate("/staff/menu");
  };

  const upload = async (chosen?: File) => {
    if (!chosen) return;
    setUploading(true);
    const made = await run(() => uploadDish(chosen));
    setUploading(false);
    if (made) set(made);
  };

  const chosen = dish.groups.filter((id) => menu.groups[id]);
  const others = Object.values(menu.groups).filter(({ id }) => !chosen.includes(id));

  return (
    <Page narrow title={item ? tr(item.name) : t("Add dish")} actions={<Link to="/staff/menu" className={styles.back}><Icon name="back" size={20} />{t("Menu")}</Link>}>
      <form onSubmit={(event) => void save(event)}>
        <EditSection title={t("Picture")} hint={t("A photo from your phone is fine. Pictures without a background look best on this menu.")}>
          <div className={styles.picture}>
            <DishPicture item={dish} sizes="180px" className={styles.preview} />
            <div>
              <input ref={file} type="file" accept="image/*" className="unseen" tabIndex={-1} aria-label={t("Picture of the dish")} onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} />
              <Button busy={uploading} onClick={() => file.current?.click()}><Icon name="camera" size={20} />{uploading ? t("Uploading…") : dish.image ? t("Change picture") : t("Add picture")}</Button>
              {dish.image && <Button kind="quiet" onClick={() => set({ image: "", photo: undefined })}>{t("Remove picture")}</Button>}
            </div>
          </div>
        </EditSection>

        <EditSection title={t("Dish")}>
          <TextInputs label={t("Name")} value={dish.name} onValue={(name) => set({ name })} languages={languages} own={defaultLanguage} maxLength={80} />
          <TextInputs label={t("Description")} hint={t("Short is best: what is in it.")} value={dish.description} onValue={(description) => set({ description })} languages={languages} own={defaultLanguage} maxLength={300} long />
          <div className={styles.pair}>
            <MoneyInput label={t("Price")} value={dish.price} onValue={(price) => set({ price })} />
            <Select label={t("Category")} value={dish.category} onValue={(category) => set({ category })} options={menu.categories.map(({ id, name }) => [id, tr(name)] as const)} />
          </div>
          <Switch label={t("Available")} hint={dish.soldOut ? t("Guests see it as sold out.") : undefined} on={!dish.soldOut} onChange={(available) => set({ soldOut: !available })} />
        </EditSection>

        <EditSection title={t("Customization options")} hint={t("What guests can choose for this dish, in this order. Make new ones under Menu, Customization options.")}>
          {chosen.length > 0 && (
            <ol className={styles.groups}>
              {chosen.map((id, index) => {
                const group = menu.groups[id]!;
                return (
                  <li key={id}>
                    <span><strong>{tr(group.name)}</strong><small>{group.options.map((option) => tr(option.name)).join(", ")}</small></span>
                    <button type="button" disabled={index === 0} aria-label={t("Move {name} up", { name: tr(group.name) })} onClick={() => set({ groups: chosen.toSpliced(index - 1, 2, id, chosen[index - 1]!) })}><Icon name="up" size={20} /></button>
                    <button type="button" aria-label={t("Remove {name}", { name: tr(group.name) })} onClick={() => set({ groups: chosen.filter((other) => other !== id) })}><Icon name="close" size={20} /></button>
                  </li>
                );
              })}
            </ol>
          )}
          {others.length > 0 && (
            <div className={styles.others}>
              {others.map((group) => <Button key={group.id} small onClick={() => set({ groups: [...chosen, group.id] })}><Icon name="plus" size={16} />{tr(group.name)}</Button>)}
            </div>
          )}
          {!chosen.length && !others.length && <p className={styles.soft}>{t("There are no options yet.")}</p>}
        </EditSection>

        <EditSection title={t("Signs and allergens")} hint={t("The signs on the menu come from this. Please check it against your own recipe.")}>
          <FoodInputs value={dish} onValue={({ diet, spicy, allergens }) => set({ diet, spicy, allergens })} />
        </EditSection>

        <div className={styles.dock}>
          {item && <Button kind="danger" onClick={() => setDeleting(true)}>{t("Delete dish")}</Button>}
          <Link to="/staff/menu" className={styles.cancel}>{t("Cancel")}</Link>
          <Button kind="main" type="submit" busy={saving} disabled={uploading || dish.price === undefined}>{item ? t("Save dish") : t("Add to menu")}</Button>
        </div>
      </form>
      {deleting && item && (
        <Confirm title={t("Delete {dish}?", { dish: tr(item.name) })} yes={t("Delete dish")} onClose={() => setDeleting(false)} onYes={async () => {
          if (await run(() => ask("DELETE", `/menu/items/${item.id}`), t("Dish deleted"))) void navigate("/staff/menu");
          else setDeleting(false);
        }}>
          <p>{t("It disappears from the menu for good. Earlier orders and sales keep it. If you only ran out, mark it as sold out instead.")}</p>
        </Confirm>
      )}
    </Page>
  );
}
