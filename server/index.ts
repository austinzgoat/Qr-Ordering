import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { compress } from "hono/compress";
import { isStrongSecret, withLiveCodes } from "../restaurants/codes.ts";
import { directory, directoryOf, restaurants } from "../restaurants/index.ts";
import { TableService } from "../shared/tables.ts";
import { createApp } from "./app.ts";
import { FileStore } from "./store.ts";

const port = Number(process.env.PORT ?? 8787);
/** Online, the codes in tables.json do not open any table. See restaurants/codes.ts. */
const secret = process.env.TABLE_SECRET;
if (secret !== undefined || process.env.NODE_ENV === "production") {
  if (!isStrongSecret(secret)) {
    console.error("Set TABLE_SECRET to a secret of at least 32 characters. The tables' links are made from it.");
    process.exit(1);
  }
}
const store = new FileStore(process.env.DATA_FILE ?? "data/tables.json");
/** Online, visitors arrive through the host's proxy, which puts their address in a header. Only name one the host sets itself. */
const addressHeader = process.env.CLIENT_ADDRESS_HEADER;
const app = createApp(new TableService(secret ? directoryOf(withLiveCodes(restaurants, secret)) : directory, store, randomUUID), {
  addressOf: (c) => (addressHeader && c.req.header(addressHeader)) || getConnInfo(c).remote.address || "unknown",
  perMinute: Number(process.env.REQUESTS_PER_MINUTE ?? 900),
});

// `npm start` serves the built pages too; during development Vite does that.
if (process.argv.includes("--with-pages")) {
  // Files in /assets get a new name whenever they change; pictures keep theirs, so phones check those again after a day.
  app.use("*", compress(), async (c, next) => {
    await next();
    const type = c.res.headers.get("Content-Type") ?? "";
    if (c.req.path.startsWith("/assets/")) c.header("Cache-Control", "public, max-age=31536000, immutable");
    else c.header("Cache-Control", type.startsWith("image/") ? "public, max-age=86400" : "no-cache");
  });
  app.use("*", serveStatic({ root: "dist" }));
  app.get("*", async (c) => c.html(await readFile("dist/index.html", "utf8")));
}

const server = serve({ fetch: app.fetch, port }, () => console.log(`Ordering server on http://localhost:${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    store.flush();
    server.close();
    process.exit(0);
  });
}
