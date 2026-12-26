import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { StaffError } from "../shared/staff.ts";

const WIDTHS = ["360", "600", "880"];
const MOST_BYTES = 3 * 1024 * 1024;

/** Goes by what is in the file, not by its name: only real pictures are kept or sent out. */
export function typeOf(bytes: Uint8Array): "image/webp" | "image/png" | "image/jpeg" | undefined {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(1, 4) === "PNG") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return undefined;
}

async function bytesOf(file: unknown): Promise<Uint8Array> {
  if (!(file instanceof File)) throw new StaffError("invalid");
  if (file.size > MOST_BYTES) throw new StaffError("tooLarge");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!typeOf(bytes)) throw new StaffError("invalid");
  return bytes;
}

/**
 * The browser has already made the picture small, in the three sizes phones ask for. All three are called .webp, as the menu
 * expects; a browser that cannot make WebP sends PNG or JPEG, and the right type goes out with it.
 * A logo is one picture.
 */
export async function savePicture(folder: string, slug: string, form: Record<string, unknown>): Promise<{ image: string }> {
  const id = randomBytes(12).toString("hex");
  await mkdir(join(folder, slug), { recursive: true });
  if (form.logo) {
    await writeFile(join(folder, slug, `${id}.webp`), await bytesOf(form.logo));
    return { image: `/uploads/${slug}/${id}.webp` };
  }
  const files = await Promise.all(WIDTHS.map((width) => bytesOf(form[width])));
  await Promise.all(files.map((bytes, index) => writeFile(join(folder, slug, `${id}-${WIDTHS[index]}.webp`), bytes)));
  return { image: `/uploads/${slug}/${id}` };
}

export async function readPicture(folder: string, slug: string, name: string) {
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[0-9a-f]{24}(-\d{3})?\.webp$/.test(name)) return undefined;
  const bytes = await readFile(join(folder, slug, name)).catch(() => undefined);
  const type = bytes && typeOf(bytes);
  return type && { bytes, type };
}
