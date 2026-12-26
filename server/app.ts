import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { streamSSE } from "hono/streaming";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import { MAX_GUESTS } from "../shared/session.ts";
import type { TableService } from "../shared/tables.ts";
import { type ErrorCode, OrderingError, REVIEW_LIMITS } from "../shared/types.ts";

const id = z.string().min(8).max(64);
const selection = z.object({
  itemId: z.string().max(64),
  choices: z.record(z.string().max(64), z.array(z.string().max(64)).max(40)),
  note: z.string().max(1000),
});
const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("setMode"), mode: z.enum(["dineIn", "takeAway"]) }),
  z.object({ type: z.literal("add"), selection, quantity: z.number() }),
  z.object({ type: z.literal("edit"), lineId: id, selection, quantity: z.number() }),
  z.object({ type: z.literal("changeQuantity"), lineId: id, by: z.number() }),
  z.object({ type: z.literal("remove"), lineId: id }),
  z.object({ type: z.literal("placeOrder"), seenBasket: z.number() }),
  z.object({
    type: z.literal("review"),
    review: z.object({ stars: z.number(), name: z.string().max(REVIEW_LIMITS.name), text: z.string().max(REVIEW_LIMITS.text) }),
  }),
]);
const joinBody = z.object({ guestId: id });
const commandBody = z.object({ guestId: id, sessionId: id, commandId: id, command });

const STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  unknownTable: 404, sessionEnded: 410, basketChanged: 409, basketEmpty: 409, lineGone: 409, soldOut: 409,
  tooMany: 422, invalid: 422, offline: 503,
};

const HEARTBEAT_MS = 20_000;

interface Limits {
  /** Tells phones apart for the limit below. Everyone on a restaurant's wifi has the same address. */
  addressOf: (c: Context) => string;
  /** Requests one address may make in a minute. */
  perMinute: number;
}

export function createApp(tables: TableService, limits?: Limits) {
  const app = new Hono();
  const watching = new Map<string, number>();
  const path = "/api/tables/:restaurant/:token";

  app.onError((error, c) => {
    if (error instanceof OrderingError) return c.json({ error: error.code, view: error.view }, STATUS[error.code]);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return c.json({ error: "invalid" }, 422);
    console.error(error);
    return c.json({ error: "offline" }, 500);
  });
  app.use("*", secureHeaders({
    // Everything comes from this server. The address holds the table's private code, so it is never passed on to other sites.
    contentSecurityPolicy: {
      defaultSrc: ["'self'"], imgSrc: ["'self'", "data:"], fontSrc: ["'self'", "data:"], styleSrc: ["'self'", "'unsafe-inline'"],
      objectSrc: ["'none'"], baseUri: ["'none'"], frameAncestors: ["'none'"],
    },
    referrerPolicy: "no-referrer",
  }));
  app.use("*", async (c, next) => {
    await next();
    c.header("X-Robots-Tag", "noindex");
  });
  if (limits) {
    const made = new Map<string, number>();
    let since = Date.now();
    app.use("/api/tables/*", async (c, next) => {
      if (Date.now() - since > 60_000) {
        made.clear();
        since = Date.now();
      }
      const address = limits.addressOf(c);
      const count = (made.get(address) ?? 0) + 1;
      made.set(address, count);
      if (count > limits.perMinute) return c.json({ error: "offline" }, 429, { "Retry-After": "60" });
      await next();
    });
  }
  app.use("/api/*", bodyLimit({ maxSize: 32 * 1024 }));
  app.use("/api/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });

  app.get("/api/health", (c) => c.json({ ok: true }));

  app.get(path, (c) => {
    const { restaurant, table } = tables.open(c.req.param("restaurant"), c.req.param("token"));
    return c.json({ restaurant, table: { id: table.id, label: table.label } });
  });

  app.post(`${path}/join`, async (c) => {
    const { guestId } = joinBody.parse(await c.req.json());
    return c.json(await tables.join(c.req.param("restaurant"), c.req.param("token"), guestId));
  });

  app.post(`${path}/commands`, async (c) => {
    const body = commandBody.parse(await c.req.json());
    return c.json(
      await tables.run(c.req.param("restaurant"), c.req.param("token"), body.guestId, body.sessionId, body.commandId, body.command),
    );
  });

  // One open stream per phone. Every change at the table is pushed to all of them.
  app.get(`${path}/events`, (c) => {
    const { restaurant, token } = c.req.param();
    const { key } = tables.open(restaurant, token);
    const open = watching.get(key) ?? 0;
    if (open >= MAX_GUESTS) throw new OrderingError("tooMany");
    watching.set(key, open + 1);
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      const unsubscribe = tables.subscribe(restaurant, token, (view) => void stream.writeSSE({ event: "table", data: JSON.stringify(view) }));
      let stopped = false;
      const stop = () => {
        if (stopped) return;
        stopped = true;
        unsubscribe();
        watching.set(key, watching.get(key)! - 1);
      };
      stream.onAbort(stop);
      while (!stream.aborted) {
        await stream.writeSSE({ event: "ping", data: "" });
        await stream.sleep(HEARTBEAT_MS);
      }
      stop();
    });
  });

  app.all("/api/*", (c) => c.json({ error: "invalid" }, 404));
  return app;
}
