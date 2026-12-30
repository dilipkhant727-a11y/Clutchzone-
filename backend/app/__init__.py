import os
from pathlib import Path
from flask import Flask, jsonify, request

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[1] / '.env')
except Exception:
    pass

from .config import Config, apply_env_overrides
from .db import init_db, close_db
from .services.bootstrap import ensure_admin


def create_app(config_class=Config):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_class)
    apply_env_overrides(app)

    # Load .env-provided ADMIN_* after override so bootstrap sees them
    app.config['ADMIN_EMAIL'] = os.environ.get('ADMIN_EMAIL', app.config.get('ADMIN_EMAIL', ''))
    app.config['ADMIN_PASSWORD'] = os.environ.get('ADMIN_PASSWORD', app.config.get('ADMIN_PASSWORD', ''))
    app.config['ADMIN_NAME'] = os.environ.get('ADMIN_NAME', app.config.get('ADMIN_NAME', 'ClutchZone Admin'))

    os.makedirs(app.instance_path, exist_ok=True)
    os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

    init_db(app)
    app.teardown_appcontext(close_db)

    with app.app_context():
        try:
            ensure_admin(app)
        except Exception:
            app.logger.exception('Admin bootstrap skipped')

    # CORS for separately-hosted static frontend (e.g., GitHub Pages) -> Flask backend
    allowed_origins = [o.strip() for o in os.environ.get('CORS_ORIGINS', '').split(',') if o.strip()]

    @app.before_request
    def handle_preflight():
        if request.method == 'OPTIONS':
            resp = app.make_default_options_response()
            origin = request.headers.get('Origin')
            if origin and origin in allowed_origins:
                resp.headers['Access-Control-Allow-Origin'] = origin
                resp.headers['Access-Control-Allow-Credentials'] = 'true'
                resp.headers['Access-Control-Allow-Headers'] = request.headers.get('Access-Control-Request-Headers', 'Content-Type, X-CSRF-Token')
                resp.headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
                resp.headers['Vary'] = 'Origin'
            return resp
        return None

    @app.after_request
    def add_cors_headers(resp):
        origin = request.headers.get('Origin')
        if origin and (origin in allowed_origins or os.environ.get('ALLOW_ANY_DEV_CORS') == '1'):
            resp.headers['Access-Control-Allow-Origin'] = origin
            resp.headers['Access-Control-Allow-Credentials'] = 'true'
            resp.headers['Vary'] = 'Origin'
        return resp

    from .routes.public import bp as public_bp
    from .routes.auth import bp as auth_bp
    from .routes.player import bp as player_bp
    from .routes.tournaments import bp as tournaments_bp
    from .routes.payments import bp as payments_bp
    from .routes.wallet import bp as wallet_bp
    from .routes.admin import bp as admin_bp
    from .routes.api import bp as api_bp
    from .routes.membership import bp as membership_bp
    from .routes.more import bp as more_bp
    from .routes.content import bp as content_bp
    from .routes.web import bp as web_bp

    app.register_blueprint(web_bp)
    app.register_blueprint(public_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(player_bp)
    app.register_blueprint(tournaments_bp)
    app.register_blueprint(payments_bp)
    app.register_blueprint(wallet_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(api_bp)
    app.register_blueprint(membership_bp)
    app.register_blueprint(more_bp)
    app.register_blueprint(content_bp)

    @app.get('/health')
    def health():
        return jsonify({'ok': True, 'service': 'clutchzone-backend'})

    @app.errorhandler(413)
    def too_large(_e):
        return jsonify({'ok': False, 'error': 'Uploaded file is too large (max size exceeded).'}), 413

    return app
