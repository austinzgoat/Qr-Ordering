import { type ReactNode, useEffect, useId, useRef } from "react";
import { useI18n } from "../i18n/index.tsx";
import styles from "./Dialog.module.css";
import { Icon } from "./icons.tsx";

interface Props {
  title: string;
  children: ReactNode;
  /** Leave out when the guest has to choose before going on. */
  onClose?: () => void;
  /** "sheet" slides up from the bottom; "centre" sits in the middle over a blurred page; "side" fills the right edge of a wide screen. */
  shape?: "sheet" | "centre" | "side";
  header?: ReactNode;
  /** No cross in the corner, because the buttons inside already close it. */
  bare?: boolean;
}

export function Dialog({ title, children, onClose, shape = "sheet", header, bare }: Props) {
  const { s } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref} className={`${styles.dialog} ${styles[shape]}`} aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      // Chrome closes on a second Escape whatever onCancel says; the choice still has to be made.
      onKeyDown={(event) => !onClose && event.key === "Escape" && event.preventDefault()}
      onClick={(event) => event.target === event.currentTarget && onClose?.()}
    >
      {/* Focus starts on the panel, so no answer looks chosen before the guest taps one. */}
      <div className={styles.panel} tabIndex={-1}>
        {header}
        <div className={styles.top}>
          <h2 id={titleId} className={styles.title}>{title}</h2>
          {onClose && !bare && (
            <button type="button" className={styles.close} onClick={onClose} aria-label={s.close}><Icon name="close" size={20} /></button>
          )}
        </div>
        {children}
      </div>
    </dialog>
  );
}
