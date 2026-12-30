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

### Tests
```sh
# Unit/API tests (8 tests)
PYTHONPATH=backend python3 -m unittest discover -s backend/tests -p 'test_*.py'

# Live HTTP smoke test (spawns real Flask server and exercises cookies/CSRF/uploads)
python3 backend/tests/live_http_smoke.py
```

### Notes & limitations (honest status)
- **Manual UPI verification only.** No fake auto bank/UPI verification. Paying via QR does not confirm a slot by itself.
- **Prize credits** happen only when an admin explicitly submits results/prize amounts.
- SQLite is used in dev; Postgres requires a Postgres driver/migration layer before production deployment.
- Forgot-password logs reset token to server console only in non-production when SMTP is not configured; email delivery needs SMTP settings.
- Premium 3D/photorealistic artwork and full static SPA visual redesign are still separate tasks.
