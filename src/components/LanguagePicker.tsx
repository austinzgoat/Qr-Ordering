import type { Language } from "../../shared/types.ts";
import { strings, useI18n } from "../i18n/index.tsx";
import { Icon } from "./icons.tsx";
import styles from "./LanguagePicker.module.css";

export function LanguagePicker({ languages, onPicked, compact }: { languages: Language[]; onPicked?: () => void; compact?: boolean }) {
  const { language, setLanguage, s } = useI18n();
  return (
    <div role="group" aria-label={s.chooseLanguage} className={`${styles.languages} ${compact ? styles.compact : ""}`}>
      {languages.map((option) => (
        <button
          key={option} type="button" lang={option} aria-pressed={option === language} className={styles.language}
          onClick={() => {
            setLanguage(option);
            onPicked?.();
          }}
        >
          {strings[option].languageName}
          {!compact && option === language && <Icon name="check" size={20} />}
        </button>
      ))}
    </div>
  );
}
