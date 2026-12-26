import { useState } from "react";
import type { ServiceMode } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import { useTable } from "../state/table.tsx";
import { Dialog } from "./Dialog.tsx";
import { LanguagePicker } from "./LanguagePicker.tsx";
import styles from "./ModeChoice.module.css";

const MODES: ServiceMode[] = ["dineIn", "takeAway"];

function ModeButtons() {
  const { s } = useI18n();
  const { send } = useTable();
  const [sending, setSending] = useState<ServiceMode>();
  return (
    <div className={styles.modes}>
      {MODES.map((option) => (
        <button
          key={option} type="button" className={styles.mode} disabled={Boolean(sending)}
          data-sending={sending === option || undefined}
          onClick={async () => {
            setSending(option);
            await send({ type: "setMode", mode: option });
            setSending(undefined);
          }}
        >
          <img src={`${import.meta.env.BASE_URL}shared/${option === "dineIn" ? "dine-in" : "take-away"}.webp`} alt="" width={150} height={150} />
          {s[option]}
        </button>
      ))}
    </div>
  );
}

/** Shown once, over the blurred menu right after scanning. There is no way past it without choosing. */
export function ModeGate() {
  const { s } = useI18n();
  const { restaurant, table } = useTable();
  return (
    <Dialog
      shape="centre" title={s.gateTitle(restaurant.name)}
      header={<p className={styles.table}>{s.table(table.label)}</p>}
    >
      <p className={styles.question}>{s.gateQuestion}</p>
      <ModeButtons />
      <LanguagePicker languages={restaurant.languages} compact />
    </Dialog>
  );
}
