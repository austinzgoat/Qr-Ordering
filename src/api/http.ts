import { type ErrorCode, OrderingError, type TableView } from "../../shared/types.ts";
import { listen } from "./live.ts";
import type { ApiFactory } from "./types.ts";

const TIMEOUT_MS = 12_000;

async function request<T>(url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new OrderingError("offline");
  }
  const data = (await response.json().catch(() => undefined)) as (T & { error?: ErrorCode; view?: TableView }) | undefined;
  if (response.ok && data) return data;
  throw new OrderingError(data?.error ?? "offline", data?.view);
}

/** Retries only when the network failed. Commands carry an id, so sending one twice is harmless. */
async function requestTwice<T>(url: string, body?: unknown): Promise<T> {
  try {
    return await request<T>(url, body);
  } catch (error) {
    if (!(error instanceof OrderingError) || error.code !== "offline") throw error;
    await new Promise((done) => setTimeout(done, 600));
    return request<T>(url, body);
  }
}

export const httpApi: ApiFactory = (restaurant, token) => {
  const base = `/api/tables/${encodeURIComponent(restaurant)}/${encodeURIComponent(token)}`;
  return {
    open: () => requestTwice(base),
    join: (guestId) => requestTwice(`${base}/join`, { guestId }),
    send: (message) => requestTwice(`${base}/commands`, message),
    watch: (onView, onConnection, onRestaurant) =>
      listen(`${base}/events`, { table: (view) => onView(JSON.parse(view) as TableView), restaurant: onRestaurant }, onConnection),
  };
};
