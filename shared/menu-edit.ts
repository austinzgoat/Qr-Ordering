import type { Category, Menu, MenuItem, OptionGroup } from "./types.ts";

/** Changes to a menu, each giving back a new menu in which everything still points at something that exists. */

export function putItem(menu: Menu, item: MenuItem, categoryId: string): Menu | undefined {
  if (!menu.categories.some(({ id }) => id === categoryId) || item.groups.some((id) => !menu.groups[id])) return undefined;
  const categories = menu.categories.map((category) => {
    const has = category.items.includes(item.id);
    if (category.id === categoryId) return has ? category : { ...category, items: [...category.items, item.id] };
    return has ? { ...category, items: category.items.filter((id) => id !== item.id) } : category;
  });
  return { ...menu, categories, items: { ...menu.items, [item.id]: item } };
}

export function removeItem(menu: Menu, id: string): Menu {
  const { [id]: _gone, ...items } = menu.items;
  return { ...menu, items, categories: menu.categories.map((category) => ({ ...category, items: category.items.filter((item) => item !== id) })) };
}

/** Puts a dish in front of another one of its category, or at the end. */
export function moveItem(menu: Menu, id: string, before: string | null): Menu | undefined {
  const category = menu.categories.find(({ items }) => items.includes(id));
  if (!category || before === id || (before !== null && !category.items.includes(before))) return undefined;
  const items = category.items.filter((item) => item !== id);
  items.splice(before === null ? items.length : items.indexOf(before), 0, id);
  return { ...menu, categories: menu.categories.map((each) => (each === category ? { ...category, items } : each)) };
}

/** How the choices are drawn follows from what they are, so nobody has to decide it. */
function displayOf(group: OptionGroup): OptionGroup["display"] {
  if (group.options.length > 3 && group.options.every((option) => option.image)) return "tiles";
  const short = group.options.every((option) => Object.values(option.name).every((name) => name.length <= 16));
  if (group.display === "segments" || group.options.every((option) => !option.price)) {
    if (group.min === 1 && group.max === 1 && group.options.length > 1 && group.options.length <= 3 && short) return "segments";
  }
  return "list";
}

export function putGroup(menu: Menu, group: OptionGroup): Menu | undefined {
  const ids = group.options.map(({ id }) => id);
  const fits = ids.length > 0 && new Set(ids).size === ids.length && group.min <= group.max && group.max <= ids.length
    && group.defaults.length <= group.max && group.defaults.every((id) => ids.includes(id));
  if (!fits) return undefined;
  return { ...menu, groups: { ...menu.groups, [group.id]: { ...group, display: displayOf(group) } } };
}

export function removeGroup(menu: Menu, id: string): Menu {
  const { [id]: _gone, ...groups } = menu.groups;
  const items = Object.fromEntries(Object.entries(menu.items).map(([key, item]) => [key, { ...item, groups: item.groups.filter((group) => group !== id) }]));
  return { ...menu, groups, items };
}

/** Names and order of the categories and of the dishes in them. Dishes can move, but none may get lost or appear twice. */
export function putCategories(menu: Menu, categories: Category[]): Menu | undefined {
  const listed = categories.flatMap(({ items }) => items).toSorted();
  const known = Object.keys(menu.items).toSorted();
  const ids = categories.map(({ id }) => id);
  if (listed.join("\n") !== known.join("\n") || new Set(ids).size !== ids.length) return undefined;
  return { ...menu, categories };
}
