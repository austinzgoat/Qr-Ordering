import type { TableSession } from "./session.ts";
import type { SessionStore } from "./tables.ts";

export interface Saved {
  sessions: Record<string, TableSession>;
  counters: Record<string, { day: string; last: number }>;
}

/** Keeps every table in memory. The server adds a copy on disk (server/store.ts); previews and tests use it as it is. */
export class MemoryStore implements SessionStore {
  protected saved: Saved = { sessions: {}, counters: {} };
  private listeners = new Map<string, Set<(session: TableSession) => void>>();

  async read(key: string) {
    return this.saved.sessions[key];
  }

  // No await between reading and writing, so two phones can never interleave.
  async update(key: string, change: (current: TableSession | undefined) => TableSession) {
    const before = this.saved.sessions[key];
    const after = change(before);
    if (after !== before) {
      this.saved.sessions[key] = after;
      this.changed(key, before, after);
      for (const listener of this.listeners.get(key) ?? []) listener(after);
    }
    return after;
  }

  nextOrderNumber(restaurant: string, day: string) {
    const counter = this.saved.counters[restaurant];
    const last = counter?.day === day ? counter.last + 1 : 1;
    this.saved.counters[restaurant] = { day, last };
    return last;
  }

  subscribe(key: string, listener: (session: TableSession) => void) {
    const set = this.listeners.get(key) ?? new Set();
    this.listeners.set(key, set.add(listener));
    return () => {
      set.delete(listener);
      if (!set.size) this.listeners.delete(key);
    };
  }

  protected changed(_key: string, _before: TableSession | undefined, _after: TableSession) {}
}
