import type { Allergen, Category, Menu, MenuItem, Money, Option, OptionGroup, Selection, Sign } from "./types.ts";
import { OrderingError } from "./types.ts";

export const MAX_NOTE = 200;
export const MAX_QUANTITY = 20;
export const MAX_LINES = 60;

export function groupsOf(menu: Menu, item: MenuItem): OptionGroup[] {
  return item.groups.map((id) => menu.groups[id]).filter((g): g is OptionGroup => Boolean(g));
}

export const categoryOf = (menu: Menu, itemId: string): Category | undefined =>
  menu.categories.find((category) => category.items.includes(itemId));

/** What is chosen when the dish opens. Something that ran out is not, so the guest picks another. */
export function defaultSelection(menu: Menu, item: MenuItem): Selection {
  const choices: Selection["choices"] = {};
  for (const group of groupsOf(menu, item)) {
    choices[group.id] = group.defaults.filter((id) => !group.options.find((option) => option.id === id)?.soldOut);
  }
  return { itemId: item.id, choices, note: "" };
}

/** Sold out itself, or because nothing is left of something it cannot do without. */
export const isSoldOut = (menu: Menu, item: MenuItem): boolean =>
  Boolean(item.soldOut) || groupsOf(menu, item).some((group) => group.options.filter((option) => !option.soldOut).length < group.min);

export function chosenOptions(menu: Menu, selection: Selection): Option[] {
  const item = menu.items[selection.itemId];
  if (!item) return [];
  return groupsOf(menu, item).flatMap((group) =>
    group.options.filter((option) => selection.choices[group.id]?.includes(option.id)),
  );
}

export function unitPrice(menu: Menu, selection: Selection): Money {
  const item = menu.items[selection.itemId];
  if (!item) return 0;
  return chosenOptions(menu, selection).reduce((sum, option) => sum + option.price, item.price);
}

/** Allergens in the dish as chosen. */
export function allergensIn(menu: Menu, selection: Selection): Allergen[] {
  const item = menu.items[selection.itemId];
  const all = [item, ...chosenOptions(menu, selection)].flatMap((food) => food?.allergens ?? []);
  return [...new Set(all)];
}

/** False while the restaurant has not filled in the allergens of the dish or of something chosen with it. */
export const allergensKnown = (menu: Menu, selection: Selection): boolean =>
  Boolean(menu.items[selection.itemId]?.allergens) && chosenOptions(menu, selection).every((option) => option.allergens);

export function signsFor(menu: Menu, selection: Selection): Sign[] {
  const item = menu.items[selection.itemId];
  if (!item) return [];
  const foods = [item, ...chosenOptions(menu, selection)];
  const signs: Sign[] = [];
  if (foods.every((food) => food.diet === "vegan")) signs.push("vegan");
  else if (foods.every((food) => food.diet)) signs.push("vegetarian");
  if (allergensKnown(menu, selection) && !allergensIn(menu, selection).includes("gluten")) signs.push("glutenFree");
  if (foods.some((food) => food.spicy)) signs.push("spicy");
  return signs;
}

/** The sign a dish does not have as listed but can get by picking a different option, such as a gluten-free crust. */
export function optionThatGives(menu: Menu, item: MenuItem, sign: Sign): Option | undefined {
  const base = defaultSelection(menu, item);
  if (signsFor(menu, base).includes(sign)) return undefined;
  for (const group of groupsOf(menu, item)) {
    if (group.max !== 1) continue;
    for (const option of group.options) {
      if (option.soldOut) continue;
      const tried = { ...base, choices: { ...base.choices, [group.id]: [option.id] } };
      if (signsFor(menu, tried).includes(sign)) return option;
    }
  }
  return undefined;
}

export function matchesSigns(menu: Menu, item: MenuItem, wanted: Sign[]): boolean {
  const has = signsFor(menu, defaultSelection(menu, item));
  return wanted.every(
    (sign) =>
      has.includes(sign) ||
      (sign === "vegetarian" && has.includes("vegan")) ||
      (sign === "glutenFree" && optionThatGives(menu, item, sign) !== undefined),
  );
}

/** Rejects anything a customer's phone could not honestly have sent, and tidies the rest. */
export function checkSelection(menu: Menu, selection: Selection): Selection {
  const item = menu.items[selection.itemId];
  if (!item) throw new OrderingError("invalid");
  if (isSoldOut(menu, item)) throw new OrderingError("soldOut");
  const choices: Selection["choices"] = {};
  for (const group of groupsOf(menu, item)) {
    const wanted = new Set(selection.choices[group.id] ?? []);
    const options = group.options.filter((option) => wanted.has(option.id));
    if (options.length !== wanted.size || options.length < group.min || options.length > group.max) {
      throw new OrderingError("invalid");
    }
    if (options.some((option) => option.soldOut)) throw new OrderingError("soldOut");
    choices[group.id] = options.map((option) => option.id);
  }
  const note = selection.note.replace(/\s+/g, " ").trim().slice(0, MAX_NOTE);
  return { itemId: item.id, choices, note };
}

const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").normalize("NFC").toLowerCase();

/** Finds dishes by name, description or category in any language, with or without Vietnamese accents. */
export function searchMenu(menu: Menu, query: string): MenuItem[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = menu.categories
    .flatMap((category) => category.items.map((id) => ({ category, item: menu.items[id] })))
    .flatMap(({ category, item }) => {
      if (!item) return [];
      const names = plain(Object.values(item.name).join(" "));
      const rest = plain([...Object.values(item.description), ...Object.values(item.keywords ?? {}), ...Object.values(category.name)].join(" "));
      if (!words.every((word) => names.includes(word) || rest.includes(word))) return [];
      return [{ item, rank: words.every((word) => names.includes(word)) ? 0 : 1 }];
    });
  return scored.sort((a, b) => a.rank - b.rank).map(({ item }) => item);
}
