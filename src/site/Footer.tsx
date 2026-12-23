import Link from "next/link";
import { dictionaries } from "./content";
import { CONTACT_EMAIL, localeNames, locales, pathFor, type Locale, type PageKey } from "./i18n";
import { Mark } from "./Mark";

export function Footer({ locale, page }: { locale: Locale; page: PageKey }) {
  const { footer, nav } = dictionaries[locale];
  const home = pathFor(locale, "home");
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-brand">
          <Mark />
          <p>Echlon<br />{footer.line}</p>
        </div>
        <ul>
          <li><a href={pathFor(locale, "nereus")}>{nav.nereus}</a></li>
          <li><a href={`${home}#projects`}>{nav.projects}</a></li>
          <li><Link href="/navsight" prefetch={false}>NavSight</Link></li>
          <li><Link href="/morse" prefetch={false}>MorseChat</Link></li>
        </ul>
        <ul>
          {locales.map((item) => <li key={item}><a href={pathFor(item, page)} hrefLang={item} lang={item}>{localeNames[item]}</a></li>)}
        </ul>
        <ul>
          <li><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></li>
          <li><a href="https://github.com/imag0/Nereus-RT">GitHub</a></li>
        </ul>
        <p className="credits">{footer.notNavigation} {footer.credits}</p>
      </div>
    </footer>
  );
}
