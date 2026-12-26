import { type ErrorCode, OrderingError, type TableView } from "../../shared/types.ts";
import type { ApiFactory } from "./types.ts";

const TIMEOUT_MS = 12_000;
const RETRY_MS = 2_500;
/** The server pings every 20 s. A longer silence means the phone lost its connection without noticing. */
const SILENCE_MS = 50_000;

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
    watch(onView, onConnection) {
      let source: EventSource | undefined;
      let retry: ReturnType<typeof setTimeout> | undefined;
      let lastHeard = Date.now();

      const connect = () => {
        clearTimeout(retry);
        source?.close();
        lastHeard = Date.now();
        const current = new EventSource(`${base}/events`);
        source = current;
        current.addEventListener("open", () => onConnection(true));
        current.addEventListener("ping", () => (lastHeard = Date.now()));
        current.addEventListener("table", (event) => {
          lastHeard = Date.now();
          onView(JSON.parse(event.data as string) as TableView);
        });
        current.addEventListener("error", () => {
          onConnection(false);
          if (current.readyState === EventSource.CLOSED) retry = setTimeout(connect, RETRY_MS);
        });
      };

      const check = () => {
        if (document.visibilityState === "visible" && Date.now() - lastHeard > SILENCE_MS) connect();
      };
      const watchdog = setInterval(check, 10_000);
      document.addEventListener("visibilitychange", check);
      window.addEventListener("online", connect);
      connect();
      return () => {
        clearInterval(watchdog);
        clearTimeout(retry);
        document.removeEventListener("visibilitychange", check);
        window.removeEventListener("online", connect);
        source?.close();
      };
    },
  };
};
