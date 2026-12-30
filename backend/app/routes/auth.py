import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from flask import Blueprint, jsonify, request, session, current_app
from werkzeug.security import generate_password_hash, check_password_hash

from ..db import get_db
from ..rate_limit import rate_limit
from ..security import login_user, logout_user, current_user, require_login, csrf_token, require_csrf, audit, ensure_wallet

bp = Blueprint('auth', __name__, url_prefix='/api/auth')
EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')


def _json():
    return request.get_json(silent=True) or {}


@bp.get('/csrf')
def get_csrf():
    return jsonify({'ok': True, 'csrf_token': csrf_token()})


@bp.post('/register')
@rate_limit(max_hits=10, window_sec=300)
@require_csrf
def register():
    data = _json()
    name = (data.get('name') or '').strip()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    phone = (data.get('phone') or '').strip() or None
    ff_uid = (data.get('ff_uid') or '').strip() or None
    ff_ign = (data.get('ff_ign') or '').strip() or None

    if len(name) < 2:
        return jsonify({'ok': False, 'error': 'Name is required.'}), 400
    if not EMAIL_RE.match(email):
        return jsonify({'ok': False, 'error': 'Valid email is required.'}), 400
    if len(password) < 8:
        return jsonify({'ok': False, 'error': 'Password must be at least 8 characters.'}), 400

    db = get_db()
    exists = db.execute('SELECT id FROM users WHERE email = ?', (email,)).fetchone()
    if exists:
        return jsonify({'ok': False, 'error': 'Email already registered.'}), 409

    pw_hash = generate_password_hash(password)
    cur = db.execute(
        'INSERT INTO users (name, email, password_hash, role, phone, ff_uid, ff_ign) VALUES (?,?,?,?,?,?,?)',
        (name, email, pw_hash, 'player', phone, ff_uid, ff_ign)
    )
    user_id = cur.lastrowid
    ensure_wallet(user_id)
    db.commit()
    user = db.execute('SELECT id, name, email, role, phone, ff_uid, ff_ign FROM users WHERE id=?', (user_id,)).fetchone()
    login_user(user)
    audit('user_registered', 'user', user_id, f'email={email}', actor_user_id=user_id)
    return jsonify({'ok': True, 'user': dict(user)}), 201


@bp.post('/login')
@rate_limit(max_hits=15, window_sec=300)
@require_csrf
def login():
    data = _json()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    if not email or not password:
        return jsonify({'ok': False, 'error': 'Email and password are required.'}), 400
    db = get_db()
    user = db.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()
    if not user or not check_password_hash(user['password_hash'], password):
        return jsonify({'ok': False, 'error': 'Invalid email or password.'}), 401
    ensure_wallet(user['id'])
    login_user(user)
    audit('user_login', 'user', user['id'], f'email={email}', actor_user_id=user['id'])
    safe = {k: user[k] for k in ('id', 'name', 'email', 'role', 'phone', 'ff_uid', 'ff_ign', 'avatar_url')}
    return jsonify({'ok': True, 'user': safe})


@bp.post('/logout')
@require_csrf
def logout():
    uid = session.get('user_id')
    logout_user()
    if uid:
        # audit after clear means no actor in session; record explicitly
        db = get_db()
        db.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details) VALUES (?,?,?,?,?)',
                   (uid, 'user_logout', 'user', str(uid), None))
        db.commit()
    return jsonify({'ok': True})


@bp.get('/me')
def me():
    user = current_user()
    if not user:
        return jsonify({'ok': True, 'authenticated': False, 'user': None})
    return jsonify({'ok': True, 'authenticated': True, 'user': dict(user)})


@bp.post('/forgot-password')
@rate_limit(max_hits=5, window_sec=300)
@require_csrf
def forgot_password():
    data = _json()
    email = (data.get('email') or '').strip().lower()
    # Always return generic response to avoid account enumeration.
    generic = {'ok': True, 'message': 'If the account exists, a reset token has been generated. Configure SMTP to deliver email; in dev check server logs.'}
    if not EMAIL_RE.match(email):
        return jsonify(generic)
    db = get_db()
    user = db.execute('SELECT id, email FROM users WHERE email=?', (email,)).fetchone()
    if not user:
        return jsonify(generic)
    token = secrets.token_urlsafe(32)
    expires = (datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=30)).isoformat()
    db.execute('''CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        token TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )''')
    db.execute('INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES (?,?,?)', (user['id'], token, expires))
    db.commit()
    # Dev-only visibility: do not expose token in API response. Log to server stdout.
    if not os.environ.get('SMTP_HOST'):
        if os.environ.get('FLASK_ENV') != 'production':
            current_app.logger.warning('DEV password reset token for user_id=%s: %s (expires %s)', user['id'], token, expires)
        else:
            current_app.logger.error('SMTP_HOST not configured: cannot deliver password reset email to user_id=%s', user['id'])
    return jsonify(generic)


@bp.post('/reset-password')
@require_csrf
def reset_password():
    data = _json()
    token = (data.get('token') or '').strip()
    password = data.get('password') or ''
    if not token or len(password) < 8:
        return jsonify({'ok': False, 'error': 'Valid token and password (min 8 chars) required.'}), 400
    db = get_db()
    db.execute('''CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        token TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )''')
    row = db.execute('SELECT * FROM password_reset_tokens WHERE token=? AND used_at IS NULL', (token,)).fetchone()
    if not row:
        return jsonify({'ok': False, 'error': 'Invalid or used token.'}), 400
    try:
        exp = datetime.fromisoformat(row['expires_at']).replace(tzinfo=None)
    except Exception:
        exp = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(seconds=1)
    if exp < datetime.now(timezone.utc).replace(tzinfo=None):
        return jsonify({'ok': False, 'error': 'Token expired.'}), 400
    db.execute('UPDATE users SET password_hash=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', (generate_password_hash(password), row['user_id']))
    db.execute('UPDATE password_reset_tokens SET used_at=CURRENT_TIMESTAMP WHERE id=?', (row['id'],))
    db.commit()
    audit('password_reset', 'user', row['user_id'], None, actor_user_id=row['user_id'])
    return jsonify({'ok': True, 'message': 'Password updated. Please login.'})
