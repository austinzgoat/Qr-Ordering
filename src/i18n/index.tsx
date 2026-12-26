import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { type Language, LANGUAGES, type Money, type Text } from "../../shared/types.ts";
import { recall, remember } from "../state/device.ts";
import { en, type Strings } from "./en.ts";
import { ko } from "./ko.ts";
import { vi } from "./vi.ts";

export const strings: Record<Language, Strings> = { en, vi, ko };
const LOCALES: Record<Language, string> = { en: "en-GB", vi: "vi-VN", ko: "ko-KR" };

interface I18n {
  language: Language;
  setLanguage: (language: Language) => void;
  /** Falls back to the restaurant's own language when it does not offer one this phone asks for. */
  offer: (languages: Language[], usual: Language) => void;
  s: Strings;
  /** Picks the right language out of a menu text. One that was not translated shows in the restaurant's own language. */
  tr: (text: Text) => string;
}

const Context = createContext<I18n | null>(null);

const isLanguage = (value: string | null | undefined): value is Language => LANGUAGES.includes(value as Language);

/** The guest's earlier choice, then the languages their phone asks for, in order. */
const wanted = (): Language[] => [recall("qr-language"), ...navigator.languages.map((tag) => tag.slice(0, 2))].filter(isLanguage);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => wanted()[0] ?? "en");
  const [usual, setUsual] = useState<Language>("en");

  useEffect(() => {
    document.documentElement.lang = language;
    // The Korean typeface is large, so only phones that show Korean fetch it.
    if (language === "ko") void import("../styles/korean.ts");
  }, [language]);

  const offer = useCallback((languages: Language[], own: Language) => {
    setUsual(own);
    setLanguage(wanted().find((candidate) => languages.includes(candidate)) ?? own);
  }, []);

  const value = useMemo<I18n>(() => ({
    offer,
    language,
    setLanguage(next) {
      remember("qr-language", next);
      setLanguage(next);
    },
    s: strings[language],
    tr: (text) => text[language] || text[usual] || text.en || text.vi || text.ko,
  }), [language, usual, offer]);

  return <Context value={value}>{children}</Context>;
}

export function useI18n(): I18n {
  const value = useContext(Context);
  if (!value) throw new Error("LanguageProvider is missing");
  return value;
}

export function useMoney(currency: string): (amount: Money) => string {
  const { language } = useI18n();
  return useMemo(() => {
    // Menus in Vietnam print the sign after the number, in every language: 159,000₫.
    if (currency === "VND") {
      const number = new Intl.NumberFormat(LOCALES[language]);
      return (amount) => `${number.format(amount)}₫`;
    }
    const format = new Intl.NumberFormat(LOCALES[language], { style: "currency", currency, currencyDisplay: "narrowSymbol" });
    const unit = 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2);
    return (amount) => format.format(amount / unit);
  }, [language, currency]);
}
