from flask import Blueprint, jsonify
bp = Blueprint('tournaments', __name__, url_prefix='/api/tournaments')

@bp.get('/')
def list_tournaments():
    # No fake tournaments; will read from DB when admin creates them.
    return jsonify({'ok': True, 'items': []})
