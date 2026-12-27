import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import {
  allergensIn, allergensKnown, chosenOptions, defaultSelection, groupsOf, isSoldOut, MAX_NOTE, MAX_QUANTITY, signsFor, unitPrice,
} from "../../shared/menu.ts";
import type { BasketLine, MenuItem, Option, OptionGroup, Selection } from "../../shared/types.ts";
import { DishLabel } from "../components/DishLabel.tsx";
import { DishPicture } from "../components/DishPicture.tsx";
import { Icon } from "../components/icons.tsx";
import { BackLink } from "../components/PageHeader.tsx";
import { Signs } from "../components/Signs.tsx";
import { Stepper } from "../components/Stepper.tsx";
import { useI18n, useMoney } from "../i18n/index.tsx";
import { justAdded } from "../state/added.ts";
import { useTable } from "../state/table.tsx";
import styles from "./ItemPage.module.css";

export function ItemPage() {
  const { itemId = "" } = useParams();
  const [search] = useSearchParams();
  const { restaurant, view } = useTable();
  const item = restaurant.menu.items[itemId];
  const lineId = search.get("line");
  const line = view.basket.find((candidate) => candidate.id === lineId && candidate.itemId === itemId);
  if (!item || (isSoldOut(restaurant.menu, item) && !line)) return <Navigate to=".." replace />;
  // Someone else removed this dish while it was being edited.
  if (lineId && !line) return <Navigate to="../basket" replace />;
  return <Dish key={`${itemId}${lineId}`} item={item} line={line} />;
}

function Dish({ item, line }: { item: MenuItem; line?: BasketLine }) {
  const { s, tr } = useI18n();
  const { restaurant, send } = useTable();
  const { menu } = restaurant;
  const money = useMoney(restaurant.currency);
  const navigate = useNavigate();
  const location = useLocation();
  const [selection, setSelection] = useState<Selection>(() =>
    line ? { itemId: line.itemId, choices: line.choices, note: line.note } : defaultSelection(menu, item),
  );
  const [quantity, setQuantity] = useState(line?.quantity ?? 1);
  const [sending, setSending] = useState(false);
  const [missing, setMissing] = useState<string>();
  const form = useRef<HTMLFormElement>(null);

  const groups = groupsOf(menu, item);
  const options = chosenOptions(menu, selection);
  const allergens = allergensIn(menu, selection).map((allergen) => s.allergens[allergen]);
  const unit = unitPrice(menu, selection);

  useEffect(() => void (document.title = `${tr(item.name)}, ${restaurant.name}`), [tr, item, restaurant]);

  const choose = (group: OptionGroup, optionId: string) => {
    setMissing(undefined);
    setSelection((now) => {
      const chosen = now.choices[group.id] ?? [];
      const has = chosen.includes(optionId);
      let next: string[];
      if (group.max === 1) next = has && group.min === 0 ? [] : [optionId];
      else if (has) next = chosen.filter((id) => id !== optionId);
      else if (chosen.length >= group.max) return now;
      else next = [...chosen, optionId];
      return { ...now, choices: { ...now.choices, [group.id]: next } };
    });
  };

  const submit = async () => {
    const short = groups.find((group) => (selection.choices[group.id]?.length ?? 0) < group.min);
    if (short) {
      setMissing(short.id);
      form.current?.querySelector(`[data-group="${short.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setSending(true);
    const done = await send(line ? { type: "edit", lineId: line.id, selection, quantity } : { type: "add", selection, quantity });
    setSending(false);
    if (!done) return;
    if (!line) justAdded.current = { itemId: item.id, quantity };
    // Go back the way the guest came, so the menu is where they left it.
    if (location.key !== "default") void navigate(-1);
    else void navigate(line ? "../basket" : "..", { replace: true });
  };

  return (
    <main>
      <form ref={form} className={styles.page} onSubmit={(event) => event.preventDefault()}>
        <Hero item={item} backTo={line ? "../basket" : ".."} toppings={options} />

        <div className={`column ${styles.sheet}`}>
          {item.label && <p className={styles.label}><DishLabel label={item.label} /></p>}
          <h1 className={styles.name}>{tr(item.name)}</h1>
          <p className={styles.description}>{tr(item.description)}</p>
          <Signs signs={signsFor(menu, selection)} named />
          <p className={styles.allergens}>
            {allergens.length > 0 && `${s.contains(allergens.join(", "))} `}
            {!allergensKnown(menu, selection) ? s.askAllergens : !allergens.length && s.noAllergens}
          </p>
          <p className={styles.tellStaff}>{s.tellStaff}</p>

          {groups.map((group) => (
            <Group
              key={group.id} group={group} chosen={selection.choices[group.id] ?? []} missing={missing === group.id}
              onChoose={(optionId) => choose(group, optionId)} money={money}
            />
          ))}

          <div className={styles.group}>
            <label htmlFor="note" className={styles.legend}>{s.noteTitle}</label>
            <textarea
              id="note" rows={2} maxLength={MAX_NOTE} placeholder={s.notePlaceholder} value={selection.note} className={styles.note}
              onChange={(event) => setSelection((now) => ({ ...now, note: event.target.value }))}
            />
            {selection.note.length > MAX_NOTE * 0.7 && <p className={styles.counter}>{selection.note.length}/{MAX_NOTE}</p>}
          </div>
        </div>

        <div className={styles.dock}>
          <div className={`column ${styles.actions}`}>
            <Stepper value={quantity} max={MAX_QUANTITY} what={tr(item.name)} onChange={(by) => setQuantity((now) => now + by)} />
            <button type="button" className={styles.submit} disabled={sending} onClick={() => void submit()}>
              <span>{line ? s.saveChanges : s.addToBasket}</span>
              <span className={styles.total}>{money(unit * quantity)}</span>
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}

const FULL = 306;
const SMALL = 138;

/** The dish stays in view while scrolling, so each topping can be seen landing on it. */
function Hero({ item, backTo, toppings }: { item: MenuItem; backTo: string; toppings: Option[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      ref.current?.style.setProperty("--shut", String(Math.min(1, Math.max(0, window.scrollY / (FULL - SMALL)))));
    };
    const onScroll = () => (frame ||= requestAnimationFrame(update));
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return (
    <div ref={ref} className={styles.hero} style={{ "--full": `${FULL}px`, "--small": `${SMALL}px` } as CSSProperties}>
      <div className={`column ${styles.back}`}><BackLink floating to={backTo} /></div>
      <DishPicture item={item} toppings={toppings} sizes="340px" eager className={styles.dish} />
    </div>
  );
}

interface GroupProps {
  group: OptionGroup;
  chosen: string[];
  missing: boolean;
  onChoose: (optionId: string) => void;
  money: (amount: number) => string;
}

function Group({ group, chosen, missing, onChoose, money }: GroupProps) {
  const { s, tr } = useI18n();
  const single = group.max === 1 && group.min === 1;
  const full = group.max > 1 && chosen.length >= group.max;
  const hint = useMemo(() => (missing ? s.chooseAtLeast(group.min) : group.hint && tr(group.hint)), [missing, s, group, tr]);
  return (
    <fieldset className={styles.group} data-group={group.id}>
      <legend>
        {tr(group.name)}
        {group.max > 1 && <span className={styles.count}>{s.chosenOf(chosen.length, group.max)}</span>}
      </legend>
      {hint && <p className={styles.hint} data-missing={missing || undefined} role={missing ? "alert" : undefined}>{hint}</p>}
      <div className={styles[group.display]}>
        {group.options.map((option) => {
          const on = chosen.includes(option.id);
          const price = option.price > 0 ? `+${money(option.price)}` : "";
          return (
            <label key={option.id} className={styles.option} data-on={on || undefined}>
              <input
                type={single ? "radio" : "checkbox"} name={group.id} value={option.id} checked={on}
                disabled={option.soldOut || (full && !on)} onChange={() => onChoose(option.id)} className="unseen"
              />
              {group.display === "list" && <span className={styles.mark} data-round={single || undefined}>{on && !single && <Icon name="check" size={15} strokeWidth={2.6} />}</span>}
              {option.image && <img src={option.image} alt="" width={72} height={72} loading="lazy" />}
              <span className={styles.optionName}>{tr(option.name)}</span>
              {(price || option.soldOut) && <span className={styles.optionPrice}>{option.soldOut ? s.soldOut : price}</span>}
              {group.display === "tiles" && on && <span className={styles.tick}><Icon name="check" size={14} strokeWidth={2.8} /></span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
