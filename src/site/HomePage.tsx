import { dictionaries } from "./content";
import { Edges } from "./Edges";
import { Facts } from "./Facts";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { HeroVideo } from "./HeroVideo";
import { MILE, pathFor, type Locale } from "./i18n";
import { Motion } from "./Motion";
import { Pilot } from "./Pilot";
import { Scene } from "./Scene";
import { Tablet } from "./Tablet";
import { WaitScene } from "./WaitScene";

const projectList = [
  { key: "stowmaster", name: "StowMaster" },
  { key: "deadman", name: "Deadman" },
  { key: "zenith", name: "Zenith" },
] as const;

export function HomePage({ locale }: { locale: Locale }) {
  const { home, nav, facts, rendering } = dictionaries[locale];
  const { nereus, projects, approach } = home;
  const nereusPath = pathFor(locale, "nereus");

  return (
    <>
      <Header locale={locale} page="home" />
      <main id="main">
        <section className="hero hero-home" aria-labelledby="hero-title">
          <div className="view">
            <Scene name="hero" alt={rendering} wide={[2400, 1350]} tall={[1080, 1944]} priority />
            <HeroVideo wide="/media/hero.mp4" tall="/media/hero-tall.mp4" />
          </div>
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

        <WaitScene statement={home.statement} copy={home.wait} unit={MILE[locale]} locale={locale} />

        <section className="feature" aria-labelledby="nereus-title">
          <div className="wrap feature-grid">
            <div>
              <h2 id="nereus-title" className="product">{nereus.title}</h2>
              <p className="intro">{nereus.text}</p>
              <p className="actions"><a className="button dark" href={nereusPath}>{nereus.link}</a></p>
            </div>
            <Tablet alt={nereus.screenAlt} note={nereus.screenNote} />
          </div>
        </section>

        <section className="numbers" aria-label={facts.label}>
          <Facts copy={facts} />
        </section>

        <section id="projects" className="projects" aria-labelledby="projects-title">
          <div className="wrap">
            <h2 id="projects-title">{projects.title}</h2>
            <dl className="listed">
              {projectList.map(({ key, name }) => <div key={key}><dt>{name}</dt><dd>{projects.items[key]}</dd></div>)}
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
      <Edges />
      <Motion />
    </>
  );
}
