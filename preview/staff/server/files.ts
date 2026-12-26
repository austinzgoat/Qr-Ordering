/** Stands in for node:fs, node:fs/promises and node:path. Uploaded pictures stay in the page until it is closed. */
export const files = new Map<string, Uint8Array>();

export const join = (...parts: string[]) => parts.filter(Boolean).join("/");
export const dirname = (path: string) => path.slice(0, path.lastIndexOf("/"));

export const mkdir = async () => undefined;
export const writeFile = async (path: string, bytes: Uint8Array) => void files.set(path, bytes);
export async function readFile(path: string) {
  const bytes = files.get(path);
  if (!bytes) throw new Error(`No file ${path}`);
  return bytes;
}

/** Only for the copies and earlier files of the real server, which a database in memory never asks for. */
const never = (): never => {
  throw new Error("There are no files in the preview.");
};
export { never as mkdirSync, never as readdirSync, never as readFileSync, never as rmSync, never as statSync };
