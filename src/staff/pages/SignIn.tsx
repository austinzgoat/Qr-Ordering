import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { type Account, type Me, MIN_PASSWORD, StaffError, type StaffErrorCode } from "../../../shared/staff.ts";
import { LANGUAGES } from "../../../shared/types.ts";
import { LanguagePicker } from "../../components/LanguagePicker.tsx";
import { ask } from "../api.ts";
import { Button, Input } from "../parts/ui.tsx";
import { problems } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./SignIn.module.css";

function useForm(work: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<StaffErrorCode>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
    } catch (error) {
      setProblem(error instanceof StaffError ? error.code : "offline");
      setBusy(false);
    }
  };
  return { busy, problem, submit };
}

function Frame({ title, logo, name, children }: { title: string; logo?: string; name?: string; children: ReactNode }) {
  useEffect(() => void (document.title = title), [title]);
  return (
    <main className={styles.frame}>
      <div className={styles.box}>
        {logo && <img src={logo} alt={name} className={styles.logo} />}
        <h1>{title}</h1>
        {children}
        <div className={styles.languages}><LanguagePicker languages={[...LANGUAGES]} compact /></div>
      </div>
    </main>
  );
}

export function SignIn({ onSignedIn }: { onSignedIn: (me: Me) => void }) {
  const t = useT();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const { busy, problem, submit } = useForm(async () => onSignedIn(await ask<Me>("POST", "/sign-in", { login, password })));
  return (
    <Frame title={t("Staff sign in")}>
      <form onSubmit={(event) => void submit(event)} className={styles.form}>
        <Input label={t("Email or username")} value={login} onValue={setLogin} autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
        <Input
          label={t("Password")} type="password" value={password} onValue={setPassword} autoComplete="current-password" required
          error={problem && problems(t)[problem]}
        />
        <Button kind="main" type="submit" busy={busy}>{t("Sign in")}</Button>
      </form>
      <p className={styles.note}>{t("Forgot your password? Ask the owner for a new link.")}</p>
    </Frame>
  );
}

interface Invitation {
  restaurant: { name: string; logo: string };
  account?: Pick<Account, "name" | "login" | "invited">;
}

/** Where an invitation leads: the owner's very first visit, a new colleague, or someone who forgot their password. */
export function Welcome() {
  const t = useT();
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const [invitation, setInvitation] = useState<Invitation>();
  const [broken, setBroken] = useState<StaffErrorCode>();
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const { busy, problem, submit } = useForm(async () => {
    await ask("POST", `/welcome/${token}`, { name, login, password });
    void navigate("/staff", { replace: true });
  });

  useEffect(() => {
    ask<Invitation>("GET", `/welcome/${token}`).then((found) => {
      setInvitation(found);
      setName(found.account?.name ?? "");
      setLogin(found.account?.login ?? "");
    }).catch((error: unknown) => setBroken(error instanceof StaffError ? error.code : "offline"));
  }, [token]);

  if (broken) {
    return (
      <Frame title={t("This link doesn't work")}>
        <p className={styles.note}>{problems(t)[broken]}</p>
        <Button onClick={() => void navigate("/staff", { replace: true })}>{t("Go to sign in")}</Button>
      </Frame>
    );
  }
  if (!invitation) return null;
  const { restaurant, account } = invitation;
  const forgot = account && !account.invited;
  return (
    <Frame title={forgot ? t("Choose a new password") : t("Welcome to {restaurant}", { restaurant: restaurant.name })} logo={restaurant.logo} name={restaurant.name}>
      {!account && <p className={styles.note}>{t("You will be the owner of this restaurant's account.")}</p>}
      <form onSubmit={(event) => void submit(event)} className={styles.form}>
        {!forgot && <Input label={t("Your name")} value={name} onValue={setName} autoComplete="name" maxLength={80} required />}
        <Input
          label={t("Email or username")} hint={t("You sign in with this.")} value={login} onValue={setLogin} autoComplete="username" autoCapitalize="none"
          spellCheck={false} minLength={3} maxLength={120} pattern="\S+" required error={problem === "taken" ? problems(t).taken : undefined}
        />
        <Input
          label={t("Password")} type="password" hint={t("At least {n} characters.", { n: MIN_PASSWORD })} value={password} onValue={setPassword} autoComplete="new-password"
          minLength={MIN_PASSWORD} maxLength={200} required error={problem && problem !== "taken" ? problems(t)[problem] : undefined}
        />
        <Button kind="main" type="submit" busy={busy}>{forgot ? t("Save password") : t("Create account")}</Button>
      </form>
    </Frame>
  );
}
