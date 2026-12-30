import os
import sqlite3
from flask import current_app, g


def _sqlite_path(app):
    url = app.config['DATABASE_URL']
    prefix = 'sqlite:///'
    if not url.startswith(prefix):
        raise RuntimeError('Only sqlite DATABASE_URL is supported in this dev build. Set Postgres-ready deploy separately.')
    return url[len(prefix):]


def get_db():
    if 'db' not in g:
        path = _sqlite_path(current_app)
        conn = sqlite3.connect(path)
        conn.row_factory = sqlite3.Row
        conn.execute('PRAGMA foreign_keys = ON')
        g.db = conn
    return g.db


def close_db(_e=None):
    db = g.pop('db', None)
    if db is not None:
        db.close()


SCHEMA = r'''
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'player', -- player|admin
    phone TEXT,
    ff_uid TEXT,
    ff_ign TEXT,
    avatar_url TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tournaments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    game TEXT NOT NULL DEFAULT 'Free Fire MAX',
    mode TEXT NOT NULL, -- BR Solo|BR Duo|BR Squad|Clash Squad 4v4
    status TEXT NOT NULL DEFAULT 'draft', -- draft|published|live|completed|cancelled
    entry_fee_per_player INTEGER NOT NULL DEFAULT 50,
    prize_pool INTEGER NOT NULL DEFAULT 0,
    team_size INTEGER NOT NULL DEFAULT 4,
    max_slots INTEGER NOT NULL DEFAULT 48,
    registration_deadline TEXT,
    match_time TEXT,
    room_id TEXT,
    room_password TEXT,
    room_visible_minutes_before INTEGER NOT NULL DEFAULT 10,
    rules TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tournament_id INTEGER NOT NULL,
    captain_user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    tag TEXT,
    status TEXT NOT NULL DEFAULT 'pending', -- pending|approved|rejected
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    FOREIGN KEY(captain_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS team_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER NOT NULL,
    player_name TEXT NOT NULL,
    ff_uid TEXT,
    ff_ign TEXT,
    role TEXT NOT NULL DEFAULT 'member', -- captain|member|sub
    FOREIGN KEY(team_id) REFERENCES teams(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    tournament_id INTEGER NOT NULL,
    team_id INTEGER,
    amount INTEGER NOT NULL,
    utr TEXT NOT NULL UNIQUE,
    screenshot_path TEXT,
    status TEXT NOT NULL DEFAULT 'pending', -- pending|approved|rejected
    admin_note TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TEXT,
    reviewed_by INTEGER,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    FOREIGN KEY(team_id) REFERENCES teams(id) ON DELETE SET NULL,
    FOREIGN KEY(reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS wallet_accounts (
    user_id INTEGER PRIMARY KEY,
    deposit_balance INTEGER NOT NULL DEFAULT 0,
    winning_balance INTEGER NOT NULL DEFAULT 0,
    bonus_balance INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL, -- deposit|withdraw|entry|prize|adjustment|bonus
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed', -- pending|completed|rejected
    meta TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS memberships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan TEXT NOT NULL, -- VIP|ELITE|ELITE_PRO
    price INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending|active|expired|rejected
    starts_at TEXT,
    expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    is_live INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER,
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    details TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);
'''


def init_db(app):
    path = _sqlite_path(app)
    os_dir = os.path.dirname(path)
    if os_dir:
        os.makedirs(os_dir, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.executescript(SCHEMA)
    conn.commit()
    conn.close()
