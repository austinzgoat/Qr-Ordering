/**
 * The customer page and the staff screens with the real server running inside the page, on made-up orders. What is
 * ordered on one arrives on the other. Nothing leaves the page, and reloading starts again from the beginning.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, Navigate, RouterProvider } from "react-router";
import { createApp } from "../../server/app.ts";
import { StaffApp } from "../../src/staff/StaffApp.tsx";
import { answerFrame } from "./bridge.ts";
import { connectTo, findPictures, type Server } from "./browser.ts";
import { printOnScreen, saveFiles } from "./dialogs.ts";
import { makeSample } from "./sample.ts";
import { isSignedIn, onSignIn, setCookie } from "./server/cookie.ts";
import styles from "./staff.module.css";

const { platform, ownerToken, guestTable, onChange, countPending } = await makeSample();
const app = createApp(platform.service, undefined, platform);
const server: Server = (request) => app.fetch(request);
setCookie(undefined, "staff", ownerToken);
connectTo(server);
answerFrame(server);
findPictures();
printOnScreen();
saveFiles();

const router = createMemoryRouter(
  [{ path: "/staff/*", Component: StaffApp }, { path: "*", element: <Navigate to="/staff" replace /> }],
  { initialEntries: [`/staff${location.hash.replace("#", "/")}`] },
);
// The name of the page stays in the address, so a reload opens the same one. claude.ai keeps #settings for itself.
router.subscribe(({ location: { pathname } }) => {
  const [, , page] = pathname.split("/");
  history.replaceState(null, "", page && page !== "settings" ? `#${page}` : location.pathname);
});

/** One screen at a time: the customer's phone, or what the staff see. */
function Preview() {
  const [showing, setShowing] = useState<"customer" | "staff">(location.hash ? "staff" : "customer");
  const signedIn = useSyncExternalStore(onSignIn, isSignedIn);
  const pending = useSyncExternalStore(onChange, countPending);
  const placed = useRef<number>(undefined);
  useEffect(() => onChange((newOrder) => void (placed.current = newOrder ?? placed.current)), []);

  const customer = showing === "customer";
  const showStaff = async () => {
    setShowing("staff");
    if (!placed.current) return;
    // Straight to the order that was just placed, which waits below the older ones.
    const card = `[data-order="${placed.current}"]`;
    placed.current = undefined;
    await router.navigate("/staff/orders");
    setTimeout(() => document.querySelector(card)?.scrollIntoView({ block: "center" }), 60);
  };
  return (
    <>
      <div className={styles.strip}>
        {customer || signedIn
          ? <p>Preview with sample orders. Nothing you do here changes your real site.</p>
          : <p data-needed>Sign in as owner, or as minh to see what a waiter sees. Password: pizza-pizza</p>}
        <div role="group" aria-label="Show">
          <button type="button" aria-pressed={customer} onClick={() => setShowing("customer")}>Customer page</button>
          <button type="button" aria-pressed={!customer} onClick={() => void showStaff()}>
            Staff screens{pending > 0 && <span aria-label={`${pending} pending orders`}>{pending}</span>}
          </button>
        </div>
      </div>
      <div inert={customer}><RouterProvider router={router} /></div>
      <div className={styles.customer} inert={!customer} data-shown={customer}>
        <iframe title="Customer page" src={`./guest.html#${guestTable}`} />
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Preview />);
