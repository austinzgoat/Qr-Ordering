import type { Joined } from "../../shared/tables.ts";
import type { Command, Restaurant, TableView } from "../../shared/types.ts";

export interface OpenedTable {
  restaurant: Restaurant;
  table: { id: string; label: string };
}

/**
 * The only thing the screens know about the outside world. src/api/http.ts talks to the server;
 * preview/ runs the same rules inside the browser, for showing the menu without a server.
 */
export interface TableApi {
  open(): Promise<OpenedTable>;
  /** Safe to repeat: the same phone always gets the same guest number back. */
  join(guestId: string): Promise<Joined>;
  send(message: { guestId: string; sessionId: string; commandId: string; command: Command }): Promise<TableView>;
  /** Calls back with every change at the table, and whenever the live connection drops or returns. */
  watch(onView: (view: TableView) => void, onConnection: (live: boolean) => void): () => void;
}

export type ApiFactory = (restaurant: string, token: string) => TableApi;
