import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../server/app.ts";
import { FileStore } from "../server/store.ts";
import type { Command, Review } from "../shared/types.ts";
import { one, pick, restaurant, setup } from "./helpers.ts";

const review = (change: Partial<Review> = {}): Command => ({ type: "review", review: { stars: 5, name: "Ana", text: "Lovely", ...change } });

async function ordered(kit = setup()) {
  const ana = await kit.phone("guest-aaa");
  const view = await ana.run({ type: "add", selection: pick("cola"), quantity: 1 });
  await ana.run({ type: "placeOrder", seenBasket: view.basketRevision });
  return { ...kit, ana };
}

describe("reviews", () => {
  it("needs an order first", async () => {
    const ana = await setup().phone("guest-aaa");
    await expect(ana.run(review())).rejects.toMatchObject({ code: "invalid" });
  });

  it("takes one from each phone, and tells the others nothing of what it says", async () => {
    const { ana, phone } = await ordered();
    const ben = await phone("guest-bbb");
    const view = await ana.run(review({ text: "Slow service" }));
    expect(view.guests.map((guest) => guest.reviewed)).toEqual([true, false]);
    expect(JSON.stringify(view)).not.toMatch(/Slow service|Ana/);
    await expect(ana.run(review())).rejects.toMatchObject({ code: "invalid" });
    expect((await ben.run(review())).guests.map((guest) => guest.reviewed)).toEqual([true, true]);
  });

  it("accepts stars alone, and nothing outside 1 to 5 or longer than the limits", async () => {
    const { ana } = await ordered();
    for (const wrong of [{ stars: 0 }, { stars: 6 }, { stars: 2.5 }, { stars: NaN }, { name: "x".repeat(61) }, { text: "x".repeat(1001) }]) {
      await expect(ana.run(review(wrong))).rejects.toMatchObject({ code: "invalid" });
    }
    expect((await ana.run(review({ stars: 1, name: " ", text: "" }))).guests[0]!.reviewed).toBe(true);
  });

  it("does not keep the table open for longer", async () => {
    const { ana, clock, phone } = await ordered();
    clock.now += (restaurant.tableIdleMinutes - 1) * 60_000;
    await ana.run(review());
    clock.now += 2 * 60_000;
    expect((await phone("guest-ccc")).view.orders).toEqual([]);
  });

  it("is written to disk once, and stays there", async () => {
    const folder = mkdtempSync(join(tmpdir(), "qr-"));
    try {
      const store = new FileStore(join(folder, "tables.json"));
      const { ana } = await ordered(setup(store));
      await ana.run(review({ name: " Ana ", stars: 4 }), "command-1");
      await ana.run(review({ name: " Ana ", stars: 4 }), "command-1");
      await ana.run({ type: "add", selection: pick("cola"), quantity: 1 });
      store.flush();
      const lines = readFileSync(join(folder, "reviews.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
      expect(lines).toEqual([expect.objectContaining({ guest: 1, stars: 4, name: "Ana", text: "Lovely", sentAt: expect.any(String) })]);
      expect(lines[0].table).toMatch(/^tondo\//);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("goes through the web server, which turns away anything malformed", async () => {
    const { ana, service } = await ordered();
    const app = createApp(service);
    const post = (command: unknown, commandId: string) =>
      app.request(`/api/tables/tondo/${one}/commands`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId: "guest-aaa", sessionId: ana.view.sessionId, commandId, command }),
      });
    expect((await post({ type: "review", review: { stars: "5", name: "", text: "" } }, "command-1")).status).toBe(422);
    expect((await post({ type: "review", review: { stars: 9, name: "", text: "" } }, "command-2")).status).toBe(422);
    expect((await post(review(), "command-3")).status).toBe(200);
  });
});
