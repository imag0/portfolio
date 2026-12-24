export const locales = ["en", "pl", "de", "nl"] as const;
export type Locale = (typeof locales)[number];
export type PageKey = "home" | "nereus";

export const translated = locales.filter((locale) => locale !== "en");
export const localeNames: Record<Locale, string> = { en: "English", pl: "Polski", de: "Deutsch", nl: "Nederlands" };
/** How a nautical mile is written beside a number. */
export const MILE: Record<Locale, string> = { en: "NM", pl: "Mm", de: "sm", nl: "NM" };

export const SITE_URL = "https://echlon.dev";
export const CONTACT_EMAIL = "alex@echlon.dev";

const segment: Record<PageKey, string> = { home: "", nereus: "/nereus" };

/** English lives at the root; every other language has a prefix. */
export function pathFor(locale: Locale, page: PageKey): string {
  return `${locale === "en" ? "" : `/${locale}`}${segment[page]}` || "/";
}

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}
