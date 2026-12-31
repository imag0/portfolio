# echlon.dev

The Echlon website, built with Next.js and deployed on Vercel.

| Path | What it is |
| --- | --- |
| `/`, `/nereus` | Company and product pages in English |
| `/pl`, `/de`, `/nl` and `/<lang>/nereus` | The same pages in Polish, German and Dutch |
| `/navsight`, `/morse`, `/assistant`, `/where`, `/success`, `/landing_qr` | Existing tools, unchanged |
| `/api/pilot` | Receives the pilot request form |
| `/spider` | Download page for the Price spider Android app. `public/spider/searxng.sh` sets up its free web search on a VPS |
| `/game`, `/game/<code>` | «Семейное дело», a family board game in Russian: the tablet opens `/game`, phones join by QR |
| `/bunker`, `/bunker/<code>` | «Бункер», a party game in Russian with the same setup |

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build && npm start
npm run lint
npm test         # rules of «Семейное дело»
```

## Where things are

- `src/site/content/*.ts` holds every word on the company and product pages, one file per language. `en.ts` defines the shape, so TypeScript reports a missing translation.
- `src/site/` holds the components and `site.css`.
- `src/app/(en)` and `src/app/(intl)/[lang]` are the routes for those pages. `src/app/(tools)` holds the older pages with their own layout and Tailwind styles.
- `public/media/` holds the images. The ships are computer renderings. The course lines on the Nereus hero (`src/site/courses.json`) were projected with the camera of that rendering, so replace the image, its loop (`nereus-tall.mp4`) and the lines together.
- `src/site/Motion.tsx` and the "Motion" part of `site.css` hold the smaller scroll motion. All motion is off for visitors who ask for reduced motion, and the pages are complete without JavaScript.

## The look

It comes from the logo: an eye whose pupil is a ship's wheel.

- **It sees.** The sea from above is the main picture. It fills the eye over the pilot form and the two scenes that play with the scroll.
- **It steers.** Controls carry the wheel: main buttons, the floating menu (`Helm.tsx`) and the crossing slider. `Mark.tsx` holds the logo in parts so that they can move.
- **Corners of an eye.** Boxes are round and sharp in turn (`--leaf`, `--leaf-large`).
- **Chart magenta** marks only what Nereus recommends and the step to it.

## Scroll scenes

`WaitScene.tsx` (home) and `HowScene.tsx` (Nereus, "How it works") stay on the screen while the page scrolls and draw one frame from the scroll position. `pinned.ts` holds what they share: the drawing helpers, the smoothing and the pictures (`sea`, `sea-near`, `ship-top`, `ship-top-other`).

- Distances, turns and times are computed in `crossing.ts` from the Open Crossing scenario, so the scenes and the demo always agree.
- Upright screens put the words under the picture, and all others put them beside it (`layoutOf` and the media queries in `site.css` must match).
- With reduced motion or without JavaScript, each scene is a still picture with its text below.

The stages in "From simulator to ship" are full-screen pictures (`stage-*.webp`) that slide over each other with `position: sticky`.

## The traffic chart

"Check it against real ships" on the Nereus page (`Traffic.tsx`, drawn by `traffic.ts`) replays `public/data/traffic.json`. Visitors drag the chart and tap a ship to see where it was expected and where it then sailed.

- The recording is 5 July 2017, 16:20 to 16:40 UTC, in the approaches to Gothenburg. It is Danish Maritime Authority data, taken from the sample `data/ais.gpkg` in [movingpandas-examples](https://github.com/movingpandas/movingpandas-examples). Names and MMSI numbers are not in the file.
- The predictions come from the target predictor of [Nereus RT](https://github.com/imag0/Nereus-RT), its constant-turn tier for low-risk ships, with 10 m for the accuracy of an AIS position. Each uses only reports received before it was made. This is not the build in the technical specification, and the note under the chart says so.
- The bars over the slider (`Timeline.tsx`) show the error of the chosen ship through the whole recording, on a scale that starts at zero and fits its largest error. The dashed line is the edge of the circle, and amber bars are beyond it. The crossing demo uses the same control for the distance between the two ships.
- `ops/traffic/build.py` writes the file from any day of the Danish archive. For another place, change the box and the start:

```bash
python3 ops/traffic/build.py aisdk-2025-02-27.csv --nereus ../Nereus-RT --start "2025-02-27 08:00" --box 12.0 54.3 12.4 54.6
```

- The script prints how often a ship was inside its circle. After a new recording, update those two figures, the place and the date in all four language files, and `public/media/traffic.webp`, the picture for visitors without scripts.

## Pilot request form

The form sends mail through [Resend](https://resend.com) when both variables are set in Vercel:

| Variable | Value |
| --- | --- |
| `RESEND_API_KEY` | An API key with sending access |
| `PILOT_FROM` | A sender on a domain verified in Resend, for example `Echlon website <website@echlon.dev>` |

Requests go to the address in `CONTACT_EMAIL` (`src/site/i18n.ts`). Without the variables, the form offers the visitor a ready-made email to that address.

## Numbers on the Nereus page

Every figure comes from the benchmark reports and is shown with the conditions it was measured under. When a figure changes, update all four language files and the table in the results section.

## «Семейное дело» (`/game`)

A board game for 1 to 4 people. The tablet shows a 3D city; every decision is made on a phone. Free seats can be filled with players run by the server.

It needs no database, keys or environment variables: a game lives for 30 days in the same Runtime Cache that «Бункер» uses.

- `src/delo/engine.ts` holds the rules as pure functions. A game is a stack of questions; the top one waits for an answer, which removes it and opens the next. A save in the middle of a duel is therefore the same as a save between turns. Money and randomness exist only here.
- A turn is three dice, of which the player uses any two. Secret missions (`MISSIONS`), town news that changes the rules every second round (`NEWS`), one perk per piece and the trick cards all live in `content.ts`; games saved before they existed are filled in by `upgrade()`.
- `src/delo/tick.ts` is one step of time. Only the tablet's requests run it, so each cache entry has a single writer. Every question has a key that changes after the answer, which makes a second tap harmless.
- `src/delo/view.ts` decides what leaves the server. A player's dirty money is sent only to that player's phone, except for the sum found in a raid and the final results.
- `src/delo/seal.ts`: after every change the tablet receives an encrypted copy of the game, and only the phones hold the key. If the cache loses the game, the two together restore it.
- `src/delo/board.ts` is the map (cells, prices, shape), `content.ts` the texts, `bot.ts` the server-run players, who also play the simulations.
- `src/delo/scene/` is the Three.js part, with no asset files: `buildings.ts`, `pieces.ts` and `props.ts` build the models from simple solids, `shows.ts` has the big scenes, `stage.ts` directs the camera and plays the log. The city's shadow map is redrawn only after `city.stale`, and behind a close-up the city is drawn into a half-size target every few frames. `public/delo/*.webp` are pictures of the same models for the phones.
- `src/delo/ui/` is the tablet, the phone and the synthesised sounds.

```bash
npm test                              # every rule and 1000 simulated games
npm run build && npm run test:e2e     # a tablet and four phones in Chrome, then 1 to 3 players
SHOTS=shots npm run test:e2e          # the same, saving pictures of the screens
```

`DELO_SPEED` speeds up the clock for the end-to-end test. Leave it unset in production.

## «Бункер» (`/bunker`)

A co-operative survival game with a thief in it, for 1 to 12 players. Each day the tablet shows a crisis; every phone picks a post and plays a mini-game, and the stars feed five gauges. At night each phone secretly helps, gambles or steals. In the morning the table looks for the thief. A gauge that hits zero, or ends below the red line, costs a seat in the escape capsule. If there are not enough seats, the players vote.

It needs no database, keys or environment variables. Rooms live for six hours in the [Runtime Cache](https://vercel.com/docs/runtime-cache) that comes with every Vercel plan; `npm run dev` and `npm start` use process memory instead.

- `src/bunker/engine.ts` holds the rules as one pure function, `advance()`. Only the tablet's requests change a room. A phone writes only to its own inbox entry, which the tablet's next request reads. Every cache entry therefore has a single writer, and no locking is needed. The difficulty is in `decay`, `GAIN`, `RED` and `startDay()`.
- `publicView()` and `playerView()` decide what leaves the server. Closed cards and night choices go only to the phone they belong to. The phone proves who it is with a secret kept in its `localStorage`, which is also how it gets its character back after a reload. Another phone can take the character over only after someone taps «Пустить» on the tablet.
- `src/bunker/ui/MiniGame.tsx` holds the ten mini-games, two per post. The phone reports its own stars, so a determined player could cheat.
- `src/bunker/content/*.ts` holds the texts, one per line: `text|tags`. Letters are the gauges (`f` food, `h` health, `t` tech, `o` order, `m` morale), words are flags. `family-*` and `adult-*` are separate pools, `days.ts` has the night choices. To add a card, add a line.
- `src/bunker/ending.ts` turns pairs of flags into the morning stories and final fates. `src/bunker/rules.ts` describes the abilities.
- Devices ask the server about once a second and stop after 15 idle minutes. The Hobby plan includes 1M cache reads and 200K writes a month, shared by all projects of the account.

## Family games on the VPS

`ops/family-games/server.ts` runs the `/api/delo` and `/api/bunker` handlers on our own server, with process memory saved to disk instead of Vercel's metered Runtime Cache. The pages stay on Vercel.

- `npm run build` first bundles it into `public/family/server.js` (not in git). The VPS checks for a new bundle every five minutes and goes back to the old one if the new one does not start.
- Install or update: `curl -fsSL https://echlon.dev/family/install.sh | bash`. Remove: the same with `bash -s remove`. Logs: `journalctl -u family-games`.
- `src/lib/home.ts` decides where a game lives. Codes below 50000 belong to the VPS, the rest to Vercel. If the VPS does not answer when a game is created, the game starts on Vercel.
- On the VPS a question about news (`wait` in the body) stays open until something changes, eight seconds at most (`src/lib/live.ts`). Replies carry `live: true`, and the devices stop polling on a timer. Vercel ignores `wait`, so timers still work there.
