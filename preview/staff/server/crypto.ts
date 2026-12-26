/** Stands in for the parts of node:crypto the server uses. */
import { hmac } from "@noble/hashes/hmac.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";

class Bytes extends Uint8Array {
  override toString(encoding = "base64") {
    if (encoding === "hex") return Array.from(this, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const text = btoa(String.fromCharCode(...this));
    return encoding === "base64url" ? text.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "") : text;
  }
}

Object.assign(globalThis, { Buffer: { from: (text: string) => Bytes.from(atob(text), (letter) => letter.charCodeAt(0)) } });

const bytesOf = (text: string) => new TextEncoder().encode(text);

class Digest {
  private text = "";
  constructor(private readonly finish: (bytes: Uint8Array) => Uint8Array) {}

  update(text: string) {
    this.text += text;
    return this;
  }

  digest(encoding?: string) {
    const bytes = new Bytes(this.finish(bytesOf(this.text)));
    return encoding ? bytes.toString(encoding) : bytes;
  }
}

export const createHash = (_name: "sha256") => new Digest(sha256);
export const createHmac = (_name: "sha256", key: string) => new Digest((bytes) => hmac(sha256, bytesOf(key), bytes));
export const randomBytes = (length: number) => crypto.getRandomValues(new Bytes(length));
export const randomInt = (below: number) => Math.floor(Math.random() * below);
export const randomUUID = () => crypto.randomUUID();
export const timingSafeEqual = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, index) => byte === b[index]);

/** Much quicker than on the real server: the made-up accounts here have nothing to protect. */
export function scrypt(password: string, salt: Uint8Array, length: number, _cost: unknown, done: (error: unknown, key?: Uint8Array) => void) {
  scryptAsync(bytesOf(password), salt, { N: 2 ** 10, r: 8, p: 1, dkLen: length }).then((key) => done(null, new Bytes(key)), done);
}
