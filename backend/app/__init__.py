import os
from flask import Flask
from .config import Config, apply_env_overrides
from .db import init_db, close_db, get_db
from .services.bootstrap import ensure_admin


def create_app(config_class=Config):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_class)
    apply_env_overrides(app)

    os.makedirs(app.instance_path, exist_ok=True)
    os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

    init_db(app)
    app.teardown_appcontext(close_db)

    with app.app_context():
        # Creates admin only when ADMIN_EMAIL/PASSWORD are provided and no such user exists.
        try:
            ensure_admin(app)
        except Exception:
            # Never block app startup on bootstrap issues; admin can be created manually.
            app.logger.exception('Admin bootstrap skipped')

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

    @app.get('/health')
    def health():
        return {'ok': True, 'service': 'clutchzone-backend'}

    return app
