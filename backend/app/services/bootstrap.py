import os
from werkzeug.security import generate_password_hash
from ..db import get_db


def ensure_admin(app):
    email = (app.config.get('ADMIN_EMAIL') or '').strip().lower()
    password = app.config.get('ADMIN_PASSWORD') or ''
    name = app.config.get('ADMIN_NAME') or 'ClutchZone Admin'
    if not email or not password:
        return False  # no bootstrap credentials provided
    db = get_db()
    existing = db.execute('SELECT id FROM users WHERE email = ?', (email,)).fetchone()
    if existing:
        return False
    db.execute(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)',
        (name, email, generate_password_hash(password), 'admin')
    )
    db.commit()
    return True
