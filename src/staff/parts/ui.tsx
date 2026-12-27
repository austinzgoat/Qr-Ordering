import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, useEffect, useId, useState } from "react";
import type { Language, Text } from "../../../shared/types.ts";
import { Dialog } from "../../components/Dialog.tsx";
import { strings } from "../../i18n/index.tsx";
import { useT } from "../text.ts";
import styles from "./ui.module.css";

export function Button({ kind = "plain", small, busy, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  /** main: the one thing to do here. plain: anything else. danger: cannot be undone, or says no to a guest. quiet: only words. */
  kind?: "main" | "plain" | "danger" | "quiet";
  small?: boolean;
  busy?: boolean;
}) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || busy} aria-busy={busy || undefined} data-kind={kind} data-small={small || undefined} className={`${styles.button} ${className}`} />
  );
}

export function Page({ title, note, actions, narrow, children }: { title: string; note?: ReactNode; actions?: ReactNode; narrow?: boolean; children: ReactNode }) {
  return (
    <main className={styles.page} data-narrow={narrow || undefined}>
      <header className={styles.head}>
        <div>
          <h1>{title}</h1>
          {note && <p className={styles.note}>{note}</p>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </header>
      {children}
    </main>
  );
}

export function Field({ label, hint, error, bare, children }: { label: ReactNode; hint?: ReactNode; error?: string; /** The label is only read aloud. */ bare?: boolean; children: (id: string, describedBy?: string) => ReactNode }) {
  const id = useId();
  const noted = Boolean(hint || error);
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={bare ? "unseen" : undefined}>{label}</label>
      {children(id, noted ? `${id}-note` : undefined)}
      {noted && <p id={`${id}-note`} className={error ? styles.error : styles.hint} role={error ? "alert" : undefined}>{error ?? hint}</p>}
    </div>
  );
}

export function Input({ label, hint, error, bare, value, onValue, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
  label: ReactNode; hint?: ReactNode; error?: string; bare?: boolean; value: string; onValue: (value: string) => void;
}) {
  return (
    <Field label={label} hint={hint} error={error} bare={bare}>
      {(id, note) => (
        <input {...rest} id={id} aria-describedby={note} aria-invalid={error ? true : undefined} value={value} className={styles.input} onChange={(event) => onValue(event.target.value)} />
      )}
    </Field>
  );
}

export function Select({ label, hint, value, onValue, options, ...rest }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "onChange" | "value"> & {
  label: ReactNode; hint?: ReactNode; value: string; onValue: (value: string) => void; options: readonly (readonly [string, string])[];
}) {
  return (
    <Field label={label} hint={hint}>
      {(id, note) => (
        <select {...rest} id={id} aria-describedby={note} value={value} className={styles.input} onChange={(event) => onValue(event.target.value)}>
          {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      )}
    </Field>
  );
}

/** One text in each language the guests can choose. Only the restaurant's own has to be filled in. */
export function TextInputs({ label, hint, value, onValue, languages, own, long, optional, others, maxLength }: {
  label: string; hint?: string; value: Text; onValue: (value: Text) => void; languages: Language[]; own: Language; long?: boolean; optional?: boolean;
  /** Leaves out the restaurant's own language, which is asked for somewhere else. */
  others?: boolean; maxLength: number;
}) {
  const t = useT();
  const id = useId();
  const ordered = [...(others ? [] : [own]), ...languages.filter((language) => language !== own)];
  if (!ordered.length) return null;
  return (
    <fieldset className={styles.texts}>
      <legend>{label}</legend>
      {hint && <p className={styles.hint}>{hint}</p>}
      {ordered.map((language) => {
        const common = {
          id: `${id}-${language}`, lang: language, maxLength, value: value[language], className: styles.input, "aria-label": `${label}, ${strings[language].languageName}`,
          placeholder: language === own ? undefined : value[own] && t("Empty shows “{text}”", { text: value[own] }),
          onChange: (event: { target: { value: string } }) => onValue({ ...value, [language]: event.target.value }),
        };
        return (
          <div key={language} className={styles.text}>
            {(others || ordered.length > 1) && <label htmlFor={common.id}>{strings[language].languageName}</label>}
            {long ? <textarea {...common} rows={2} /> : <input {...common} required={language === own && !optional} />}
          </div>
        );
      })}
    </fieldset>
  );
}

/** Moves as soon as it is touched. When the change turns out not to have worked, it goes back by itself. */
export function Switch({ label, hint, on, onChange, disabled, bare }: { label: string; hint?: ReactNode; on: boolean; onChange: (on: boolean) => void; disabled?: boolean; bare?: boolean }) {
  const id = useId();
  const [wanted, setWanted] = useState<boolean>();
  const shown = wanted ?? on;
  useEffect(() => setWanted(undefined), [on]);
  useEffect(() => {
    if (wanted === undefined) return;
    const timer = setTimeout(() => setWanted(undefined), 3_000);
    return () => clearTimeout(timer);
  }, [wanted]);
  return (
    <div className={`${styles.switchRow} ${bare ? styles.bare : ""}`}>
      <span>
        <label htmlFor={id} className={bare ? "unseen" : undefined}>{label}</label>
        {hint && <span className={styles.hint}>{hint}</span>}
      </span>
      <button id={id} type="button" role="switch" aria-checked={shown} disabled={disabled} className={styles.switch} onClick={() => { setWanted(!shown); onChange(!shown); }}><span /></button>
    </div>
  );
}

/** A few choices next to each other, of which one is always on. */
export function Segments<Key extends string>({ label, value, onValue, options }: {
  label: string; value: Key; onValue: (value: Key) => void; /** What to choose, its name, and how many are in it. A calm count is not in red. */
  options: readonly (readonly [Key, string, number?, "calm"?])[];
}) {
  return (
    <div role="group" aria-label={label} className={styles.segments}>
      {options.map(([key, name, count, calm]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onValue(key)}>
          {name}{count ? <span className={styles.count} data-calm={calm}>{count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Checks<Key extends string>({ label, value, onValue, options }: {
  label: string; value: Key[]; onValue: (value: Key[]) => void; options: readonly (readonly [Key, string])[];
}) {
  return (
    <fieldset className={styles.checks}>
      <legend>{label}</legend>
      <div>
        {options.map(([key, name]) => (
          <label key={key}>
            <input type="checkbox" checked={value.includes(key)} onChange={(event) => onValue(event.target.checked ? [...value, key] : value.filter((other) => other !== key))} />
            {name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className={styles.empty}><h2>{title}</h2>{children}</div>;
}

export function Failed({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return <Empty title={t("This didn't load.")}><Button onClick={onRetry}>{t("Try again")}</Button></Empty>;
}

/** Asked before anything that cannot be taken back. */
export function Confirm({ title, children, yes, danger = true, busy, onYes, onClose }: {
  title: string; children?: ReactNode; yes: string; danger?: boolean; busy?: boolean; onYes: () => void; onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog title={title} shape="centre" onClose={onClose} bare>
      {children && <div className={styles.confirm}>{children}</div>}
      <div className={styles.answers}>
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <Button kind={danger ? "danger" : "main"} busy={busy} onClick={onYes}>{yes}</Button>
      </div>
    </Dialog>
  );
}
