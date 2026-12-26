import { useEffect, useId, useRef, useState } from "react";
import { REVIEW_LIMITS } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import { useTable } from "../state/table.tsx";
import { Dialog } from "./Dialog.tsx";
import { DoneIcon, Icon } from "./icons.tsx";
import styles from "./RateRestaurant.module.css";

/** Five stars to tap. The tap opens a sheet to add a name and a few words; closing it unsent empties the stars again. */
export function RateRestaurant() {
  const { s } = useI18n();
  const { restaurant, view, me, send } = useTable();
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(0);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const thanks = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const reviewed = view.guests.some((guest) => guest.number === me && guest.reviewed);

  // The stars that had the focus are gone once the review is in.
  useEffect(() => {
    if (reviewed && open) {
      setOpen(false);
      requestAnimationFrame(() => thanks.current?.focus({ preventScroll: true }));
    }
  }, [reviewed, open]);

  if (reviewed) return <p ref={thanks} tabIndex={-1} className={styles.thanks}><DoneIcon size={20} />{s.reviewThanks}</p>;

  const submit = async () => {
    setSending(true);
    setFailed(false);
    const done = await send({ type: "review", review: { stars, name, text } });
    setSending(false);
    setFailed(!done);
  };

  return (
    <div className={styles.rate}>
      <p aria-hidden="true">{s.rate(restaurant.name)}</p>
      <Stars value={stars} onChange={(value) => { setStars(value); setOpen(true); }} />
      {open && (
        <Dialog title={s.rate(restaurant.name)} onClose={() => { setOpen(false); setStars(0); }}>
          <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
            <Stars value={stars} onChange={setStars} large />
            <label htmlFor={`${id}name`}>{s.reviewName} <span>({s.optional})</span></label>
            <input id={`${id}name`} type="text" autoComplete="name" maxLength={REVIEW_LIMITS.name} value={name} onChange={(event) => setName(event.target.value)} />
            <label htmlFor={`${id}text`}>{s.reviewText} <span>({s.optional})</span></label>
            <textarea
              id={`${id}text`} rows={4} maxLength={REVIEW_LIMITS.text} placeholder={s.reviewPlaceholder} value={text}
              onChange={(event) => setText(event.target.value)}
            />
            {failed && <p role="alert" className={styles.failed}>{s.errors.offline}</p>}
            <button type="submit" className={styles.send} disabled={sending}>{s.sendReview}</button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function Stars({ value, onChange, large }: { value: number; onChange: (value: number) => void; large?: boolean }) {
  const { s } = useI18n();
  const { restaurant } = useTable();
  return (
    <div role="group" aria-label={s.rate(restaurant.name)} className={styles.stars}>
      {Array.from({ length: REVIEW_LIMITS.stars }, (_, index) => index + 1).map((star) => (
        <button key={star} type="button" aria-label={s.stars(star)} aria-pressed={star === value} data-on={star <= value || undefined} onClick={() => onChange(star)}>
          <Icon name="star" size={large ? 38 : 28} strokeWidth={large ? 1.2 : 1.5} />
        </button>
      ))}
    </div>
  );
}
