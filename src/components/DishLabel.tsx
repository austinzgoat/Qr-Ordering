import type { DishLabel as Label } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import styles from "./DishLabel.module.css";

/** "Bestseller", "Signature" or the restaurant's own words. */
export function DishLabel({ label, className = "" }: { label?: Label; className?: string }) {
  const { s, tr } = useI18n();
  const words = label && (typeof label === "string" ? s.labels[label] : tr(label));
  return words ? <span className={`${styles.label} ${className}`}>{words}</span> : null;
}
