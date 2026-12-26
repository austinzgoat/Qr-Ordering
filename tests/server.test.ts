import { describe, expect, it } from "vitest";
import { createApp } from "../server/app.ts";
import { MAX_GUESTS } from "../shared/session.ts";
import { one, setup } from "./helpers.ts";

const table = `/api/tables/tondo/${one}`;

describe("the web server on a public address", () => {
  it("slows down one address without holding up the others", async () => {
    const app = createApp(setup().service, { addressOf: (c) => c.req.header("X-Test") ?? "", perMinute: 3 });
    const ask = async (from: string) => (await app.request(table, { headers: { "X-Test": from } })).status;
    expect([await ask("a"), await ask("a"), await ask("a"), await ask("a")]).toEqual([200, 200, 200, 429]);
    expect(await ask("b")).toBe(200);
    expect((await app.request("/api/health")).status).toBe(200);
  });

  it("keeps the table's private code out of other sites and search engines", async () => {
    const { headers } = await createApp(setup().service).request(table);
    expect(headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(headers.get("X-Robots-Tag")).toBe("noindex");
    expect(headers.get("Content-Security-Policy")).toContain("default-src 'self'");
  });

  it("stops letting phones join when a table is impossibly full, but knows the ones already there", async () => {
    const { phone } = setup();
    for (let n = 0; n < MAX_GUESTS; n++) await phone(`guest-${n}-abc`);
    await expect(phone("one-too-many")).rejects.toMatchObject({ code: "tooMany" });
    expect((await phone("guest-7-abc")).guest).toBe(8);
  });

  it("closes a live connection properly, so its place is free again", async () => {
    const app = createApp(setup().service);
    for (let n = 0; n < MAX_GUESTS + 5; n++) {
      const stop = new AbortController();
      const response = await app.request(`${table}/events`, { signal: stop.signal });
      expect(response.status).toBe(200);
      await response.body!.cancel();
      stop.abort();
    }
  });
});
