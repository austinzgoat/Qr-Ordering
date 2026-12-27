import { useState } from "react";
import type { OptionGroup, Text } from "../../../shared/types.ts";
import { Icon } from "../../components/icons.tsx";
import { strings, useI18n } from "../../i18n/index.tsx";
import { useStaff } from "../state.tsx";
import { type Translate, useT } from "../text.ts";
import { type FoodFacts, FoodInputs, MoneyInput } from "./food.tsx";
import styles from "./options.module.css";
import { Button, Input, Segments, Switch, TextInputs } from "./ui.tsx";

type Choice = FoodFacts & { key: string; id?: string; name: Text; price?: number; soldOut?: boolean; usual: boolean };

/** A question for the guest and its answers, while the owner is still writing them. */
export interface OptionsDraft {
  key: string;
  /** Missing until it has been saved once. */
  id?: string;
  name: Text;
  hint: Text;
  kind: "one" | "several";
  least: string;
  /** Empty for as many as there are. */
  most: string;
  choices: Choice[];
}

export const NO_TEXT: Text = { en: "", vi: "", ko: "" };

let made = 0;
const newKey = () => `new-${++made}`;
const newChoice = (usual = false): Choice => ({ key: newKey(), name: NO_TEXT, price: 0, usual });

export function draftOf(group?: OptionGroup): OptionsDraft {
  if (!group) return { key: newKey(), name: NO_TEXT, hint: NO_TEXT, kind: "one", least: "0", most: "", choices: [newChoice(true), newChoice()] };
  const { id, name, hint = NO_TEXT, min, max, options, defaults } = group;
  const kind = min === 1 && max === 1 ? "one" : "several";
  return {
    key: id, id, name, hint, kind, least: kind === "one" ? "0" : String(min), most: kind === "one" || max === options.length ? "" : String(max),
    choices: options.map((option) => ({ ...option, key: option.id, usual: defaults.includes(option.id) })),
  };
}

const howMany = ({ kind, least, most, choices }: OptionsDraft) =>
  (kind === "one" ? { min: 1, max: 1 } : { min: Number(least), max: Math.min(most ? Number(most) : choices.length, choices.length) });

/** The way the server takes it. */
export function bodyOf(draft: OptionsDraft) {
  const { id, name, hint, choices } = draft;
  return {
    ...(id && { id }), name, ...howMany(draft), ...(Object.values(hint).some(Boolean) && { hint }),
    options: choices.map(({ key: _key, id: choiceId, name: own, price, soldOut, usual, diet, spicy, allergens }) => ({ id: choiceId, name: own, price, soldOut, usual, diet, spicy, allergens })),
  };
}

/** Why it can't be saved yet. */
export function problemOf(draft: OptionsDraft, t: Translate, own: keyof Text): string | undefined {
  const { min, max } = howMany(draft);
  if (!draft.name[own].trim()) return t("Write the question first.");
  if (!draft.choices.length) return t("Add at least one choice.");
  if (draft.choices.some(({ name, price }) => !name[own].trim() || price === undefined)) return t("Every choice needs a name and a price. The price can be 0.");
  if (!(min <= max) || max < 1) return t("Guests can't choose that many. Check the numbers.");
  if (draft.choices.filter(({ usual }) => usual).length > max) return t("More choices are ticked at the start than a guest may take.");
  return undefined;
}

export function OptionsEditor({ draft, onDraft }: { draft: OptionsDraft; onDraft: (draft: OptionsDraft) => void }) {
  const t = useT();
  const { tr } = useI18n();
  const { languages, defaultLanguage, currency } = useStaff().me.restaurant;
  const [open, setOpen] = useState<string>();
  /** The one that was just added, to type in at once. */
  const [fresh, setFresh] = useState<string>();
  const { choices, kind } = draft;
  const set = (change: Partial<OptionsDraft>) => onDraft({ ...draft, ...change });
  const change = (key: string, what: Partial<Choice>) => set({ choices: choices.map((choice) => (choice.key === key ? { ...choice, ...what } : choice)) });
  const setUsual = (key: string, usual: boolean) =>
    set({ choices: choices.map((choice) => (choice.key === key ? { ...choice, usual } : kind === "one" && usual ? { ...choice, usual: false } : choice)) });
  const add = () => {
    const choice = newChoice();
    set({ choices: [...choices, choice] });
    setFresh(choice.key);
  };
  const inOwn = (label: string) => (languages.length > 1 ? `${label}, ${strings[defaultLanguage].languageName}` : label);
  const toggle = (key: string) => setOpen(open === key ? undefined : key);

  return (
    <div className={styles.editor}>
      <div className={styles.question}>
        <Input label={t("What can the guest choose?")} aria-label={inOwn(t("What can the guest choose?"))} lang={defaultLanguage} placeholder={t("For example How spicy? or Choose a side")} value={draft.name[defaultLanguage]} maxLength={80} required onValue={(text) => set({ name: { ...draft.name, [defaultLanguage]: text } })} />
        <Fold open={open === "question"} onToggle={() => toggle("question")} label={languages.length > 1 ? t("Translations and explanation") : t("Explanation (optional)")} />
        {open === "question" && (
          <div className={styles.inside}>
            <TextInputs others label={t("The question in other languages")} value={draft.name} onValue={(name) => set({ name })} languages={languages} own={defaultLanguage} maxLength={80} />
            <TextInputs label={t("Explanation (optional)")} value={draft.hint} onValue={(hint) => set({ hint })} languages={languages} own={defaultLanguage} maxLength={120} optional />
          </div>
        )}
      </div>

      <div className={styles.many}>
        <p className={styles.caption} aria-hidden="true">{t("How many can a guest choose?")}</p>
        <Segments label={t("How many can a guest choose?")} value={kind} options={[["one", t("Exactly one")], ["several", t("Several, or none")]]} onValue={(next) => set({
          kind: next, ...(next === "one" && choices.filter(({ usual }) => usual).length !== 1 && { choices: choices.map((choice, index) => ({ ...choice, usual: index === 0 })) }),
        })} />
        {kind === "several" && (
          <div className={styles.limits}>
            <Input label={t("At least")} type="number" min={0} max={40} value={draft.least} onValue={(least) => set({ least })} required />
            <Input label={t("At most")} type="number" min={1} max={40} value={draft.most} placeholder={t("No limit")} onValue={(most) => set({ most })} />
          </div>
        )}
      </div>

      <div>
        <div className={styles.heads} aria-hidden="true"><span>{t("Choices")}</span><span>{t("Extra cost")} ({currency === "VND" ? "₫" : currency})</span></div>
        <ol className={styles.choices}>
          {choices.map((choice, index) => {
            const name = tr(choice.name) || t("Choice {number}", { number: index + 1 });
            const isOpen = open === choice.key;
            return (
              <li key={choice.key}>
                <div className={styles.line}>
                  <Input
                    bare label={inOwn(t("Choice {number}", { number: index + 1 }))} lang={defaultLanguage} value={choice.name[defaultLanguage]} maxLength={80} required autoFocus={choice.key === fresh}
                    placeholder={t("Choice {number}", { number: index + 1 })} onValue={(text) => change(choice.key, { name: { ...choice.name, [defaultLanguage]: text } })}
                    onKeyDown={(event) => {
                      // Enter goes on to the next one, and does not send the whole form. In Vietnamese and Korean it can also end a word.
                      if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                      event.preventDefault();
                      if (index === choices.length - 1) add();
                      else event.currentTarget.closest("li")?.nextElementSibling?.querySelector("input")?.focus();
                    }}
                  />
                  <MoneyInput bare label={t("Extra cost of {name}", { name })} value={choice.price} onValue={(price) => change(choice.key, { price })} />
                  <button type="button" disabled={index === 0} aria-label={t("Move {name} up", { name })} onClick={() => set({ choices: choices.toSpliced(index - 1, 2, choice, choices[index - 1]!) })}><Icon name="up" size={19} /></button>
                  <button type="button" disabled={choices.length === 1} aria-label={t("Remove {name}", { name })} onClick={() => set({ choices: choices.filter(({ key }) => key !== choice.key) })}><Icon name="close" size={19} /></button>
                </div>
                <Fold open={isOpen} onToggle={() => toggle(choice.key)} label={t("More")} about={name} note={choice.usual ? t("chosen at the start") : undefined} />
                {isOpen && (
                  <div className={styles.inside}>
                    <TextInputs others label={t("In other languages")} value={choice.name} onValue={(value) => change(choice.key, { name: value })} languages={languages} own={defaultLanguage} maxLength={80} />
                    <Switch label={t("Chosen at the start")} hint={t("The guest can still change it.")} on={choice.usual} onChange={(usual) => setUsual(choice.key, usual)} />
                    <FoodInputs value={choice} onValue={({ diet, spicy, allergens }) => change(choice.key, { diet, spicy, allergens })} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <Button onClick={add}><Icon name="plus" size={18} />{t("Add choice")}</Button>
      </div>
    </div>
  );
}

/** What most people never need stays out of sight until they ask for it. */
function Fold({ open, onToggle, label, about, note }: { open: boolean; onToggle: () => void; label: string; about?: string; note?: string }) {
  return (
    <button type="button" className={styles.fold} aria-expanded={open} onClick={onToggle}>
      <Icon name={open ? "down" : "forward"} size={15} />{label}{about && <span className="unseen">: {about}</span>}{note && <small>{note}</small>}
    </button>
  );
}
