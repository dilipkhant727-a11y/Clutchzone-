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

### PHASE 2 — Visual redesign (SAFE, incremental)
- Evolve existing SPA to premium AAA-inspired look (dark cinematic palette, glass/metal surfaces, neon accents, animated hero, better typography/layout).
- Keep existing sections/content functional; add new sections (stats/modes/winners/leaderboard/community) backed by real API data or explicit "no data yet" states (never fake stats).
- Mobile-first responsive, reduced-motion support, no horizontal overflow.
- Add SEO/OG/favicon/sitemap/robots.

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
