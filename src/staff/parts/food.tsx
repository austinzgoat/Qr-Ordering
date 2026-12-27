import { useEffect, useState } from "react";
import type { Allergen, Diet, Money } from "../../../shared/types.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./food.module.css";
import { Checks, Input, Select, Switch } from "./ui.tsx";

const ALLERGENS: Allergen[] = ["gluten", "milk", "egg", "soy", "nuts", "sesame", "fish", "crustaceans", "mustard", "sulphites", "celery"];

/** A price the way people type it. What it holds is always a whole number of the smallest unit. */
export function MoneyInput({ label, hint, bare, value, onValue }: { label: string; hint?: string; bare?: boolean; value: Money | undefined; onValue: (value: Money | undefined) => void }) {
  const { currency } = useStaff().me.restaurant;
  const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const unit = 10 ** digits;
  const show = (amount: Money | undefined) => (amount === undefined ? "" : (amount / unit).toLocaleString("en", { minimumFractionDigits: amount % unit ? digits : 0 }));
  const [text, setText] = useState(show(value));
  useEffect(() => setText((now) => (parse(now) === value ? now : show(value))), [value]);

  function parse(typed: string): Money | undefined {
    const clean = typed.replace(/[^\d.]/g, "");
    return clean && !Number.isNaN(Number(clean)) ? Math.round(Number(clean) * unit) : undefined;
  }
  return (
    <Input
      label={`${label} (${currency === "VND" ? "₫" : currency})`} hint={hint} bare={bare} value={text} inputMode={digits ? "decimal" : "numeric"} required maxLength={14}
      onValue={(typed) => {
        const amount = parse(digits ? typed : typed.replace(/\D/g, ""));
        setText(digits ? typed.replace(/[^\d.,]/g, "") : show(amount));
        onValue(amount);
      }}
    />
  );
}

export interface FoodFacts {
  diet?: Diet;
  spicy?: boolean;
  allergens?: Allergen[];
}

/** What the signs under a dish are made from. Until someone has checked the allergens, the menu says to ask. */
export function FoodInputs({ value, onValue }: { value: FoodFacts; onValue: (value: FoodFacts) => void }) {
  const t = useT();
  const { s } = useI18n();
  return (
    <div className={styles.food}>
      <Select
        label={t("Diet")} value={value.diet ?? ""} onValue={(diet) => onValue({ ...value, diet: (diet || undefined) as Diet | undefined })}
        options={[["", t("Has meat or fish")], ["vegetarian", s.signs.vegetarian], ["vegan", s.signs.vegan]]}
      />
      <Switch label={s.signs.spicy} on={value.spicy ?? false} onChange={(spicy) => onValue({ ...value, spicy })} />
      <Switch
        label={t("Allergens are checked")} on={value.allergens !== undefined} onChange={(known) => onValue({ ...value, allergens: known ? [] : undefined })}
        hint={value.allergens === undefined ? t("Until then, guests are told to ask the staff.") : t("Tick what it contains. Nothing ticked means it has none of these.")}
      />
      {value.allergens && (
        <Checks label={t("Contains")} value={value.allergens} onValue={(allergens) => onValue({ ...value, allergens })} options={ALLERGENS.map((key) => [key, capital(s.allergens[key])] as const)} />
      )}
    </div>
  );
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
