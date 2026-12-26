import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { restaurants } from "../restaurants/index.ts";
import {
  allergensIn, checkSelection, defaultSelection, groupsOf, matchesSigns, optionThatGives, searchMenu, signsFor, unitPrice,
} from "../shared/menu.ts";
import { LANGUAGES, type Text } from "../shared/types.ts";
import { menu, pick } from "./helpers.ts";

describe.each(restaurants)("$restaurant.name menu data", ({ restaurant, tables }) => {
  const { items, categories, groups } = restaurant.menu;

  it("points only at things that exist, each dish in exactly one category", () => {
    const listed = categories.flatMap((category) => category.items);
    expect(listed.toSorted()).toEqual(Object.keys(items).toSorted());
    for (const item of Object.values(items)) for (const id of item.groups) expect(groups).toHaveProperty(id);
  });

  it("opens every dish with a valid choice", () => {
    for (const item of Object.values(items)) {
      expect(() => checkSelection(restaurant.menu, defaultSelection(restaurant.menu, item))).not.toThrow();
    }
  });

  it("has every text in every language", () => {
    const texts: Text[] = [
      ...categories.map((c) => c.name),
      ...Object.values(items).flatMap((i) => [i.name, i.description]),
      ...Object.values(groups).flatMap((g) => [g.name, ...(g.hint ? [g.hint] : []), ...g.options.map((o) => o.name)]),
    ];
    for (const text of texts) for (const language of LANGUAGES) expect(text[language].trim(), JSON.stringify(text)).not.toBe("");
  });

  it("has every picture", () => {
    const files = [
      restaurant.logo,
      ...Object.values(items).flatMap((i) => [360, 600, 880].map((width) => `${i.image}-${width}.webp`)),
      ...Object.values(groups).flatMap((g) => g.options.flatMap((o) => [o.image, o.layer])).filter((f) => f !== undefined),
    ];
    expect(files.filter((file) => !existsSync(`public${file}`))).toEqual([]);
  });

  it("gives every table its own unguessable link", () => {
    expect(new Set(tables.map((table) => table.token)).size).toBe(tables.length);
    for (const table of tables) expect(table.token.length).toBeGreaterThanOrEqual(16);
  });
});

describe("prices", () => {
  it("adds every chosen option", () => {
    expect(unitPrice(menu, pick("margherita"))).toBe(159_000);
    const loaded = pick("margherita", { choices: { size: ["large"], crust: ["stuffed"], extras: ["corn", "beef"], dips: ["tomato"] } });
    expect(unitPrice(menu, loaded)).toBe(159_000 + 60_000 + 45_000 + 15_000 + 50_000 + 10_000);
  });
});

describe("signs", () => {
  it("follow what the customer actually picks", () => {
    expect(signsFor(menu, pick("margherita"))).toEqual(["vegetarian"]);
    expect(signsFor(menu, pick("margherita", { choices: { extras: ["pepperoni"] } }))).toEqual([]);
    expect(signsFor(menu, pick("marinara"))).toEqual(["vegan"]);
    expect(signsFor(menu, pick("marinara", { choices: { extras: ["mozzarella"] } }))).toEqual(["vegetarian"]);
    expect(signsFor(menu, pick("marinara", { choices: { crust: ["gluten-free"], extras: ["chilli"] } }))).toEqual(["vegan", "glutenFree", "spicy"]);
    expect(signsFor(menu, pick("cappuccino", { choices: { milk: ["oat"] } }))).toEqual(["vegan"]);
  });

  it("add the allergens of what the customer picks", () => {
    expect(allergensIn(menu, pick("margherita"))).not.toContain("crustaceans");
    expect(allergensIn(menu, pick("margherita", { choices: { extras: ["prawn"] } }))).toEqual(expect.arrayContaining(["milk", "gluten", "crustaceans"]));
  });

  it("offers pizzas to people who need gluten-free, naming the crust to choose", () => {
    const pizza = menu.items.margherita!;
    expect(matchesSigns(menu, pizza, ["glutenFree"])).toBe(true);
    expect(optionThatGives(menu, pizza, "glutenFree")?.id).toBe("gluten-free");
    expect(matchesSigns(menu, menu.items.focaccia!, ["glutenFree"])).toBe(false);
  });

  it("shows vegan dishes to vegetarians but not the reverse", () => {
    expect(matchesSigns(menu, menu.items.marinara!, ["vegetarian"])).toBe(true);
    expect(matchesSigns(menu, menu.items.margherita!, ["vegan"])).toBe(false);
  });
});

describe("checking a selection", () => {
  it("rejects unknown dishes, unknown options, too many and too few", () => {
    const bad = [
      { ...pick("margherita"), itemId: "nope" },
      pick("margherita", { choices: { extras: ["gold"] } }),
      pick("margherita", { choices: { crust: [] } }),
      pick("margherita", { choices: { size: ["regular", "large"] } }),
      pick("margherita", { choices: { extras: ["mozzarella", "pepperoni", "mushroom", "olives", "onion", "peppers", "corn"] } }),
    ];
    for (const selection of bad) expect(() => checkSelection(menu, selection)).toThrow("invalid");
  });

  it("tidies the note", () => {
    const checked = checkSelection(menu, pick("margherita", { note: "  well \n done ".repeat(60) }));
    expect(checked.note.length).toBeLessThanOrEqual(200);
    expect(checked.note).toMatch(/^well done well/);
  });

  it("rejects what has sold out", () => {
    const changed = structuredClone(menu);
    changed.items.margherita!.soldOut = true;
    changed.groups.extras!.options[0]!.soldOut = true;
    expect(() => checkSelection(changed, pick("margherita"))).toThrow("soldOut");
    expect(() => checkSelection(changed, pick("pepperoni", { choices: { extras: ["mozzarella"] } }))).toThrow("soldOut");
  });
});

describe("search", () => {
  const ids = (query: string) => searchMenu(menu, query).map((item) => item.id);
  it("works in all three languages, without needing Vietnamese accents", () => {
    expect(ids("salami")[0]).toBe("hot-honey");
    expect(ids("tra dao")).toEqual(["peach-tea"]);
    expect(ids("새우")).toEqual(["prawn"]);
    expect(ids("dau")).toContain("caprese");
    for (const coffee of ["coffee", "ca phe", "커피"]) expect(ids(coffee)).toEqual(expect.arrayContaining(["espresso", "cappuccino", "iced-latte"]));
    expect(ids("zzz")).toEqual([]);
    expect(ids("  ")).toEqual([]);
  });
  it("puts name matches first", () => {
    expect(ids("basil")[0]).toBe("lemonade");
  });
});

it("groups are listed in menu order", () => {
  expect(groupsOf(menu, menu.items.margherita!).map((group) => group.id)).toEqual(["size", "crust", "extras", "dips"]);
});
