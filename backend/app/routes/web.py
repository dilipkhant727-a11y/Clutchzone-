from flask import Blueprint, render_template, redirect, send_from_directory, current_app
from pathlib import Path

bp = Blueprint('web', __name__)

PROJECT_ROOT = Path(__file__).resolve().parents[3]


@bp.get('/')
def home():
    """Serve the existing preserved static SPA at root."""
    return send_from_directory(str(PROJECT_ROOT), 'index.html')


@bp.get('/app')
def platform_app():
    """Backend-connected player platform UI."""
    return render_template('platform.html')


@bp.get('/admin')
def admin_panel():
    """Admin Control Center UI (all data endpoints enforce role='admin')."""
    return render_template('admin.html')


@bp.get('/css/<path:filename>')
def css_files(filename):
    return send_from_directory(str(PROJECT_ROOT / 'css'), filename)


@bp.get('/js/<path:filename>')
def js_files(filename):
    return send_from_directory(str(PROJECT_ROOT / 'js'), filename)


@bp.get('/assets/<path:filename>')
def asset_files(filename):
    return send_from_directory(str(PROJECT_ROOT / 'assets'), filename)


@bp.get('/robots.txt')
def robots_txt():
    return send_from_directory(str(PROJECT_ROOT), 'robots.txt', mimetype='text/plain')


@bp.get('/sitemap.xml')
def sitemap_xml():
    return send_from_directory(str(PROJECT_ROOT), 'sitemap.xml', mimetype='application/xml')
