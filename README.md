# ClutchZone 2026 — Free Fire MAX Masters

Static single-page website for the **ClutchZone 2026 Free Fire MAX** esports tournament (Hindi/English).

## Features
- Bilingual UI (हिंदी / English) with theme toggle (dark/light)
- Tournament lobby hub (Groups A–D), map rotation, and slot status
- Live match center, custom room/pass unlock flow
- Knockout bracket, standings/MVP leaderboard, Booyah points calculator
- Squad registration + wallet simulation (demo, localStorage-based)
- No build step, no external runtime dependencies

## Run locally
```sh
python -m http.server 8080
# open http://localhost:8080
```

You can also open `index.html` directly (`file://`) — the site is designed to work without a server.

## Project structure
- `index.html` — SPA markup
- `css/` — styles (`styles.css`, `views.css`, `views-extra.css`, `fonts.css`)
- `js/data.js` — game data + i18n strings
- `js/app.js` — app logic/state
- `assets/` — images, fonts, favicon
