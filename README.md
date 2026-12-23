# echlon.dev

The Echlon website, built with Next.js and deployed on Vercel.

| Path | What it is |
| --- | --- |
| `/`, `/nereus` | Company and product pages in English |
| `/pl`, `/de`, `/nl` and `/<lang>/nereus` | The same pages in Polish, German and Dutch |
| `/navsight`, `/morse`, `/assistant`, `/where`, `/success`, `/landing_qr` | Existing tools, unchanged |
| `/api/pilot` | Receives the pilot request form |

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build && npm start
npm run lint
```

## Where things are

- `src/site/content/*.ts` holds every word on the company and product pages, one file per language. `en.ts` defines the shape, so TypeScript reports a missing translation.
- `src/site/` holds the components and `site.css`.
- `src/app/(en)` and `src/app/(intl)/[lang]` are the routes for those pages. `src/app/(tools)` holds the older pages with their own layout and Tailwind styles.
- `public/media/` holds the images. The ships are computer renderings. The course lines on the Nereus hero (`src/site/courses.json`) were projected with the camera of that rendering, so replace the image, its loop (`nereus-tall.mp4`) and the lines together.
- Scroll motion runs on phones only and lives in `src/site/Motion.tsx` and the "Motion on phones" part of `site.css`. It is off for visitors who ask for reduced motion.

## Pilot request form

The form sends mail through [Resend](https://resend.com) when both variables are set in Vercel:

| Variable | Value |
| --- | --- |
| `RESEND_API_KEY` | An API key with sending access |
| `PILOT_FROM` | A sender on a domain verified in Resend, for example `Echlon website <website@echlon.dev>` |

Requests go to the address in `CONTACT_EMAIL` (`src/site/i18n.ts`). Without the variables, the form offers the visitor a ready-made email to that address.

## Numbers on the Nereus page

Every figure comes from the benchmark reports and is shown with the conditions it was measured under. When a figure changes, update all four language files and the table in the results section.
