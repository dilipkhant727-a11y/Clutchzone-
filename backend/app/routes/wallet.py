from flask import Blueprint, jsonify
bp = Blueprint('wallet', __name__, url_prefix='/api/wallet')

@bp.get('/me')
def my_wallet():
    return jsonify({'ok': False, 'error': 'Authentication not implemented yet.'}), 401
