import { useCallback } from "react";
import type { Language } from "../../shared/types.ts";
import { useI18n } from "../i18n/index.tsx";
import { ko } from "./text/ko.ts";
import { vi } from "./text/vi.ts";

const TRANSLATED: Record<Language, Record<string, string>> = { en: {}, vi, ko };

/** "Order {n}" with { n: 5 } becomes "Order 5". A sentence without a translation shows in English. */
export function translate(language: Language, text: string, values: Record<string, string | number> = {}): string {
  return (TRANSLATED[language][text] ?? text).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

export type Translate = (text: string, values?: Record<string, string | number>) => string;

export function useT(): Translate {
  const { language } = useI18n();
  return useCallback((text, values) => translate(language, text, values), [language]);
}
