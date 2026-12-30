# ClutchZone Backend (Flask)

## Dev run
```sh
cd backend
cp .env.example .env   # edit values
PYTHONPATH=. python3 run.py
```

## Notes
- Uses SQLite by default (`backend/instance/clutchzone.db`).
- Set `DATABASE_URL` for Postgres in production.
- Manual UPI verification only (no fake auto-verification).
- Set `SECRET_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` via environment in production.
