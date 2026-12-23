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

/** Tells the styles before anything is drawn that scenes can follow the scroll. Without it they are laid out as plain pages. */
const markScripted = `document.documentElement.dataset.scripted=""`;

export function SiteShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} className={mona.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: markScripted }} />
        {children}
      </body>
    </html>
  );
}
