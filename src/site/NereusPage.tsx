import { dictionaries } from "./content";
import { CourseOverlay } from "./CourseOverlay";
import { Encounter } from "./Encounter";
import { Footer } from "./Footer";
import { Header } from "./Header";
import type { Locale } from "./i18n";
import { Pilot } from "./Pilot";
import { Scene } from "./Scene";
import { Tablet } from "./Tablet";

const OUTPUT_SENTENCE = "$PNRS,ADV,<utc>,<mode>,<heading>,<rudder>,<rpm ratio>,<min cpa nm>,<tcpa s>,<threats>*hh";
const CLOSE_PASSES = { officers: 12, nereus: 6 };

export function NereusPage({ locale }: { locale: Locale }) {
  const { nereus, home, nav, rendering } = dictionaries[locale];
  const { how, ways, measured, sheet, open } = nereus;

  return (
    <>
      <Header locale={locale} page="nereus" />
      <main id="main">
        <section className="hero hero-nereus" aria-labelledby="hero-title">
          <Scene name="nereus" alt={rendering} wide={[2400, 1350]} tall={[1080, 1944]} priority />
          <CourseOverlay copy={nereus.lines} />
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

        <section className="how" aria-labelledby="how-title">
          <div className="wrap">
            <h2 id="how-title">{how.title}</h2>
            <ol className="steps">
              {how.steps.map(([name, text]) => <li key={name}><h3>{name}</h3><p>{text}</p></li>)}
            </ol>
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
              <div className="fuel">
                <h3>{measured.fuelTitle}</h3>
                <p>{measured.fuel}</p>
              </div>
            </div>

            <h3 id="table-title">{measured.tableTitle}</h3>
            <div className="scroll" tabIndex={0} role="region" aria-labelledby="table-title">
              <table>
                <thead><tr>{measured.head.map((cell, i) => (i ? <th key={cell} scope="col">{cell}</th> : <td key="corner" />))}</tr></thead>
                <tbody>
                  {measured.rows.map(([name, ...cells]) => <tr key={name}><th scope="row">{name}</th>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}
                </tbody>
              </table>
            </div>
            <div className="conditions">
              <h3>{measured.conditionsTitle}</h3>
              <ul>{measured.conditions.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          </div>
        </section>

        <section className="sheet" aria-labelledby="sheet-title">
          <div className="wrap">
            <h2 id="sheet-title">{sheet.title}</h2>
            <dl>
              {sheet.rows.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
              <div><dt>{sheet.noteTitle}</dt><dd><code>{OUTPUT_SENTENCE}</code></dd></div>
            </dl>
          </div>
        </section>

        <section className="open" aria-labelledby="open-title">
          <div className="wrap">
            <div className="opening">
              <h2 id="open-title">{open.title}</h2>
              <p>{open.text}</p>
            </div>
            <dl className="columns">
              {open.items.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
            </dl>
          </div>
        </section>

        <Pilot locale={locale} />
      </main>
      <Footer locale={locale} page="nereus" />
    </>
  );
}
