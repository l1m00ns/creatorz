import { create } from "zustand";
import { EN_STRINGS, type StringKey, type StringTable } from "./strings/en";
import { FR_STRINGS } from "./strings/fr";
import { ES_STRINGS } from "./strings/es";
import { DE_STRINGS } from "./strings/de";
import { IT_STRINGS } from "./strings/it";
import { PT_STRINGS } from "./strings/pt";
import { NL_STRINGS } from "./strings/nl";
import { PL_STRINGS } from "./strings/pl";
import { RU_STRINGS } from "./strings/ru";
import { JA_STRINGS } from "./strings/ja";
import { KO_STRINGS } from "./strings/ko";
import { ZH_STRINGS } from "./strings/zh";
import { TR_STRINGS } from "./strings/tr";
import { LANGUAGES, languageFor } from "./languages";

/**
 * Runtime dictionary. Keys missing from a language fall back through the chain
 * language → base language ("pt-BR" → "pt") → English, so partial translations
 * always render something instead of a raw key.
 */
const TABLES: Record<string, StringTable> = {
  en: EN_STRINGS,
  fr: FR_STRINGS,
  es: ES_STRINGS,
  de: DE_STRINGS,
  it: IT_STRINGS,
  pt: PT_STRINGS,
  nl: NL_STRINGS,
  pl: PL_STRINGS,
  ru: RU_STRINGS,
  ja: JA_STRINGS,
  ko: KO_STRINGS,
  zh: ZH_STRINGS,
  tr: TR_STRINGS,
};

const RTL_CODES = new Set(["ar", "he", "fa", "ur", "ps"]);

interface I18nState {
  code: string;
  setCode: (code: string) => void;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
}

const baseOf = (code: string) => code.split(/[-_]/)[0]?.toLowerCase() ?? code;

export function resolveTable(code: string): StringTable {
  const c = code.trim().toLowerCase();
  return TABLES[c] ?? TABLES[baseOf(c)] ?? EN_STRINGS;
}

export function translate(table: StringTable, key: StringKey, vars?: Record<string, string | number>): string {
  let s = table[key] ?? EN_STRINGS[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** The i18n store. Components subscribe with `useT()`; switching language re-renders every subscriber instantly. */
export const useI18n = create<I18nState>((set, get) => ({
  code: "en",
  setCode: (code) => {
    set({ code });
    applyDocumentLanguage(code);
  },
  t: (key, vars) => translate(resolveTable(get().code), key, vars),
}));

/** Reactive hook: returns `t` bound to the current language. Re-renders on language change. */
export function useT(): I18nState["t"] {
  const code = useI18n((s) => s.code);
  return (key, vars) => translate(resolveTable(code), key, vars);
}

/** Non-hook accessor for stores/boot code paths. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  return translate(resolveTable(useI18n.getState().code), key, vars);
}

export function isRtl(code: string): boolean {
  return RTL_CODES.has(baseOf(code));
}

/** Sets `<html lang>`/dir and seeds the store — called on boot and on every language change. */
export function applyDocumentLanguage(code: string | undefined) {
  const c = validCode(code);
  if (typeof document !== "undefined") {
    document.documentElement.lang = c;
    document.documentElement.dir = isRtl(c) ? "rtl" : "ltr";
  }
  if (useI18n.getState().code !== c) useI18n.setState({ code: c });
}

export function validCode(code: string | undefined): string {
  if (!code) return "en";
  if (TABLES[code]) return code;
  const b = baseOf(code);
  return TABLES[b] ? b : "en";
}

/** Locale-aware number/date formatting bound to the UI language (falls back to the raw tag). */
export function formatNumber(n: number, style?: "decimal" | "percent"): string {
  try {
    return new Intl.NumberFormat(useI18n.getState().code, { style: style ?? "decimal" }).format(n);
  } catch {
    return String(n);
  }
}

export function formatDate(d: Date | number): string {
  try {
    return new Intl.DateTimeFormat(useI18n.getState().code, { dateStyle: "medium", timeStyle: "short" }).format(d);
  } catch {
    return new Date(d).toLocaleString();
  }
}

/** Every language in the picker, so the audit script and UI agree on the list. */
export { LANGUAGES, languageFor };
