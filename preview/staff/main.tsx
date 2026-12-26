/**
 * The staff screens with the real server running inside the page, on made-up orders. Nothing leaves the page, and
 * reloading starts again from the beginning.
 */
import { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, Navigate, RouterProvider } from "react-router";
import { createApp } from "../../server/app.ts";
import { OrderingError } from "../../shared/types.ts";
import { StaffApp } from "../../src/staff/StaffApp.tsx";
import { connectTo, findPictures, printOnScreen, saveFiles } from "./browser.ts";
import { makeSample } from "./sample.ts";
import { isSignedIn, onSignIn, setCookie } from "./server/cookie.ts";
import styles from "./staff.module.css";

const { platform, ownerToken, sendOrder } = await makeSample();
const app = createApp(platform.service, undefined, platform);
setCookie(undefined, "staff", ownerToken);
connectTo((request) => app.fetch(request));
findPictures();
printOnScreen();
saveFiles();

function Strip() {
  const signedIn = useSyncExternalStore(onSignIn, isSignedIn);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const send = async () => {
    setBusy(true);
    setProblem("");
    await sendOrder().catch((error: unknown) => {
      setProblem(error instanceof OrderingError && error.code === "closed" ? "The restaurant is closed, so guests can't order." : "Guests can't order right now.");
    });
    setBusy(false);
  };
  if (!signedIn) return <div className={styles.strip}><p>Sign in as owner, or as minh to see what a waiter sees. Password: pizza-pizza</p></div>;
  return (
    <div className={styles.strip}>
      <p role="status">{problem || <>Preview with sample orders.<span className={styles.long}> Nothing you do here changes your real site.</span></>}</p>
      <button type="button" disabled={busy} onClick={() => void send()}>Send a test order</button>
    </div>
  );
}

const router = createMemoryRouter(
  [{ path: "/staff/*", Component: StaffApp }, { path: "*", element: <Navigate to="/staff" replace /> }],
  { initialEntries: [`/staff${location.hash.replace("#", "/")}`] },
);
// The name of the page stays in the address, so a reload opens the same one. claude.ai keeps #settings for itself.
router.subscribe(({ location: { pathname } }) => {
  const [, , page] = pathname.split("/");
  history.replaceState(null, "", page && page !== "settings" ? `#${page}` : location.pathname);
});

createRoot(document.getElementById("root")!).render(<><Strip /><RouterProvider router={router} /></>);
