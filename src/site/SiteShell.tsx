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

/** Marks every page after the first of a visit, before anything is drawn, so the opening plays in full only once. */
const markSeen = `try{if(sessionStorage.getItem("seen"))document.documentElement.dataset.seen="";sessionStorage.setItem("seen","1")}catch{}`;

export function SiteShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} className={mona.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: markSeen }} />
        {children}
      </body>
    </html>
  );
}
