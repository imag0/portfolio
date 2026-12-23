import { Mona_Sans } from "next/font/google";
import type { ReactNode } from "react";
import type { Locale } from "./i18n";
import "./site.css";

const mona = Mona_Sans({
  variable: "--font-mona",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  display: "swap",
});

export function SiteShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} className={mona.variable}>
      <body>{children}</body>
    </html>
  );
}
