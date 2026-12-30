# CLUTCHZONE 2026 — Development Plan (Reality-checked)

## 0. Repo inspection (completed)
- Existing static SPA preserved: `index.html`, `css/*`, `js/data.js`, `js/app.js`, `assets/*`, `README.md`.
- Current behavior: bilingual (HI/EN), dark/light theme, tournament hub/groups, match center, room-pass unlock demo, bracket, standings/MVP, Booyah calculator, squad registration + wallet simulation using `localStorage` (`cz2026_state_ff_v1`).
- Git: `main`, remote `origin` set to `https://github.com/dilipkhant727-a11y/Clutchzone-.git`, clean before this work.
- Backup: copied existing site files to `/data/data/com.termux/files/usr/tmp/opencode/clutchzone-backup-*`.
- Runtime available: Python 3.14 + Flask 3.1.2 + Werkzeug/Jinja2 installed (Termux).

## 1. Hard constraints / decisions needed (blocking for "production")
These require owner action/credentials; they will NOT be faked or hardcoded:
- **GitHub push auth**: HTTPS push requires PAT (or SSH key).
- **Admin credentials**: must be set via env vars on first deploy (`ADMIN_EMAIL`, `ADMIN_PASSWORD`); never committed.
- **Secret key**: `SECRET_KEY` env var required in production.
- **UPI payment verification**: only manual admin verification is implemented. No automatic bank/UPI API verification without an authorized payment gateway/merchant integration.
- **Live streaming**: supports real YouTube Live embed URLs/IDs configured by admin. Not native camera broadcasting.
- **Production DB/hosting**: SQLite for dev; Postgres-ready config provided. Real deployment needs a host (Render/Railway/Fly/VPS), HTTPS, managed Postgres, and env configuration.
- **Email (forgot password)**: needs SMTP/provider creds; dev fallback logs reset token to server log only when explicitly enabled.
- **Photorealistic 3D character artwork**: cannot be fabricated as "licensed/original 3D render" by code alone. The UI will be redesigned to a premium cinematic AAA-inspired style using original CSS/SVG composition and optimized licensed/original static assets; any new raster character art must be supplied/licensed by owner.

## 2. Preservation rules
- Keep existing static site working (GitHub Pages compatible).
- No deletion of working frontend components; new backend lives under `backend/`.
- Existing tournament info/prize/group structure kept; new features are additive/configurable.
- Small verifiable commits; no secrets in git.

## 3. Phased execution

### PHASE 1 — Inspect & backup (DONE)
- Repo inspected, backup created, `.gitignore` added.

### PHASE 2 — Visual redesign (DONE — additive Option B layer)
- `css/redesign.css` loaded after `views-extra.css`; `js/cinematic.js` loaded after `backend-links.js`. `js/app.js` and `js/data.js` are byte-identical to pre-redesign HEAD; zero original IDs / `data-route` / `data-action` hooks removed.
- Dark cinematic palette + light theme overrides, ember/gold gradients, glass-metal cards, HUD ring SVG + perspective grid + CSS embers, gradient hero title, elevated sticky header, styled countdown/metrics/bracket/standings/wallet/prize/vault/drawers/modals/toasts.
- Live Platform Pulse section: `/health`-gated real API calls to `/api/stats`, `/api/tournaments/`, `/api/leaderboard`, `/api/site-content`; honest empty states for empty DB tables and honest offline/local-demo notice when server unreachable, on static hosting without `/health`, or on `file://`. Supports `window.CZ_BACKEND_URL` / `<meta name="cz-backend-url">` with CORS allowlist (`credentials: 'omit'` for public GETs).
- SEO: `robots.txt` + `sitemap.xml` (+ Flask routes), absolute OG/Twitter/canonical URLs at `https://dilipkhant727-a11y.github.io/Clutchzone-/`.
- GitHub push + Pages deploy: **DONE & verified live** at https://dilipkhant727-a11y.github.io/Clutchzone-/ (Pages builds from `main` root via `pages-build-deployment`; verified 200 on HTML/CSS/JS/images/robots/sitemap and clean headless Chromium load with 0 JS errors). Live Pulse stays honestly offline on Pages until a public backend is hosted.
- Verified via headless Chromium CDP: 30/30 functional/offline/file:// overflow checks + 17/17 cross-origin/contrast/Devanagari/zero-CDN checks, 9/9 backend unittests, live HTTP smoke test PASSED.
- Not claimed: licensed photorealistic 3D character art (none added), live backend on GitHub Pages (requires deploying backend + setting `cz-backend-url` + `CORS_ORIGINS` + pushing site).

### PHASE 3 — Frontend pages (integrated SPA + backend-backed pages)
- Keep SPA for public tournament experience.
- Add/upgrade: tournaments listing/detail, leaderboard, membership, live, login/register/profile/wallet pages (server-rendered or API-driven) wired to backend.

### PHASE 4 — Flask backend scaffold (THIS PHASE)
- Modular app factory (`backend/app`), config (dev sqlite / prod postgres), extensions, CLI, migrations-ready.
- Blueprints: public, auth, player, tournaments, payments, wallet, membership, leaderboard, live, admin.
- Error handling, CSRF, secure sessions, rate limiting, upload validation.

### PHASE 5 — Database/models
- Users, Players, Admins/Roles, Tournaments, TournamentModes, Teams, TeamMembers, Registrations, Matches, MatchResults, Payments, Wallets, WalletTransactions, Withdrawals, MembershipPlans, Memberships, Prizes, PrizeDistributions, Streams, Announcements, Banners, SocialLinks, AuditLogs, PasswordResetTokens.
- SQLite dev; `DATABASE_URL` for Postgres.

### PHASE 6 — Auth/accounts
- Register/login/logout/forgot-password/reset, hashed passwords (Werkzeug), server-side validation, profile/UID/IGN/avatar, match history/stats.

### PHASE 7 — Tournaments/teams
- BR Solo/Duo/Squad, CS 4v4, team registration/captain, slot mgmt, deadlines, status, room credentials released only to authorized registered participants 10 min before match.

### PHASE 8 — Payments/wallet
- Manual UPI QR display, UTR + screenshot submission, admin approve/reject, unique UTR, slot confirmed only after approval.
- Wallet ledger with DB transactions/audit log; deposit/withdraw requests admin-approved; prize credits by admin action.

### PHASE 9 — Admin control center
- Separate protected `/admin` with role check; CRUD/manage all content; audit logs.

### PHASE 10 — Leaderboard/membership
- Real DB-backed rankings; membership plans (VIP/ELITE/ELITE PRO) with expiry/status; admin can change future prices.

### PHASE 11 — Live streaming
- YouTube Live embed management; ELITE PRO access restriction for restricted streams.

### PHASE 12 — Testing
- pytest for critical flows (auth, registration, payment state machine, room visibility rule, wallet ledger, admin authz).
- Manual smoke test on mobile/desktop.

### PHASE 13/14/15 — Deploy/docs
- `.env.example`, Procfile/gunicorn config, Postgres-ready settings, GitHub Pages static note + backend deploy instructions, README update.

## 4. Immediate next implementation (safe now)
1. Scaffold Flask backend + models + auth/admin skeleton + config + tests.
2. Add production config templates/docs.
3. Upgrade frontend visuals/content safely while preserving existing behavior.
4. Wire frontend to backend endpoints where available; keep static fallback.
5. Run tests/smoke checks and report exact status.
