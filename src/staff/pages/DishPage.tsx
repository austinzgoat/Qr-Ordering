import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { categoryOf } from "../../../shared/menu.ts";
import { DISH_LABELS, type MenuItem } from "../../../shared/types.ts";
import { DishLabel } from "../../components/DishLabel.tsx";
import { DishPicture } from "../../components/DishPicture.tsx";
import { Icon } from "../../components/icons.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { FoodInputs, MoneyInput } from "../parts/food.tsx";
import { bodyOf, draftOf, NO_TEXT, type OptionsDraft, OptionsEditor, problemOf } from "../parts/options.tsx";
import { Button, Confirm, Page, Select, Switch, TextInputs } from "../parts/ui.tsx";
import { uploadDish } from "../picture.ts";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./EditPage.module.css";

const idOf = (group: string | OptionsDraft) => (typeof group === "string" ? group : group.id);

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

type Dish = Omit<MenuItem, "id" | "price" | "groups"> & {
  price?: number; category: string;
  /** Options that are used as they are go by their id. The others are being written here. */
  groups: (string | OptionsDraft)[];
};

function DishForm({ item }: { item?: MenuItem }) {
  const t = useT();
  const { s, tr } = useI18n();
  const { run, me: { restaurant } } = useStaff();
  const { menu, languages, defaultLanguage } = restaurant;
  const navigate = useNavigate();
  const [dish, setDish] = useState<Dish>(() => ({
    ...(item ?? { name: NO_TEXT, description: NO_TEXT, image: "", groups: [], price: undefined }),
    category: (item && categoryOf(menu, item.id)?.id) ?? menu.categories[0]?.id ?? "",
  }));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /** The options that are being written. */
  const [openKey, setOpenKey] = useState<string>();
  const [listed, setListed] = useState(false);
  const [checked, setChecked] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (change: Partial<typeof dish>) => setDish((now) => ({ ...now, ...change }));

  if (!menu.categories.length) {
    return <Page narrow title={t("Add dish")}><p>{t("Add a category first, for example Pizza.")} <Link to="/staff/menu">{t("Back to the menu")}</Link></p></Page>;
  }

  // Options that a colleague deleted in the meantime are left out.
  const chosen = dish.groups.filter((group) => !idOf(group) || menu.groups[idOf(group)!]);
  const others = Object.values(menu.groups).filter(({ id }) => !chosen.some((group) => idOf(group) === id));
  const write = (draft: OptionsDraft) => {
    set({ groups: draft.id ? chosen.map((group) => (idOf(group) === draft.id ? draft : group)) : [...chosen, draft] });
    setChecked(false);
    setOpenKey(draft.key);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const unfinished = chosen.find((group) => typeof group !== "string" && problemOf(group, t, defaultLanguage)) as OptionsDraft | undefined;
    if (unfinished) {
      setChecked(true);
      setOpenKey(unfinished.key);
      return;
    }
    setSaving(true);
    const { name, description, price, category, label, image, photo, soldOut, diet, spicy, allergens } = dish;
    const body = { name, description, price, category, label, image, photo, groups: chosen.map((group) => (typeof group === "string" ? group : bodyOf(group))), soldOut, diet, spicy, allergens };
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
          <div className={styles.pair}>
            <Select
              label={t("Label")} hint={dish.label ? undefined : t("A few words that make this dish stand out.")} value={typeof dish.label === "object" ? "own" : dish.label ?? ""}
              onValue={(value) => set({ label: value === "own" ? NO_TEXT : (value || undefined) as Dish["label"] })}
              options={[["", t("None")], ...DISH_LABELS.map((key) => [key, s.labels[key]] as const), ["own", t("Your own words")]]}
            />
            {dish.label && <div className={styles.sample}><DishLabel label={dish.label} /></div>}
          </div>
          {typeof dish.label === "object" && <TextInputs label={t("Your own label")} value={dish.label} onValue={(label) => set({ label })} languages={languages} own={defaultLanguage} maxLength={24} />}
          <Switch label={t("Available")} hint={dish.soldOut ? t("Guests see it as sold out.") : undefined} on={!dish.soldOut} onChange={(available) => set({ soldOut: !available })} />
        </EditSection>

        <EditSection title={t("Customization options")} hint={t("What guests can choose for this dish, for example a side, a sauce or how spicy it is.")}>
          {chosen.length > 0 && (
            <ol className={styles.groups}>
              {chosen.map((group, index) => {
                const draft = typeof group === "string" ? undefined : group;
                const id = idOf(group);
                const { key, name, choices } = draft ?? { key: id!, name: menu.groups[id!]!.name, choices: menu.groups[id!]!.options };
                const title = tr(name) || t("New option");
                const isOpen = draft !== undefined && openKey === key;
                const problem = draft && checked ? problemOf(draft, t, defaultLanguage) : undefined;
                const elsewhere = id ? Object.values(menu.items).filter((other) => other.id !== item?.id && other.groups.includes(id)) : [];
                return (
                  <li key={key} data-open={isOpen || undefined}>
                    <div className={styles.group}>
                      <span><strong>{title}</strong><small>{choices.map((choice) => tr(choice.name)).filter(Boolean).join(", ")}</small></span>
                      <button type="button" className={styles.edit} aria-expanded={isOpen} onClick={() => (isOpen ? setOpenKey(undefined) : draft ? setOpenKey(key) : write(draftOf(menu.groups[id!])))}>{isOpen ? t("Done") : t("Edit")}<span className="unseen"> {title}</span></button>
                      <button type="button" disabled={index === 0} aria-label={t("Move {name} up", { name: title })} onClick={() => set({ groups: chosen.toSpliced(index - 1, 2, group, chosen[index - 1]!) })}><Icon name="up" size={20} /></button>
                      <button type="button" aria-label={t("Remove {name}", { name: title })} onClick={() => set({ groups: chosen.filter((other) => other !== group) })}><Icon name="close" size={20} /></button>
                    </div>
                    {isOpen && (
                      <div className={styles.writing}>
                        {elsewhere.length > 0 && <p className={styles.soft}>{t("Also used for {dishes}. It changes there too.", { dishes: elsewhere.map((other) => tr(other.name)).join(", ") })}</p>}
                        <OptionsEditor draft={draft} onDraft={(next) => set({ groups: chosen.map((other) => (other === group ? next : other)) })} />
                      </div>
                    )}
                    {problem && <p className={styles.problem} role="alert">{problem}</p>}
                  </li>
                );
              })}
            </ol>
          )}
          <div className={styles.others}>
            <Button onClick={() => write(draftOf())}><Icon name="plus" size={18} />{t("Write your own option")}</Button>
            {others.length > 0 && <Button kind="quiet" aria-expanded={listed} onClick={() => setListed(!listed)}><Icon name={listed ? "down" : "forward"} size={16} />{t("Use one from another dish")}</Button>}
          </div>
          {listed && others.length > 0 && (
            <div className={styles.others}>
              {others.map((group) => <Button key={group.id} small onClick={() => set({ groups: [...chosen, group.id] })}><Icon name="plus" size={16} />{tr(group.name)}</Button>)}
            </div>
          )}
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
