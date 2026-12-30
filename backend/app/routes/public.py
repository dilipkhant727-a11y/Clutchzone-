from flask import Blueprint, jsonify

bp = Blueprint('public', __name__)

@bp.get('/api/public/info')
def info():
    # Real static project info only; no fake live stats.
    return jsonify({
        'name': 'ClutchZone 2026',
        'game': 'Free Fire MAX',
        'status': 'backend-skeleton',
        'message': 'Public API skeleton is running. Dynamic stats will appear only from database records.'
    })
