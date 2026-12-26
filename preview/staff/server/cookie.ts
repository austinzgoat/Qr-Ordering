/** Stands in for hono/cookie: a page may not read or set cookies on its own requests, so it remembers who is signed in itself. */
let token = "";
const listeners = new Set<() => void>();

const remember = (next: string) => {
  token = next;
  for (const listener of listeners) listener();
};

export const getCookie = () => token;
export const setCookie = (_context: unknown, _name: string, value: string) => remember(value);
export const deleteCookie = () => remember("");

export const isSignedIn = () => token !== "";
export function onSignIn(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
