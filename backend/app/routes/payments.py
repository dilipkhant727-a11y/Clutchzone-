from flask import Blueprint, jsonify
bp = Blueprint('payments', __name__, url_prefix='/api/payments')

@bp.post('/submit')
def submit():
    return jsonify({'ok': False, 'error': 'Manual payment submission flow not implemented yet.'}), 501
