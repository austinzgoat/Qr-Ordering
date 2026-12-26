import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import type { OptionGroup, Text } from "../../../shared/types.ts";
import { Icon } from "../../components/icons.tsx";
import { useI18n, useMoney } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { type FoodFacts, FoodInputs, MoneyInput } from "../parts/food.tsx";
import { Button, Confirm, Input, Page, Segments, Switch, TextInputs } from "../parts/ui.tsx";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import { EditSection, NO_TEXT } from "./DishPage.tsx";
import styles from "./EditPage.module.css";

type Draft = FoodFacts & { key: string; id?: string; name: Text; price?: number; soldOut?: boolean; usual: boolean };

const LIST = "/staff/menu?view=options";

export function OptionsPage() {
  const { id = "" } = useParams();
  const { me: { restaurant: { menu } } } = useStaff();
  const group = menu.groups[id];
  if (id !== "new" && !group) return <Navigate to={LIST} replace />;
  return <OptionsForm key={id} group={group} />;
}

function OptionsForm({ group }: { group?: OptionGroup }) {
  const t = useT();
  const { tr } = useI18n();
  const { run, me: { restaurant: { menu, languages, defaultLanguage, currency } } } = useStaff();
  const money = useMoney(currency);
  const navigate = useNavigate();
  const [name, setName] = useState(group?.name ?? NO_TEXT);
  const [hint, setHint] = useState(group?.hint ?? NO_TEXT);
  const [kind, setKind] = useState<"one" | "several">(!group || (group.min === 1 && group.max === 1) ? "one" : "several");
  const [least, setLeast] = useState(String(group && kind === "several" ? group.min : 0));
  const [most, setMost] = useState(String(group && kind === "several" ? group.max : 3));
  const [options, setOptions] = useState<Draft[]>(() => group?.options.map((option) => ({ ...option, key: option.id, usual: group.defaults.includes(option.id) })) ?? [{ key: "first", name: NO_TEXT, price: 0, usual: true }]);
  const [openKey, setOpenKey] = useState<string | undefined>(group ? undefined : "first");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const change = (key: string, what: Partial<Draft>) => setOptions((now) => now.map((option) => (option.key === key ? { ...option, ...what } : option)));
  const setUsual = (key: string, usual: boolean) => setOptions((now) => now.map((option) => (option.key === key ? { ...option, usual } : kind === "one" && usual ? { ...option, usual: false } : option)));
  const [min, max] = kind === "one" ? [1, 1] : [Number(least), Math.min(Number(most), options.length)];
  const usualCount = options.filter(({ usual }) => usual).length;
  const unnamed = options.some(({ name: own, price }) => !own[defaultLanguage].trim() || price === undefined);
  const problem = !options.length ? t("Add at least one option.")
    : unnamed ? t("Every option needs a name and a price. The price can be 0.")
    : !(min <= max) || max < 1 ? t("Guests can't choose that many. Check the numbers.")
    : usualCount > max ? t("More options are chosen from the start than a guest may take.") : undefined;
  const used = group ? Object.values(menu.items).filter((item) => item.groups.includes(group.id)) : [];

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    setSaving(true);
    const body = {
      name, min, max, ...(Object.values(hint).some(Boolean) && { hint }),
      options: options.map(({ key: _key, id, name: own, price, soldOut, usual, diet, spicy, allergens }) => ({ id, name: own, price, soldOut, usual, diet, spicy, allergens })),
    };
    const saved = await run(() => (group ? ask("PUT", `/menu/groups/${group.id}`, body) : ask("POST", "/menu/groups", body)), group ? t("Options saved") : t("Options added. Now choose them for a dish."));
    setSaving(false);
    if (saved) void navigate(LIST);
  };

  return (
    <Page narrow title={group ? tr(group.name) : t("Add options")} note={used.length > 0 && t("Used for {dishes}", { dishes: used.map((item) => tr(item.name)).join(", ") })} actions={<Link to={LIST} className={styles.back}><Icon name="back" size={20} />{t("Menu")}</Link>}>
      <form onSubmit={(event) => void save(event)}>
        <EditSection title={t("Question")} hint={t("For example Size, Extra toppings or Sauce.")}>
          <TextInputs label={t("Name")} value={name} onValue={setName} languages={languages} own={defaultLanguage} maxLength={80} />
          <TextInputs label={t("Explanation (optional)")} value={hint} onValue={setHint} languages={languages} own={defaultLanguage} maxLength={120} optional />
        </EditSection>

        <EditSection title={t("How many")}>
          <div><Segments label={t("How many can a guest choose?")} value={kind} onValue={(next) => {
            setKind(next);
            if (next === "one" && usualCount !== 1) setOptions(options.map((option, index) => ({ ...option, usual: index === 0 })));
          }} options={[["one", t("Exactly one")], ["several", t("Several, or none")]]} /></div>
          {kind === "several" && (
            <div className={styles.pair}>
              <Input label={t("At least")} type="number" min={0} max={40} value={least} onValue={setLeast} required />
              <Input label={t("At most")} type="number" min={1} max={40} value={most} onValue={setMost} required />
            </div>
          )}
        </EditSection>

        <EditSection title={t("Options")} hint={t("The price is added to the price of the dish.")}>
          <ol className={styles.options}>
            {options.map((option, index) => {
              const own = tr(option.name) || t("New option");
              const isOpen = option.key === openKey;
              return (
                <li key={option.key} className={styles.option} data-open={isOpen || undefined}>
                  <div className={styles.summary}>
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpenKey(isOpen ? undefined : option.key)}>
                      <Icon name={isOpen ? "down" : "forward"} size={18} />{own}
                      <small>{[option.usual && t("chosen at the start"), option.price ? `+${money(option.price)}` : t("no extra cost")].filter(Boolean).join(", ")}</small>
                    </button>
                    <button type="button" disabled={index === 0} aria-label={t("Move {name} up", { name: own })} onClick={() => setOptions(options.toSpliced(index - 1, 2, option, options[index - 1]!))}><Icon name="up" size={20} /></button>
                    <button type="button" aria-label={t("Remove {name}", { name: own })} onClick={() => setOptions(options.filter(({ key }) => key !== option.key))}><Icon name="bin" size={19} /></button>
                  </div>
                  {isOpen && (
                    <div className={styles.details}>
                      <TextInputs label={t("Name")} value={option.name} onValue={(value) => change(option.key, { name: value })} languages={languages} own={defaultLanguage} maxLength={80} />
                      <MoneyInput label={t("Extra cost")} value={option.price} onValue={(price) => change(option.key, { price })} />
                      <Switch label={t("Chosen at the start")} hint={t("The guest can still change it.")} on={option.usual} onChange={(usual) => setUsual(option.key, usual)} />
                      <FoodInputs value={option} onValue={({ diet, spicy, allergens }) => change(option.key, { diet, spicy, allergens })} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <div><Button onClick={() => {
            const key = `new-${Date.now()}`;
            setOptions([...options, { key, name: NO_TEXT, price: 0, usual: false }]);
            setOpenKey(key);
          }}><Icon name="plus" size={18} />{t("Add option")}</Button></div>
          {problem && <p className={styles.soft} role="status">{problem}</p>}
        </EditSection>

        <div className={styles.dock}>
          {group && <Button kind="danger" onClick={() => setDeleting(true)}>{t("Delete options")}</Button>}
          <Link to={LIST} className={styles.cancel}>{t("Cancel")}</Link>
          <Button kind="main" type="submit" busy={saving} disabled={Boolean(problem)}>{t("Save options")}</Button>
        </div>
      </form>
      {deleting && group && (
        <Confirm title={t("Delete {dish}?", { dish: tr(group.name) })} yes={t("Delete options")} onClose={() => setDeleting(false)} onYes={async () => {
          if (await run(() => ask("DELETE", `/menu/groups/${group.id}`), t("Options deleted"))) void navigate(LIST);
          else setDeleting(false);
        }}>
          <p>{used.length ? t("Guests can no longer choose this for {dishes}.", { dishes: used.map((item) => tr(item.name)).join(", ") }) : t("No dish uses them.")}</p>
        </Confirm>
      )}
    </Page>
  );
}
