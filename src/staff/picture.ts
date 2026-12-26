import { StaffError } from "../../shared/staff.ts";
import { ask } from "./api.ts";

const WIDTHS = [360, 600, 880];
const LOGO_WIDTH = 600;

function draw(picture: ImageBitmap, width: number, height: number, from: { x: number; y: number; width: number; height: number }, to = { x: 0, y: 0, width, height }) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, from.x, from.y, from.width, from.height, to.x, to.y, to.width, to.height);
  return canvas;
}

/** A dish cut out of its background has see-through parts. */
function isCutOut(picture: ImageBitmap): boolean {
  const canvas = draw(picture, 32, 32, { x: 0, y: 0, width: picture.width, height: picture.height });
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, 32, 32);
  let clear = 0;
  for (let index = 3; index < data.length; index += 4) if (data[index]! < 200) clear++;
  return clear > 20;
}

/** Older Safari cannot write WebP and gives a PNG, which is far too large for a photo. */
async function toFile(canvas: HTMLCanvasElement, seeThrough: boolean): Promise<Blob> {
  const make = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.84));
  const webp = await make("image/webp");
  const file = webp?.type === "image/webp" || seeThrough ? webp : await make("image/jpeg");
  if (!file) throw new StaffError("invalid");
  return file;
}

async function open(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new StaffError("invalid");
  }
}

/** Makes a photo from a phone small enough for a menu before it is sent, so guests never wait for a 5 MB picture. */
export async function uploadDish(file: File): Promise<{ image: string; photo: boolean }> {
  const picture = await open(file);
  const photo = !isCutOut(picture);
  const { width, height } = picture;
  const form = new FormData();
  for (const size of WIDTHS) {
    // A photo fills the square. A cut-out dish is shown whole.
    const side = Math.min(width, height);
    const scale = size / Math.max(width, height);
    const canvas = photo
      ? draw(picture, size, size, { x: (width - side) / 2, y: (height - side) / 2, width: side, height: side })
      : draw(picture, size, size, { x: 0, y: 0, width, height }, { x: (size - width * scale) / 2, y: (size - height * scale) / 2, width: width * scale, height: height * scale });
    form.append(String(size), await toFile(canvas, !photo), `${size}`);
  }
  return { ...(await ask<{ image: string }>("POST", "/pictures", form)), photo };
}

export async function uploadLogo(file: File): Promise<string> {
  const picture = await open(file);
  const scale = Math.min(1, LOGO_WIDTH / picture.width);
  const form = new FormData();
  const [width, height] = [Math.round(picture.width * scale), Math.round(picture.height * scale)];
  form.append("logo", await toFile(draw(picture, width, height, { x: 0, y: 0, width: picture.width, height: picture.height }), true), "logo");
  return (await ask<{ image: string }>("POST", "/pictures", form)).image;
}
