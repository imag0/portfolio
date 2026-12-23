import { dictionaries } from "./content";
import { Facts } from "./Facts";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { HeroVideo } from "./HeroVideo";
import { pathFor, type Locale } from "./i18n";
import { Pilot } from "./Pilot";
import { Scene } from "./Scene";
import { Tablet } from "./Tablet";

const pictured = [
  { key: "navsight", name: "NavSight", href: "/navsight", image: "/media/project-navsight.webp" },
  { key: "morse", name: "MorseChat", href: "/morse", image: "/media/project-morsechat.webp" },
] as const;
const listed = [
  { key: "stowmaster", name: "StowMaster" },
  { key: "deadman", name: "Deadman" },
  { key: "zenith", name: "Zenith" },
] as const;

export function HomePage({ locale }: { locale: Locale }) {
  const { home, nav, facts, rendering } = dictionaries[locale];
  const { nereus, projects, approach } = home;
  const nereusPath = pathFor(locale, "nereus");
  const alts = { navsight: projects.navsightAlt, morse: projects.morseAlt };

  return (
    <>
      <Header locale={locale} page="home" />
      <main id="main">
        <section className="hero hero-home" aria-labelledby="hero-title">
          <Scene name="hero" alt={rendering} wide={[2400, 1350]} tall={[1080, 1944]} priority />
          <HeroVideo src="/media/hero.mp4" />
          <div className="wrap">
            <h1 id="hero-title">{home.title}</h1>
            <div className="hero-foot">
              <p className="intro">{home.lead}</p>
              <p className="actions">
                <a className="button light" href={nereusPath}>{home.primary}</a>
                <a className="button ghost" href="#pilot">{nav.pilot}</a>
              </p>
            </div>
          </div>
          <p className="scene-note">{rendering}</p>
        </section>

        <section className="statement">
          <div className="wrap"><p>{home.statement}</p></div>
        </section>

        <section className="feature" aria-labelledby="nereus-title">
          <div className="wrap feature-grid">
            <div>
              <h2 id="nereus-title" className="product">{nereus.title}</h2>
              <p className="intro">{nereus.text}</p>
              <p className="actions"><a className="button light" href={nereusPath}>{nereus.link}</a></p>
            </div>
            <Tablet alt={nereus.screenAlt} note={nereus.screenNote} />
          </div>
          <Facts copy={facts} />
        </section>

        <section id="projects" className="projects" aria-labelledby="projects-title">
          <div className="wrap">
            <h2 id="projects-title">{projects.title}</h2>
            <div className="pictured">
              {pictured.map(({ key, name, href, image }) => (
                <article key={key}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized file */}
                  <a className="shot" href={href} tabIndex={-1} aria-hidden="true"><img src={image} alt={alts[key]} width={1200} height={750} loading="lazy" decoding="async" /></a>
                  <h3>{name}</h3>
                  <p>{projects.items[key]}</p>
                  <a className="more" href={href}>{projects.open.replace("{name}", name)}</a>
                </article>
              ))}
            </div>
            <dl className="listed">
              {listed.map(({ key, name }) => <div key={key}><dt>{name}</dt><dd>{projects.items[key]}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className="approach" aria-labelledby="approach-title">
          <div className="wrap">
            <h2 id="approach-title">{approach.title}</h2>
            <dl className="columns">
              {approach.items.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
            </dl>
          </div>
        </section>

        <Pilot locale={locale} />
      </main>
      <Footer locale={locale} page="home" />
    </>
  );
}
