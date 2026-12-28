import { dictionaries } from "./content";
import { CourseOverlay } from "./CourseOverlay";
import { Edges } from "./Edges";
import { Encounter } from "./Encounter";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { HeroVideo } from "./HeroVideo";
import { HowScene } from "./HowScene";
import { MILE, type Locale } from "./i18n";
import { Motion } from "./Motion";
import { Pilot } from "./Pilot";
import { Scene } from "./Scene";
import { Tablet } from "./Tablet";
import { Traffic } from "./Traffic";

/** Behind the three stages: the bridge simulator, a ship under way, and the same ship in fog. */
const STAGE_PICTURES = ["stage-simulator", "stage-trial", "stage-fog"];
const CLOSE_PASSES = { officers: 12, nereus: 6 };

export function NereusPage({ locale }: { locale: Locale }) {
  const { nereus, home, nav, rendering } = dictionaries[locale];
  const { how, ways, measured, sheet, stage } = nereus;

  return (
    <>
      <Header locale={locale} page="nereus" />
      <main id="main">
        <section className="hero hero-nereus" aria-labelledby="hero-title">
          <div className="view">
            <Scene name="nereus" alt={rendering} wide={[2400, 1350]} tall={[1080, 1944]} priority />
            <HeroVideo tall="/media/nereus-tall.mp4" />
            <CourseOverlay copy={nereus.lines} />
          </div>
          <div className="wrap">
            <h1 id="hero-title">{nereus.title}</h1>
            <div className="hero-foot">
              <p className="intro">{nereus.lead}</p>
              <p className="actions">
                <a className="button light" href="#pilot">{nav.pilot}</a>
                <a className="button ghost" href="#results">{nereus.results}</a>
              </p>
              <p className="status">{nereus.status}</p>
            </div>
          </div>
          <p className="scene-note">{rendering}</p>
        </section>

        <section className="meeting" aria-labelledby="meeting-title">
          <div className="wrap">
            <div className="opening">
              <h2 id="meeting-title">{nereus.encounter.title}</h2>
              <p>{nereus.encounter.text}</p>
            </div>
            <Encounter copy={nereus.encounter} locale={locale} />
            <p className="note">{nereus.encounter.note}</p>
          </div>
        </section>

        <section id="results" className="results" aria-labelledby="results-title">
          <div className="wrap">
            <div className="opening">
              <h2 id="results-title">{measured.title}</h2>
              <p>{measured.text}</p>
            </div>
            <div className="findings">
              <figure className="bars">
                <figcaption>{measured.chartTitle}</figcaption>
                <dl>
                  <div><dt>{measured.officers}</dt><dd><i style={{ width: "100%" }} /><b>{CLOSE_PASSES.officers}</b></dd></div>
                  <div className="ours"><dt>{measured.nereus}</dt><dd><i style={{ width: `${(100 * CLOSE_PASSES.nereus) / CLOSE_PASSES.officers}%` }} /><b>{CLOSE_PASSES.nereus}</b></dd></div>
                </dl>
              </figure>
              <dl className="stats">
                {measured.stats.map(([value, text]) => <div key={value}><dt>{value}</dt><dd>{text}</dd></div>)}
              </dl>
            </div>
            <details className="evidence">
              <summary id="table-title">{measured.details}</summary>
              <div className="scroll" tabIndex={0} role="region" aria-labelledby="table-title">
                <table>
                  <thead><tr>{measured.head.map((cell, i) => (i ? <th key={cell} scope="col">{cell}</th> : <td key="corner" />))}</tr></thead>
                  <tbody>
                    {measured.rows.map(([name, ...cells]) => <tr key={name}><th scope="row">{name}</th>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}
                  </tbody>
                </table>
              </div>
              <ul>{measured.conditions.map((item) => <li key={item}>{item}</li>)}</ul>
            </details>
          </div>
        </section>

        <HowScene copy={how} lines={nereus.lines} unit={MILE[locale]} locale={locale} />

        <section className="meeting" aria-labelledby="traffic-title">
          <div className="wrap">
            <div className="opening">
              <h2 id="traffic-title">{nereus.traffic.title}</h2>
              <p>{nereus.traffic.text}</p>
            </div>
            <Traffic copy={nereus.traffic} controls={nereus.encounter} locale={locale} />
            <p className="note">{nereus.traffic.note}</p>
          </div>
        </section>

        <section className="ways" aria-labelledby="ways-title">
          <div className="wrap">
            <h2 id="ways-title">{ways.title}</h2>
            <figure className="bridge">
              {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized file */}
              <img src="/media/nereus-bridge.webp" srcSet="/media/nereus-bridge-1100.webp 1100w, /media/nereus-bridge.webp 1920w" sizes="(max-width: 1360px) 92vw, 1240px" alt={ways.bridgeAlt} width={1920} height={1009} loading="lazy" decoding="async" />
              <figcaption>{ways.bridgeNote}</figcaption>
            </figure>
            <dl className="columns">
              {ways.items.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
            </dl>
            <div className="ways-live">
              <Tablet alt={home.nereus.screenAlt} note={home.nereus.screenNote} />
              <div className="source">
                <p>{ways.open}</p>
                <p><a className="more" href="https://github.com/imag0/Nereus-RT">{ways.openLink}</a></p>
                <p><a className="more" href="https://www.youtube.com/watch?v=P8Og0WxlcsQ">{ways.videoLink}</a></p>
              </div>
            </div>
          </div>
        </section>

        <section className="sheet" aria-labelledby="sheet-title">
          <div className="wrap">
            <h2 id="sheet-title">{sheet.title}</h2>
            <dl className="facts">
              {sheet.figures.map(([value, text]) => <div key={value}><dt>{value}</dt><dd>{text}</dd></div>)}
            </dl>
            <dl className="rows">
              {sheet.rows.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className="stage" aria-labelledby="stage-title">
          <h2 id="stage-title" className="wrap">{stage.title}</h2>
          <ol className="deck">
            {stage.steps.map(([name, text], i) => (
              <li key={name} className={STAGE_PICTURES[i]}>
                {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized file */}
                <img src={`/media/${STAGE_PICTURES[i]}.webp`} alt="" loading="lazy" decoding="async" />
                <div className="wrap"><h3>{name}</h3><p>{text}</p></div>
              </li>
            ))}
          </ol>
          <p className="wrap note">{stage.note}</p>
        </section>

        <Pilot locale={locale} />
      </main>
      <Footer locale={locale} page="nereus" />
      <Edges />
      <Motion />
    </>
  );
}
