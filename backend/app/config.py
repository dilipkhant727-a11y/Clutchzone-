import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BASE_DIR.parent


def _db_url():
    url = os.environ.get('DATABASE_URL', '').strip()
    if url:
        # normalize sqlite relative paths
        if url.startswith('sqlite:///') and not url.startswith('sqlite:////'):
            rel = url[len('sqlite:///'):]
            if rel and not rel.startswith('/'):
                return 'sqlite:///' + str((PROJECT_ROOT / rel).resolve())
        return url
    return 'sqlite:///' + str((BASE_DIR / 'instance' / 'clutchzone.db').resolve())


class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY', 'dev-only-change-me')
    DATABASE_URL = _db_url()
    UPLOAD_FOLDER = str(BASE_DIR / 'uploads')
    MAX_CONTENT_LENGTH = int(os.environ.get('MAX_UPLOAD_MB', '5')) * 1024 * 1024
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = 'Lax'
    SESSION_COOKIE_SECURE = os.environ.get('FLASK_ENV') == 'production'
    WTF_CSRF_TIME_LIMIT = None
    UPI_ID = os.environ.get('UPI_ID', 'pallugamer@naviaxis')
    UPI_NAME = os.environ.get('UPI_NAME', 'ClutchZone')
    ADMIN_EMAIL = os.environ.get('ADMIN_EMAIL', '')
    ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', '')
    ADMIN_NAME = os.environ.get('ADMIN_NAME', 'ClutchZone Admin')
