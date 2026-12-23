import { dictionaries } from "./content";
import { Helm } from "./Helm";
import { localeNames, locales, pathFor, type Locale, type PageKey } from "./i18n";
import { Mark } from "./Mark";

// Plain links: each language has its own root layout, so moving between them is a full page load anyway.
export function Header({ locale, page }: { locale: Locale; page: PageKey }) {
  const { nav } = dictionaries[locale];
  const home = pathFor(locale, "home");
  const nereus = pathFor(locale, "nereus");
  const links = (
    <>
      <a href={nereus} aria-current={page === "nereus" ? "page" : undefined}>{nav.nereus}</a>
      <a href={page === "home" ? "#projects" : `${home}#projects`}>{nav.projects}</a>
      <a href="#pilot">{nav.pilot}</a>
    </>
  );

  return (
    <>
      <header className="site-header">
        <a className="skip" href="#main">{nav.skip}</a>
        <div className="wrap">
          <a className="brand" href={home} aria-label="Echlon">
            <Mark />
            <span>Echlon</span>
          </a>
          <nav className="links" aria-label={nav.label}>{links}</nav>
          <details className="drop language">
            <summary aria-label={`${locale.toUpperCase()}, ${nav.language}`}>{locale.toUpperCase()}</summary>
            <ul>
              {locales.map((item) => (
                <li key={item}>
                  <a href={pathFor(item, page)} hrefLang={item} lang={item} aria-current={item === locale ? "true" : undefined}>{localeNames[item]}</a>
                </li>
              ))}
            </ul>
          </details>
          <details className="drop menu">
            <summary>{nav.menu}</summary>
            <nav aria-label={nav.label}>{links}</nav>
          </details>
        </div>
      </header>
      <Helm label={nav.menu}>{links}</Helm>
    </>
  );
}
