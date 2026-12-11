# NEREUS RT product site

The deployment root is [public](public/). The site uses static HTML, CSS and one script for loading the demonstration on demand. It has no package installation, build step or environment variables.

## Local preview

From `sites/nereus`, run:

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory public
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080).

## Vercel deployment

1. Import the Portfolio Git repository as a separate Vercel project. Set its Root Directory to `sites/nereus`. The included configuration selects the Other framework preset and publishes `public`.
2. Verify the root page, the direct media URLs and the embedded player on the preview deployment.
3. Add `nereus.echlon.dev` under the new project's Domains settings and publish the exact DNS record Vercel supplies. After domain verification, check HTTPS and the canonical and social preview URLs.

Any static host can serve the contents of `public` at the subdomain root.

## Sources

- The Echlon mark comes from the Portfolio site's `public/logo_echlon.svg`. The self-hosted Latin font files are the same Inter and JetBrains Mono variable fonts used by the Portfolio layout. Their OFL texts are included beside them.
- The tactical chart is cropped from `NEREUS_RT_RELEASES/v1.1.1-final/validation/browser/tactical.png`. The demonstration poster and engineering image use the corresponding release captures. The social preview includes the same tactical crop.
- The runtime diagram comes from `NEREUS_RT_PUBLIC/docs/media/validation/05-architecture.png`. The performance figures are from the public Phase I and II campaigns. ECO behavior and its scope follow the v1.1.1 release documentation. [Public validation evidence](https://github.com/imag0/Nereus-RT/blob/v1.1.1/validation/PUBLIC_EVIDENCE.md) · [v1.1.1 release](https://github.com/imag0/Nereus-RT/releases/tag/v1.1.1)
