# ClutchZone 2026 — Free Fire MAX Masters

Static single-page website for the **ClutchZone 2026 Free Fire MAX** esports tournament (Hindi/English).

## Features
- Bilingual UI (हिंदी / English) with theme toggle (dark/light)
- Tournament lobby hub (Groups A–D), map rotation, and slot status
- Live match center, custom room/pass unlock flow
- Knockout bracket, standings/MVP leaderboard, Booyah points calculator
- Squad registration + wallet simulation (demo, localStorage-based)
- Cinematic dark/metal/ember visual layer (`css/redesign.css`) + motion/HUD enhancer (`js/cinematic.js`), fully additive
- **Live Platform Pulse** section on the classic home view: shows **real database stats, server tournaments, official leaderboard and announcements** only when a Flask backend responds at `/health`. Otherwise shows an explicit local-demo/offline notice with **zero fabricated live numbers**.
- Locally embedded fonts only — **no external CDNs**, no build step

## Run locally
```sh
python -m http.server 8080
# open http://localhost:8080
```

You can also open `index.html` directly (`file://`) — the site is designed to work without a server.

## Project structure
- `index.html` — SPA markup
- `css/` — styles (`styles.css`, `views.css`, `views-extra.css`, `redesign.css` additive layer, `fonts.css`)
- `js/data.js` — game data + i18n strings (untouched)
- `js/app.js` — app logic/state (untouched)
- `js/backend-links.js` — `/health`-gated nav links to `/app` and `/admin`
- `js/cinematic.js` — additive scroll reveal, pointer spotlight/parallax, back-to-top and real-API Live Platform Pulse controller
- `robots.txt`, `sitemap.xml` — SEO crawler files (served both statically and by Flask)
- `assets/` — images, fonts, favicon

## Full-stack mode (Flask backend — local dev)

The original static site above still works standalone (e.g. on GitHub Pages). To also run the **backend-connected Player Platform** and **Admin Control Center**:

```sh
cd backend
python3 -m pip install --user -r requirements.txt   # Flask, python-dotenv, qrcode
cp .env.example .env
# Edit backend/.env: set SECRET_KEY, ADMIN_EMAIL, ADMIN_PASSWORD (never commit .env)
PYTHONPATH=. python3 run.py
```

Then open:
- `http://localhost:5000/` — existing classic tournament SPA (preserved; auto-shows links to `/app` and `/admin` only when backend is online)
- `http://localhost:5000/app` — **Player Platform** connected to real database APIs:
  - Login / Register / Logout / Forgot-password / Reset-password
  - Real tournaments list (no fake demo tournaments), team registration (BR Solo/Duo/Squad, Clash Squad 4v4)
  - Manual UPI payment: real UPI QR SVG, UTR + screenshot upload; **slot confirmed only after admin approval**
  - Room ID & password: only for approved captains, and **hidden until 10 minutes before match time**
  - Wallet balance/ledger, deposit & withdrawal requests (admin-approved)
  - Membership plans (VIP ₹99, ELITE ₹199, ELITE PRO ₹499 / 30 days) & status/expiry
  - Live streams (YouTube Live embeds; ELITE PRO lock enforced on server)
  - Leaderboard (real DB results only)
- `http://localhost:5000/admin` — **Admin Control Center** (requires `role='admin'`):
  - Modules: Overview, Players, Tournaments, Teams, Payments (screenshot view + approve/reject), Wallet (deposits/withdrawals), Membership (edit future plan prices, review requests), Live Streams, Content (announcements, banners, social links), Prize & Results, Audit Logs.

### Connecting the classic SPA (e.g. GitHub Pages) to an external backend

By default the Live Platform Pulse section and `/app` links use the same origin. To point a separately hosted classic SPA (such as GitHub Pages) at a deployed Flask backend, add this meta tag inside `<head>` of `index.html` (or set `window.CZ_BACKEND_URL` before scripts load):

```html
<meta name="cz-backend-url" content="https://your-flask-backend-domain.example">
```

Also set `CORS_ORIGINS=https://dilipkhant727-a11y.github.io` in the backend environment so cross-origin public GETs are allowed. Use **HTTPS** for the backend when the static site is served over HTTPS (browsers block mixed HTTP content). Without these, an offline/static `file://` page cleanly stays in local demo mode.

### Tests
```sh
# Unit/API tests (9 tests)
PYTHONPATH=backend python3 -m unittest discover -s backend/tests -p 'test_*.py'

# Live HTTP smoke test (spawns real Flask server and exercises cookies/CSRF/uploads)
python3 backend/tests/live_http_smoke.py
```

### Notes & limitations (honest status)
- **Manual UPI verification only.** No fake auto bank/UPI verification. Paying via QR does not confirm a slot by itself.
- **Prize credits** happen only when an admin explicitly submits results/prize amounts.
- SQLite is used in dev; Postgres requires a Postgres driver/migration layer before production deployment.
- Forgot-password logs reset token to server console only in non-production when SMTP is not configured; email delivery needs SMTP settings.
- The classic SPA's own bracket, wallet and `CZ-DEMO-01` room unlock remain **localStorage demo features**; verified accounts, real payments and server-gated room credentials live in `/app` and `/admin`.
- **Public static website:** https://dilipkhant727-a11y.github.io/Clutchzone-/ is **live on GitHub Pages** (deployed from `main` root; canonical/OG/`sitemap.xml`/`robots.txt` match it). Update those URLs if moving to a custom domain.
- On GitHub Pages there is **no Flask backend** at `/health`, so the Live Platform Pulse section intentionally shows the honest "Static / Local Demo Mode" notice (verified: zero broken `/app` links injected, zero fake live stats). To enable live DB feed + `/app` + `/admin` on the public domain, deploy the Flask backend and configure `cz-backend-url` + `CORS_ORIGINS` (see section above).
- Photorealistic 3D character art is intentionally **not** fabricated; the hero uses original SVG/CSS HUD rings, perspective grid, embers and the existing local arena photo. Automatic Top-5 prize distribution and automatic 90/10 split engine are **not** implemented (admin enters result prize amounts explicitly).
