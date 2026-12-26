import "../styles/all.ts";
import "./staff.css";
import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router";
import { type Me, StaffError } from "../../shared/staff.ts";
import { LanguageProvider } from "../i18n/index.tsx";
import { ask } from "./api.ts";
import { Layout } from "./Layout.tsx";
import { SignIn, Welcome } from "./pages/SignIn.tsx";
import { Failed } from "./parts/ui.tsx";
import { StaffProvider } from "./state.tsx";

export function StaffApp() {
  return (
    <LanguageProvider>
      <Routes>
        <Route path="welcome/:token" element={<Welcome />} />
        <Route path="*" element={<SignedIn />} />
      </Routes>
    </LanguageProvider>
  );
}

/** The sign-in form, until someone is signed in. Then everything else, on the address they asked for. */
function SignedIn() {
  const [me, setMe] = useState<Me | null>();
  const [failed, setFailed] = useState(false);
  const leave = useCallback(() => setMe(null), []);

  const load = useCallback(() => {
    setFailed(false);
    ask<Me>("GET", "/me").then(setMe).catch((error: unknown) => (error instanceof StaffError && error.code === "signedOut" ? setMe(null) : setFailed(true)));
  }, []);
  useEffect(load, [load]);

  if (failed) return <Failed onRetry={load} />;
  if (me === undefined) return null;
  if (!me) return <SignIn onSignedIn={setMe} />;
  return (
    <StaffProvider key={me.account.id} me={me} onSignedOut={leave}>
      <Routes>
        <Route path="*" element={<Layout />} />
        <Route path="sign-in" element={<Navigate to="/staff" replace />} />
      </Routes>
    </StaffProvider>
  );
}
