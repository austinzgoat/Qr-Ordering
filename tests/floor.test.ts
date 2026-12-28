import { describe, expect, it } from "vitest";
import { completePlan, type Place, type Plan, seatsOf, settlePlan, spaceOf, starterPlan, TABLE_SHAPES, topOf, turnPlan, turnPlanBack } from "../shared/floor.ts";
import { openRestaurant } from "./helpers.ts";

const tables = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `t${index + 1}` }));
const overlaps = ({ places, room }: Plan) => {
  const boxes = [
    ...Object.entries(places).map(([id, place]) => ({ id, x: place.x, y: place.y, ...spaceOf(place) })),
    ...room.things.filter(({ kind }) => !["area", "door", "window"].includes(kind)),
  ];
  return boxes.flatMap((one, index) => boxes.slice(index + 1)
    .filter((other) => Math.abs(one.x - other.x) < (one.width + other.width) / 2 - 0.2 && Math.abs(one.y - other.y) < (one.height + other.height) / 2 - 0.2)
    .map((other) => `${one.id} and ${other.id}`));
};

describe("the restaurant from above", () => {
  it("gives every table its own spot inside the room, however many there are", () => {
    for (const count of [1, 2, 5, 7, 12, 13, 30, 60, 100]) {
      const plan = starterPlan(tables(count));
      expect(Object.keys(plan.places)).toHaveLength(count);
      expect(overlaps(plan), `${count} tables`).toEqual([]);
      expect(settlePlan(plan), `${count} tables`).toEqual(plan);
      expect(plan.room.width).toBeLessThanOrEqual(400);
      expect(plan.room.height).toBeLessThanOrEqual(400);
    }
  });

  it("puts everyone at a table, nobody on top of another", () => {
    for (const shape of TABLE_SHAPES) {
      for (let seats = 1; seats <= 16; seats++) {
        const chairs = seatsOf({ shape, seats });
        expect(chairs).toHaveLength(seats);
        const close = chairs.some((one, index) => chairs.slice(index + 1).some((other) => Math.hypot(one.x - other.x, one.y - other.y) < 4.2));
        expect(close, `${shape} for ${seats}`).toBe(false);
        const { width, height } = topOf({ shape, seats });
        expect(chairs.every(({ x, y }) => Math.abs(x) <= width / 2 + 2.7 && Math.abs(y) <= height / 2 + 2.7)).toBe(true);
      }
    }
  });

  it("starts with tables of all kinds: sofas in the corners, a big round one, small ones for two", () => {
    const { places, room } = starterPlan(tables(12));
    const all = Object.values(places);
    expect(new Set(all.map(({ shape }) => shape)).size).toBe(6);
    expect(new Set(all.map(({ shape, seats, turn }) => `${shape} ${seats} ${turn}`)).size).toBe(12);
    expect(places.t3).toMatchObject({ shape: "round", seats: 8 });
    const corners = all.filter(({ shape }) => shape === "corner").map((place) => {
      const { width, height } = spaceOf(place);
      return [place.x + width / 2, place.y - height / 2, place.x - width / 2, place.y + height / 2].map((value) => Math.round(value));
    });
    expect([corners[0]!.slice(0, 2), corners[1]!.slice(2)]).toEqual([[room.width, 0], [0, room.height]]);
  });

  it("finds room for a new table, and makes the room bigger when it is full", () => {
    const plan = starterPlan(tables(12));
    const more = completePlan(tables(30), plan.room, plan.places);
    expect(overlaps(more)).toEqual([]);
    for (const { id } of tables(12)) expect(more.places[id]).toEqual(plan.places[id]);
    expect(more.room.height).toBeGreaterThan(plan.room.height);
    expect(settlePlan(more)).toEqual(more);
  });

  it("can be turned for a phone and back again", () => {
    const plan = starterPlan(tables(12));
    const turned = turnPlan(plan);
    expect([turned.room.width, turned.room.height]).toEqual([plan.room.height, plan.room.width]);
    expect(settlePlan(turned)).toEqual(turned);
    expect(overlaps(turned)).toEqual([]);
    expect(turnPlanBack(turned)).toEqual(plan);
  });

  it("is kept as the owner drew it, with nothing outside the walls", async () => {
    const { owner } = await openRestaurant();
    const load = async () => (await owner.get("/tables")).body as { room: Plan["room"]; tables: { id: string; label: string; place: Place }[] };
    const first = await load();
    const places = Object.fromEntries(first.tables.map(({ id, place }) => [id, place]));
    const three = first.tables[2]!;
    expect(three.place.shape).toBe("round");
    const door = { id: "d", kind: "door", x: 50, y: 3, width: 11, height: 1.5 };
    const drawn = { room: { width: 200, height: 100, things: [door] }, places: { ...places, [three.id]: { x: 399, y: 50, shape: "long", seats: 8, turn: 90 }, gone: three.place } };
    expect((await owner.send("PUT", "/room", drawn)).status).toBe(200);
    const saved = await load();
    expect(saved.room).toEqual({ width: 200, height: 100, things: [{ ...door, y: 0 }] });
    expect(saved.tables[2]!.place).toEqual({ x: 191.1, y: 50, shape: "long", seats: 8, turn: 90 });
    expect(saved.tables[0]!.place).toEqual(places[first.tables[0]!.id]);

    await owner.post("/tables", { labels: ["13"] });
    const more = await load();
    expect(more.tables.at(-1)!.place.seats).toBeGreaterThan(0);
    expect(more.tables[2]!.place).toEqual(saved.tables[2]!.place);
    for (const wrong of [{ room: { ...drawn.room, width: 5 } }, { places: { t1: { ...three.place, seats: 0 } } }, { places: { t1: { ...three.place, shape: "star" } } }]) {
      expect((await owner.send("PUT", "/room", { ...drawn, ...wrong })).status, JSON.stringify(wrong).slice(0, 60)).toBe(422);
    }
  });
});
