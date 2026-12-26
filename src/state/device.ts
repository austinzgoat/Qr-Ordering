/** Small things this phone remembers. Private browsing may refuse storage, so every call copes without it. */
const memory = new Map<string, string>();

export function recall(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function remember(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Kept in memory until the tab closes.
  }
}

/** crypto.randomUUID only exists on https pages; getRandomValues works everywhere. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function guestId(): string {
  const known = recall("qr-guest");
  if (known) return known;
  const created = newId();
  remember("qr-guest", created);
  return created;
}
