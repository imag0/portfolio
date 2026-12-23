import type { Metadata, Viewport } from "next";
import { dictionaries } from "./content";
import { locales, pathFor, SITE_URL, type Locale, type PageKey } from "./i18n";

const ogLocale: Record<Locale, string> = { en: "en_GB", pl: "pl_PL", de: "de_DE", nl: "nl_NL" };

export const viewport: Viewport = { themeColor: "#07121a", colorScheme: "light", viewportFit: "cover" };

export function pageMetadata(locale: Locale, page: PageKey): Metadata {
  const { meta } = dictionaries[locale];
  const title = page === "home" ? meta.homeTitle : meta.nereusTitle;
  const description = page === "home" ? meta.homeDescription : meta.nereusDescription;
  const url = pathFor(locale, page);
  const image = { url: `/media/og-${page}.jpg`, width: 1200, height: 630, alt: title };

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: {
      canonical: url,
      languages: { ...Object.fromEntries(locales.map((item) => [item, pathFor(item, page)])), "x-default": pathFor("en", page) },
    },
    openGraph: { type: "website", siteName: "Echlon", locale: ogLocale[locale], url, title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
