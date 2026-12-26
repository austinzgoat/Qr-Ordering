import { StaffError, type StaffErrorCode, type StaffOrder } from "../../shared/staff.ts";

const TIMEOUT_MS = 20_000;

/** Every request the staff screens make. Failures arrive as a StaffError that says what went wrong. */
export async function ask<T = unknown>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/staff${path}`, {
      method,
      headers: body !== undefined && !(body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new StaffError("offline");
  }
  const data = (await response.json().catch(() => undefined)) as (T & { error?: StaffErrorCode; order?: StaffOrder }) | undefined;
  if (response.ok && data) return data;
  throw new StaffError(data?.error ?? "offline", data?.order);
}
