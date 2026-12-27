# GeoTrivia

Geography games that run in a browser or as an iOS app, fully offline.

- **Map challenge**: a blank map of the world or one continent. *Fill in the blanks* (tap a country, then type its name or pick from four) or *Find the country* (from its name, capital or flag). Stopwatch, countdown or no timer. A miss adds 5 seconds and "Show me" adds 15, so guessing never beats knowing.
- **Trivia**: eight categories plus a mixed bag, three difficulties, optional time limit per question.
- **My bests**: best time or score for every setup, saved on the device.

## Run it

`npm start`, then visit http://localhost:8080. There is no build step. Opening `web/index.html` directly also works, but some browsers don't reliably keep best times for local files.

## iOS

`ios/GeoTrivia.xcodeproj` (Xcode 16 or later) wraps `web/` in a native shell. In Xcode, choose your team under Signing & Capabilities and press Run.

Every push that changes the app also builds an **unsigned** IPA on GitHub Actions:
[GeoTrivia.ipa](https://github.com/surproductions/GeoTrivia/releases/download/ios-latest/GeoTrivia.ipa). Sign and install it with Sideloadly or AltStore.

## Code

| Path | What it is |
| --- | --- |
| `web/js/core.js` | Rules, question generator, name matching (no DOM; tested) |
| `web/js/map.js` | Pan, zoom and tap map |
| `web/js/app.js` | Screens and game flow |
| `web/data/questions.js` | Hand-written questions; add your own here |
| `scripts/build-data.mjs` | Regenerates maps, country facts, flags and fonts (`npm install && npm run data`) |

`npm test` checks the map data, name matching and every quiz category.

## Data

197 countries: the 193 UN members, Vatican City, Palestine, Kosovo and Taiwan. Outlines: Natural Earth via world-atlas. Facts: world-countries (ODbL). Population: Wikidata. Flags: flag-icons (MIT). Typeface: Barlow (OFL).
