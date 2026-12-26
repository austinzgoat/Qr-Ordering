import type { TableSession } from "./session.ts";
import type { SessionStore } from "./tables.ts";

/** Keeps every table in memory, for the preview and tests. The server has a database (server/data/visits.ts). */
export class MemoryStore implements SessionStore {
  private saved: { sessions: Record<string, TableSession>; counters: Record<string, { day: string; last: number }> } = { sessions: {}, counters: {} };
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
}
