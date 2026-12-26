/**
 * Makes the QR codes for a restaurant's tables.
 *
 *   npm run qr -- tondo --url https://order.example.com      codes for every table
 *   npm run qr -- tondo --add "13" "Terrace 1" --url …       adds tables first
 *   npm run qr -- tondo --replace "4" --url …                gives table 4 a new code; its old one stops working
 *   npm run qr -- tondo 1 2 3 --url …                        only these tables
 *   npm run qr -- tondo 1 2 3 --preview https://…            codes that open the preview page instead of the real site
 *
 * With --url, TABLE_SECRET must be set to the same secret as on the server, or the codes would not open there.
 *
 * Writes to qr-cards/<restaurant>/ (or <restaurant>-preview/): one SVG per table, and cards.html to print and cut out.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import QRCode from "qrcode";
import { isStrongSecret, newToken, withLiveCodes } from "../restaurants/codes.ts";
import { restaurants } from "../restaurants/index.ts";
import type { Language, Restaurant, Table } from "../shared/types.ts";
import { en } from "../src/i18n/en.ts";
import { ko } from "../src/i18n/ko.ts";
import { vi } from "../src/i18n/vi.ts";

const STRINGS = { en, vi, ko };
const SCAN: Record<Language, string> = { en: "Scan to order", vi: "Quét mã để gọi món", ko: "스캔하고 주문하세요" };

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { url: { type: "string" }, preview: { type: "string" }, add: { type: "boolean" }, replace: { type: "boolean" } },
});
const [slug, ...labels] = positionals;
const entry = restaurants.find(({ restaurant }) => restaurant.slug === slug);
if (!entry) stop(`Name a restaurant: ${restaurants.map(({ restaurant }) => restaurant.slug).join(", ")}`);
if (values.add && values.replace) stop("Use either --add or --replace, not both.");
if (values.preview && (values.url || values.add || values.replace)) stop("--preview only goes with the names of tables.");
if ((values.add || values.replace) && !labels.length) stop("Which tables? For example: --add \"13\"");

const secret = process.env.TABLE_SECRET;
if (values.url && !isStrongSecret(secret)) stop("Set TABLE_SECRET to the same secret as on the server. The links are made from it.");

const { restaurant } = entry;
const changing = values.add || values.replace;
const tables: Table[] = structuredClone(entry.tables);
for (const label of changing ? labels : []) {
  const known = tables.find((table) => table.label === label);
  if (values.add) {
    if (known) stop(`There is already a table ${label}.`);
    const next = Math.max(0, ...tables.map((table) => Number(table.id.slice(1)) || 0)) + 1;
    tables.push({ id: `t${next}`, label, token: newToken() });
  } else {
    if (!known) stop(`There is no table ${label}.`);
    known.token = newToken();
  }
}
if (changing) await writeFile(`restaurants/${slug}/tables.json`, `${JSON.stringify(tables, null, 2)}\n`);

const linked = values.url ? withLiveCodes([{ restaurant, tables }], secret!)[0]!.tables : tables;
const chosen = changing || !labels.length ? linked : labels.map((label) => linked.find((table) => table.label === label) ?? stop(`There is no table ${label}.`));

const base = baseUrl(values.preview ?? values.url);
const address = (table: Table) => (values.preview ? `${base}#table-${encodeURIComponent(table.label)}` : `${base}/t/${restaurant.slug}/${table.token}`);
const folder = join("qr-cards", values.preview ? `${restaurant.slug}-preview` : restaurant.slug);
await rm(folder, { recursive: true, force: true });
await mkdir(folder, { recursive: true });

const cards: string[] = [];
for (const table of chosen) {
  const svg = await QRCode.toString(address(table), { type: "svg", errorCorrectionLevel: "M", margin: 4 });
  const file = `table-${table.label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}.svg`;
  await writeFile(join(folder, file), svg);
  cards.push(card(restaurant, table, svg));
}
await writeFile(join(folder, "cards.html"), await sheet(restaurant, cards));
console.log(`${chosen.length} tables. Open ${folder}/cards.html and print it, or use the SVG files in the same folder.`);

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function baseUrl(given: string | undefined): string {
  if (given) {
    const url = URL.canParse(given) ? new URL(given) : stop(`${given} is not a full address. It should look like https://order.example.com`);
    return url.href.replace(/\/+$/, "");
  }
  const address = Object.values(networkInterfaces()).flat().find((net) => net?.family === "IPv4" && !net.internal)?.address ?? "localhost";
  const url = `http://${address}:5173`;
  console.warn(`No --url given, so these codes open ${url}. They only work for testing with "npm run dev" on the same wifi. Do not print them.`);
  return url;
}

function card({ name, languages, defaultLanguage }: Restaurant, table: Table, svg: string): string {
  const ordered = [defaultLanguage, ...languages.filter((language) => language !== defaultLanguage)];
  return `<article>
    <img class="logo" src="LOGO" alt="${escape(name)}">
    <p class="table">${escape(STRINGS[defaultLanguage].table(table.label))}</p>
    <div class="code">${svg}</div>
    ${ordered.map((language) => `<p lang="${language}" class="scan">${SCAN[language]}</p>`).join("")}
  </article>`;
}

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
}

async function sheet({ name, logo, theme }: Restaurant, cards: string[]): Promise<string> {
  const body = cards.join("\n");
  const [tokens, image, fonts] = await Promise.all([
    readFile("src/styles/tokens.css", "utf8"),
    readFile(join("public", logo), "base64"),
    embedFonts(`${body}${name}`),
  ]);
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>${escape(name)} table cards</title>
<style>
${fonts}
${tokens}
:root { ${Object.entries(theme).map(([key, value]) => `${key}: ${value};`).join(" ")} }
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; }
body { width: 210mm; margin: 0 auto; display: grid; grid-template-columns: 1fr 1fr; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
/* Four cards on an A4 page. The thin outline is the line to cut along. */
article {
  break-inside: avoid; width: 95mm; height: 138mm; margin: 5.25mm 5mm; padding: 13mm 8mm 0; text-align: center;
  background: #fff; color: var(--ink); font-family: var(--font); outline: 0.2mm solid #bbb; outline-offset: 0.6mm;
}
.logo { display: block; height: 7mm; margin: 0 auto; }
.table { margin-top: 7mm; font-size: 9mm; line-height: 1.15; font-weight: 600; letter-spacing: -0.02em; overflow-wrap: anywhere; }
.code { width: 62mm; margin: 2mm auto 0; }
.code svg { display: block; width: 100%; height: auto; }
.scan { color: var(--ink-soft); font-size: 4mm; line-height: 1.6; }
.code + .scan { margin: 1mm 0 1.5mm; color: var(--ink); font-size: 5.6mm; font-weight: 600; }
</style>
${body.replaceAll("LOGO", `data:image/svg+xml;base64,${image}`)}
</html>
`;
}

/** Puts the parts of the fonts the cards need inside the file, so it prints the same on any computer. */
async function embedFonts(text: string): Promise<string> {
  const require = createRequire(import.meta.url);
  const needed = new Set([...text].map((character) => character.codePointAt(0)!));
  const sheets = ["@fontsource/be-vietnam-pro/400.css", "@fontsource/be-vietnam-pro/600.css", "@fontsource-variable/noto-sans-kr/index.css"];
  const faces = await Promise.all(sheets.map(async (name) => {
    const path = require.resolve(name);
    const css = await readFile(path, "utf8");
    const used = (css.match(/@font-face\s*{[^}]+}/g) ?? []).filter((face) => covers(face, needed));
    return Promise.all(used.map(async (face) => {
      const file = /url\(([^)]+\.woff2)\)/.exec(face)![1]!;
      const data = await readFile(join(dirname(path), file), "base64");
      return face.replace(/src:[^;]+;/, `src: url(data:font/woff2;base64,${data}) format("woff2");`);
    }));
  }));
  return faces.flat().join("\n");
}

function covers(face: string, needed: Set<number>): boolean {
  const ranges = /unicode-range:\s*([^;}]+)/i.exec(face)?.[1];
  if (!ranges) return true;
  return ranges.split(",").some((range) => {
    const [from, to = from] = range.trim().replace(/^U\+/i, "").split("-").map((hex) => parseInt(hex, 16)) as [number, number?];
    for (const code of needed) if (code >= from && code <= to!) return true;
    return false;
  });
}
