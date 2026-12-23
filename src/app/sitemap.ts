import type { MetadataRoute } from "next";
import { locales, pathFor, SITE_URL, type PageKey } from "@/site/i18n";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: PageKey[] = ["home", "nereus"];
  const localized = pages.flatMap((page) => {
    const languages = Object.fromEntries(locales.map((locale) => [locale, SITE_URL + pathFor(locale, page)]));
    return locales.map((locale) => ({ url: SITE_URL + pathFor(locale, page), alternates: { languages } }));
  });
  return [...localized, { url: `${SITE_URL}/navsight` }, { url: `${SITE_URL}/morse` }];
}
