import functools
import os
import secrets
from datetime import datetime, timedelta, timezone
from flask import session, jsonify, request, current_app
from werkzeug.security import generate_password_hash, check_password_hash

from .db import get_db


def hash_password(password: str) -> str:
    return generate_password_hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    return check_password_hash(password_hash, password)


def current_user():
    uid = session.get('user_id')
    if not uid:
        return None
    db = get_db()
    return db.execute('SELECT id, name, email, role, phone, ff_uid, ff_ign, avatar_url FROM users WHERE id = ?', (uid,)).fetchone()


def login_user(user_row):
    tok = session.get('_csrf')
    session.clear()
    if tok:
        session['_csrf'] = tok
    session['user_id'] = user_row['id']
    session['role'] = user_row['role']
    session.permanent = True


def logout_user():
    tok = session.get('_csrf')
    session.clear()
    if tok:
        session['_csrf'] = tok


def require_login(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get('user_id'):
            return jsonify({'ok': False, 'error': 'Authentication required'}), 401
        return fn(*args, **kwargs)
    return wrapper


def require_admin(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get('user_id'):
            return jsonify({'ok': False, 'error': 'Authentication required'}), 401
        if session.get('role') != 'admin':
            return jsonify({'ok': False, 'error': 'Admin access required'}), 403
        return fn(*args, **kwargs)
    return wrapper


def csrf_token():
    tok = session.get('_csrf')
    if not tok:
        tok = secrets.token_urlsafe(32)
        session['_csrf'] = tok
    return tok


def check_csrf():
    # Accept header or form field for simple JSON/form posts.
    sent = request.headers.get('X-CSRF-Token') or request.form.get('csrf_token') or (request.get_json(silent=True) or {}).get('csrf_token')
    return bool(sent) and sent == session.get('_csrf')


def require_csrf(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        if request.method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            if not check_csrf():
                return jsonify({'ok': False, 'error': 'Invalid CSRF token'}), 400
        return fn(*args, **kwargs)
    return wrapper


def audit(action, entity_type=None, entity_id=None, details=None, actor_user_id=None):
    db = get_db()
    db.execute(
        'INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details) VALUES (?,?,?,?,?)',
        (actor_user_id or session.get('user_id'), action, entity_type, str(entity_id) if entity_id is not None else None, details)
    )
    db.commit()


def ensure_wallet(user_id: int):
    db = get_db()
    row = db.execute('SELECT user_id FROM wallet_accounts WHERE user_id=?', (user_id,)).fetchone()
    if not row:
        db.execute('INSERT INTO wallet_accounts (user_id) VALUES (?)', (user_id,))
        db.commit()


def now_utc():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def parse_dt(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    # Accept ISO-like strings
    v = str(value).strip().replace('Z', '+00:00')
    try:
        return datetime.fromisoformat(v)
    except Exception:
        # fallback common format
        for fmt in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%dT%H:%M:%S', '%Y-%m-%dT%H:%M'):
            try:
                return datetime.strptime(v, fmt)
            except Exception:
                pass
    return None
