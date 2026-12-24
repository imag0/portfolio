import { dictionaries } from "./content";
import { CONTACT_EMAIL, type Locale } from "./i18n";
import { Mark } from "./Mark";
import { PilotForm } from "./PilotForm";
import { Scene } from "./Scene";

export function Pilot({ locale }: { locale: Locale }) {
  const { pilot, rendering } = dictionaries[locale];
  return (
    <section id="pilot" className="pilot" aria-labelledby="pilot-title">
      {/* The logo itself, with the sea inside it and a ship passing through the pupil. */}
      <div className="pilot-eye">
        <div className="lens">
          <Scene name="overhead" alt={rendering} wide={[2200, 840]} />
          <Mark part="ring" />
        </div>
        <Mark part="lids" />
      </div>
      <div className="wrap split">
        <div>
          <h2 id="pilot-title">{pilot.title}</h2>
          <p className="intro">{pilot.text}</p>
          <dl className="plain">
            {pilot.ways.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
          </dl>
          <p className="mail">{pilot.emailLabel}<br /><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
        </div>
        <PilotForm copy={pilot.form} locale={locale} />
      </div>
    </section>
  );
}
