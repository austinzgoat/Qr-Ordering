import { describe, expect, it } from "vitest";
import { withLiveCodes } from "../restaurants/codes.ts";
import { directoryOf, restaurants } from "../restaurants/index.ts";

const secret = "a-secret-that-only-the-server-knows";
const [tondo] = withLiveCodes(restaurants, secret);
const open = (token: string, using = secret) => directoryOf(withLiveCodes(restaurants, using)).find("tondo", token)?.table.label;

describe("the codes in real QR links", () => {
  it("open the right table, each with its own code", () => {
    expect(tondo!.tables.map(({ token }) => open(token))).toEqual(restaurants[0]!.tables.map(({ label }) => label));
    expect(new Set(tondo!.tables.map(({ token }) => token)).size).toBe(tondo!.tables.length);
    for (const { token } of tondo!.tables) expect(token).toMatch(/^[2-9A-HJ-NP-Za-km-z]{16}$/);
  });

  it("cannot be read from the project's files, or made with another secret", () => {
    for (const { token } of restaurants[0]!.tables) expect(open(token)).toBeUndefined();
    for (const { token } of tondo!.tables) expect(open(token, `${secret}!`)).toBeUndefined();
  });

  it("change for one table only when that table gets a new token", () => {
    const [entry] = restaurants;
    const tables = entry!.tables.map((table, index) => (index === 3 ? { ...table, token: "aNewTokenForFour" } : table));
    const after = withLiveCodes([{ ...entry!, tables }], secret)[0]!.tables;
    expect(after.filter(({ token }, index) => token !== tondo!.tables[index]!.token).map(({ label }) => label)).toEqual(["4"]);
  });
});
