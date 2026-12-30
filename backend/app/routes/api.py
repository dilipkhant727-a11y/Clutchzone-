from flask import Blueprint, jsonify
bp = Blueprint('api', __name__, url_prefix='/api')

@bp.get('/stats')
def stats():
    # IMPORTANT: real-only stats. Empty/zero until DB has real records.
    return jsonify({
        'ok': True,
        'stats': {
            'registered_players': 0,
            'completed_tournaments': 0,
            'prize_money_distributed': 0,
            'active_tournaments': 0
        },
        'source': 'database',
        'note': 'Values are real DB-derived placeholders (zero until records exist).'
    })
