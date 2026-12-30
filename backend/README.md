# ClutchZone Backend (Flask)

## Dev run
```sh
cd backend
cp .env.example .env   # edit values
# export env vars (Termux does not auto-load .env without python-dotenv):
export SECRET_KEY="your-random-secret"
export ADMIN_EMAIL="admin@example.com"
export ADMIN_PASSWORD="strong-password"
PYTHONPATH=. python3 run.py
```
Server runs at `http://localhost:5000`.

## Run tests
From project root:
```sh
PYTHONPATH=backend python3 -m unittest discover -s backend/tests -p 'test_*.py'
```

## Implemented endpoints (skeleton -> working core flows)
- Health: `GET /health`
- Public stats (DB-derived, zero when empty): `GET /api/stats`
- Public tournaments: `GET /api/tournaments/`, `GET /api/tournaments/<id>`
- Auth (CSRF protected via `X-CSRF-Token` header from `GET /api/auth/csrf`):
  - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
  - `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` (dev logs reset token to server console if SMTP unset)
- Player: `GET /api/player/me`, `POST /api/player/profile`
- Tournaments:
  - Admin: `POST /api/tournaments/`, `PATCH /api/tournaments/<id>`
  - Player: `POST /api/tournaments/<id>/register-team`
  - Room credentials: `GET /api/tournaments/<id>/room` (authorized approved captain only, or admin; hidden until 10 minutes before `match_time` for players)
- Manual UPI payments:
  - `GET /api/payments/config`
  - `POST /api/payments/submit` (multipart: `tournament_id`, `team_id`, `utr`, `screenshot`; unique UTR enforced)
  - `GET /api/payments/my`
  - Admin: `GET /api/payments/admin/pending`, `POST /api/payments/admin/<id>/review` (`action=approve|reject`)
  - Team slot becomes `approved` only when payment is approved by admin (never on submission).
- Wallet:
  - `GET /api/wallet/me`, `POST /api/wallet/deposit-request`, `POST /api/wallet/withdraw-request`
  - Admin: `GET /api/wallet/admin/withdrawals`, `POST /api/wallet/admin/withdrawals/<id>/review`, `POST /api/wallet/admin/deposits/<id>/review`
- Membership:
  - `GET /api/membership/plans` (VIP ₹99, ELITE ₹199, ELITE PRO ₹499, 30 days)
  - `GET /api/membership/my`, `POST /api/membership/request`
  - Admin: `GET /api/membership/admin/plans`, `PATCH /api/membership/admin/plans/<code>` (changes future prices), `POST /api/membership/admin/<id>/review`
- Streams / Leaderboard / Results:
  - `GET /api/streams` (YouTube Live embed URLs only; restricted streams require active ELITE PRO or admin)
  - `POST /api/admin/streams` (admin)
  - `GET /api/leaderboard?period=all|weekly|monthly&sort=points|kills|wins` (real DB `match_results` only; empty until results exist)
  - `POST /api/admin/results` (admin declares results and explicitly credits prize amounts to winning team captains)
- Admin protected endpoints (require `role='admin'`):
  - `GET /api/admin/overview`, `/users`, `/tournaments`, `/teams`, `/payments`, `/audit-logs`, `/status`

## Security notes
- Session cookie `HttpOnly`, `SameSite=Lax` (`Secure` in `FLASK_ENV=production`).
- CSRF required on POST/PATCH/DELETE for state-changing endpoints (send `X-CSRF-Token`).
- Passwords hashed with Werkzeug PBKDF2.
- Admin routes require `role == 'admin'` (server-side check).
- UPI payment verification is manual only — there is no fake bank auto-verification.
- Admin prize credits happen only when admin explicitly posts results.
