import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { ACTIVITY } from "../src/staff/activity.ts";
import { ko } from "../src/staff/text/ko.ts";
import { vi } from "../src/staff/text/vi.ts";

const used = new Set<string>(Object.values(ACTIVITY));
for (const file of globSync("src/staff/**/*.{ts,tsx}")) {
  for (const [, text] of readFileSync(file, "utf8").matchAll(/\bt\(\s*("(?:[^"\\]|\\.)*")/g)) used.add(JSON.parse(text!) as string);
}
const blanks = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([blank]) => blank).sort();

test.each([["Vietnamese", vi], ["Korean", ko]])("every text on the staff screens is there in %s, with the same blanks", (_, texts) => {
  expect([...used].filter((text) => !texts[text])).toEqual([]);
  expect(Object.keys(texts).filter((text) => !used.has(text))).toEqual([]);
  expect(Object.entries(texts).filter(([text, translated]) => blanks(text).join() !== blanks(translated).join())).toEqual([]);
});
