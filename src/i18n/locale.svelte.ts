import { en, type MessageKey } from "@/i18n/en";
import { zhCN } from "@/i18n/zh-CN";

export type Locale = "en" | "zh-CN";

export const LOCALES: { value: Locale; label: string }[] = [
  { value: "en", label: "English" },
  { value: "zh-CN", label: "简体中文" },
];

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = {
  en,
  "zh-CN": zhCN,
};

const STORAGE_KEY = "ptb-locale";

export type MessageParams = Record<string, string | number>;

export type { MessageKey };

function detectLocale(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "en" || stored === "zh-CN") return stored;
  } catch {
    // Storage can be unavailable; fall through to the system language.
  }
  if (typeof navigator !== "undefined") {
    const language = (navigator.languages?.[0] ?? navigator.language ?? "").toLowerCase();
    if (language.startsWith("zh")) return "zh-CN";
  }
  return "en";
}

function interpolate(raw: string, params?: MessageParams): string {
  let text = raw;
  if (params && typeof params.count === "number" && text.includes("|")) {
    const forms = text.split("|");
    text = forms[params.count === 1 ? 0 : 1] ?? forms[0];
  }
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params[name];
    return value === undefined ? `{${name}}` : String(value);
  });
}

class I18nStore {
  locale = $state<Locale>(detectLocale());

  /** Translate a key for the active locale. Reactive when used in markup. */
  t(key: MessageKey, params?: MessageParams): string {
    const dictionary = DICTIONARIES[this.locale] ?? en;
    return interpolate(dictionary[key] ?? en[key] ?? key, params);
  }

  setLocale(locale: Locale): void {
    if (locale !== "en" && locale !== "zh-CN") return;
    this.locale = locale;
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Persisting the choice is best-effort.
    }
    this.applyDocumentLocale();
  }

  toggle(): void {
    this.setLocale(this.locale === "zh-CN" ? "en" : "zh-CN");
  }

  applyDocumentLocale(): void {
    if (typeof document !== "undefined") {
      document.documentElement.lang = this.locale;
    }
  }

  restore(): void {
    this.locale = detectLocale();
    this.applyDocumentLocale();
  }
}

export const i18n = new I18nStore();

/** Shorthand used throughout the UI. */
export function t(key: MessageKey, params?: MessageParams): string {
  return i18n.t(key, params);
}
