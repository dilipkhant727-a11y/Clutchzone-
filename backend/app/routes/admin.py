from flask import Blueprint, jsonify
bp = Blueprint('admin', __name__, url_prefix='/admin')

@bp.get('/status')
def status():
    # Protected admin UI/API to be implemented; no secrets exposed.
    return jsonify({'ok': True, 'admin': 'scaffolded', 'authenticated': False})
