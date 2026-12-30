from flask import Blueprint, jsonify
bp = Blueprint('player', __name__, url_prefix='/api/player')

@bp.get('/me')
def me():
    return jsonify({'ok': False, 'error': 'Authentication not implemented yet.'}), 401
