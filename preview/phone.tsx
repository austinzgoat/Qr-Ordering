/**
 * The customer pages with the table kept in memory instead of on a server, so nothing leaves the page.
 * It runs the same TableService as the real server. Reloading starts a new visit.
 * An address ending in #table-3 opens table 3, so QR codes can lead here before the real server is online.
 */
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { directory, restaurants } from "../restaurants/index.ts";
import { MemoryStore } from "../shared/memory-store.ts";
import { TableService } from "../shared/tables.ts";
import type { Restaurant } from "../shared/types.ts";
import type { TableApi } from "../src/api/types.ts";
import { routes } from "../src/app.tsx";
import { newId } from "../src/state/device.ts";

const { restaurant: { slug }, tables } = restaurants[0]!;
const asked = /^#table-(.+)$/.exec(decodeURIComponent(location.hash))?.[1];
const { token } = tables.find(({ label }) => label === asked) ?? tables[4]!;
addEventListener("hashchange", () => location.reload());
const service = new TableService(directory, new MemoryStore(), newId);

/** Pictures sit next to the page here, not at the root of a domain. */
const relative = (restaurant: Restaurant): Restaurant =>
  JSON.parse(JSON.stringify(restaurant), (_key, value: unknown) => (typeof value === "string" && value.startsWith("/") ? `.${value}` : value));

const api: TableApi = {
  async open() {
    const { restaurant, table, opening } = service.open(slug, token);
    return { restaurant: relative(restaurant), table: { id: table.id, label: table.label }, opening };
  },
  join: (guestId) => service.join(slug, token, guestId),
  send: ({ guestId, sessionId, commandId, command }) => service.run(slug, token, guestId, sessionId, commandId, command),
  watch: (onView) => service.subscribe(slug, token, onView),
};

const router = createMemoryRouter(routes(() => api), { initialEntries: [`/t/${slug}/${token}`] });
createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
