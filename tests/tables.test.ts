import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FileStore } from "../server/store.ts";
import type { TableView } from "../shared/types.ts";
import { pick, restaurant, setup, two } from "./helpers.ts";

const add = (itemId: string, quantity = 1, change = {}) => ({ type: "add" as const, selection: pick(itemId, change), quantity });

describe("one table, several phones", () => {
  it("shares one basket and tells every phone about each change", async () => {
    const { service, phone } = setup();
    const a = await phone("guest-aaa");
    const b = await phone("guest-bbb");
    expect([a.guest, b.guest]).toEqual([1, 2]);
    const seen = vi.fn<(view: TableView) => void>();
    const stop = service.subscribe("tondo", (await import("./helpers.ts")).one, seen);
    await a.run(add("margherita"));
    const view = await b.run(add("cola", 2));
    expect(view.basket.map((line) => [line.itemId, line.quantity, line.guest])).toEqual([["margherita", 1, 1], ["cola", 2, 2]]);
    expect(seen).toHaveBeenCalledTimes(2);
    expect(seen.mock.lastCall![0]).toEqual(view);
    stop();
    await a.run(add("cola"));
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it("keeps tables apart and hides private guest ids", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    await a.run(add("margherita"));
    const other = await phone("guest-ccc", two);
    expect(other.view.basket).toEqual([]);
    expect(JSON.stringify((await phone("guest-bbb")).view)).not.toContain("guest-aaa");
  });

  it("recognises a phone after a refresh", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    await a.run({ type: "setMode", mode: "takeAway" });
    const again = await phone("guest-aaa");
    expect(again.guest).toBe(1);
    expect(again.view.guests).toEqual([{ number: 1, mode: "takeAway", reviewed: false }]);
  });

  it("merges the same dish from one person, but not from two people or with a different note", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    const b = await phone("guest-bbb");
    await a.run(add("cola"));
    await a.run(add("cola"));
    await b.run(add("cola"));
    const view = await a.run(add("cola", 1, { note: "no straw" }));
    expect(view.basket.map((line) => line.quantity)).toEqual([2, 1, 1]);
  });

  it("counts both taps when two phones press plus together", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    const b = await phone("guest-bbb");
    const lineId = (await a.run(add("cola"))).basket[0]!.id;
    await Promise.all([a.run({ type: "changeQuantity", lineId, by: 1 }), b.run({ type: "changeQuantity", lineId, by: 1 })]);
    expect((await phone("guest-aaa")).view.basket[0]!.quantity).toBe(3);
    const view = await a.run({ type: "changeQuantity", lineId, by: -3 });
    expect(view.basket).toEqual([]);
  });

  it("carries out a retried command once", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    await a.run(add("cola"), "command-1");
    const view = await a.run(add("cola"), "command-1");
    expect(view.basket[0]!.quantity).toBe(1);
  });

  it("edits a dish in place and says when someone else already removed it", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    const b = await phone("guest-bbb");
    const lineId = (await a.run(add("margherita"))).basket[0]!.id;
    const edited = await b.run({ type: "edit", lineId, selection: pick("margherita", { choices: { extras: ["corn"] } }), quantity: 2 });
    expect(edited.basket[0]).toMatchObject({ id: lineId, quantity: 2, guest: 1, choices: { extras: ["corn"] } });
    await a.run({ type: "remove", lineId });
    await expect(b.run({ type: "changeQuantity", lineId, by: 1 })).rejects.toMatchObject({ code: "lineGone" });
  });

  it("refuses silly quantities", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    await expect(a.run(add("cola", 0))).rejects.toMatchObject({ code: "invalid" });
    await expect(a.run(add("cola", 1.5))).rejects.toMatchObject({ code: "invalid" });
    await expect(a.run(add("cola", 21))).rejects.toMatchObject({ code: "tooMany" });
  });
});

describe("placing an order", () => {
  it("fixes prices, empties the basket and lets the table order more", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    const b = await phone("guest-bbb");
    await a.run({ type: "setMode", mode: "dineIn" });
    await b.run({ type: "setMode", mode: "takeAway" });
    await a.run(add("margherita", 2, { choices: { extras: ["corn"] } }));
    const ready = await b.run(add("cola"));
    const placed = await a.run({ type: "placeOrder", seenBasket: ready.basketRevision });
    expect(placed.basket).toEqual([]);
    expect(placed.orders).toHaveLength(1);
    expect(placed.orders[0]).toMatchObject({ number: 1, guest: 1, total: 2 * (159_000 + 15_000) + 29_000 });
    expect(placed.orders[0]!.lines.map((line) => line.mode)).toEqual(["dineIn", "takeAway"]);
    const more = await b.run(add("tiramisu"));
    const second = await b.run({ type: "placeOrder", seenBasket: more.basketRevision });
    expect(second.orders.map((order) => order.number)).toEqual([1, 2]);
  });

  it("stops when the basket changed after this phone last saw it", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    const b = await phone("guest-bbb");
    const seen = await a.run(add("margherita"));
    await b.run(add("cola"));
    await expect(a.run({ type: "placeOrder", seenBasket: seen.basketRevision })).rejects.toMatchObject({ code: "basketChanged" });
  });

  it("is not stopped by someone merely joining the table", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    const seen = await a.run(add("margherita"));
    const late = await phone("guest-late");
    await late.run({ type: "setMode", mode: "dineIn" });
    expect((await a.run({ type: "placeOrder", seenBasket: seen.basketRevision })).orders).toHaveLength(1);
  });

  it("sends one order when two phones press the button together", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    const b = await phone("guest-bbb");
    const { basketRevision: seenBasket } = await a.run(add("margherita"));
    const results = await Promise.allSettled([a.run({ type: "placeOrder", seenBasket }), b.run({ type: "placeOrder", seenBasket })]);
    expect(results.map((result) => result.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect((await phone("guest-aaa")).view.orders).toHaveLength(1);
  });

  it("does not send an empty basket, and a retry returns the same order", async () => {
    const { phone } = setup();
    const a = await phone("guest-aaa");
    await expect(a.run({ type: "placeOrder", seenBasket: 1 })).rejects.toMatchObject({ code: "basketEmpty" });
    const { basketRevision: seenBasket } = await a.run(add("cola"));
    await a.run({ type: "placeOrder", seenBasket }, "command-order");
    expect((await a.run({ type: "placeOrder", seenBasket }, "command-order")).orders).toHaveLength(1);
  });

  it("restarts order numbers each day", async () => {
    const { phone, clock } = setup();
    const order = async (guest: string) => {
      const a = await phone(guest);
      const { basketRevision: seenBasket } = await a.run(add("cola"));
      return (await a.run({ type: "placeOrder", seenBasket })).orders.at(-1)!.number;
    };
    expect([await order("guest-aaa"), await order("guest-aaa")]).toEqual([1, 2]);
    clock.now += 24 * 3600_000;
    expect(await order("guest-aaa")).toBe(1);
  });

  it("starts the day at the restaurant's own midnight", async () => {
    const { phone, clock } = setup();
    vi.spyOn(restaurant, "timeZone", "get").mockReturnValue("Asia/Seoul");
    const order = async () => {
      const a = await phone("guest-aaa");
      const { basketRevision: seenBasket } = await a.run(add("cola"));
      return (await a.run({ type: "placeOrder", seenBasket })).orders.at(-1)!.number;
    };
    clock.now = Date.parse("2027-01-05T23:30:00+09:00");
    expect(await order()).toBe(1);
    clock.now = Date.parse("2027-01-06T00:30:00+09:00");
    expect(await order()).toBe(1);
    clock.now = Date.parse("2027-01-06T09:30:00+09:00");
    expect(await order()).toBe(2);
    vi.restoreAllMocks();
  });

  it("keeps placed orders on disk after a restart and after the table is cleared", async () => {
    const folder = mkdtempSync(join(tmpdir(), "orders-"));
    const file = join(folder, "tables.json");
    const { phone, clock, store } = setup(new FileStore(file));
    const a = await phone("guest-aaa");
    const { basketRevision: seenBasket } = await a.run(add("cola"));
    const placed = await a.run({ type: "placeOrder", seenBasket });
    await a.run(add("fries"));
    store.flush();

    const later = setup(new FileStore(file));
    expect((await later.phone("guest-aaa")).view.basket).toHaveLength(1);
    later.clock.now = clock.now + 200 * 60_000;
    expect((await later.phone("guest-new")).view.orders).toEqual([]);
    later.store.flush();
    const kept = readFileSync(join(folder, "orders.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
    expect(kept).toEqual([{ table: "tondo/t1", sessionId: placed.sessionId, ...placed.orders[0] }]);
    rmSync(folder, { recursive: true });
  });
});

describe("a table between guests", () => {
  it("starts fresh after a long quiet spell and turns away the old phone", async () => {
    const { phone, clock } = setup();
    const a = await phone("guest-aaa");
    await a.run(add("margherita"));
    clock.now += 181 * 60_000;
    await expect(a.run(add("cola"))).rejects.toMatchObject({ code: "sessionEnded" });
    const next = await phone("guest-new");
    expect(next.guest).toBe(1);
    expect(next.view.basket).toEqual([]);
  });

  it("does not open for a wrong link", async () => {
    const { service } = setup();
    await expect(service.join("tondo", "wrong", "guest-aaa")).rejects.toMatchObject({ code: "unknownTable" });
    await expect(service.join("nobody", two, "guest-aaa")).rejects.toMatchObject({ code: "unknownTable" });
  });
});
