from flask import Blueprint, jsonify
from ..db import get_db

bp = Blueprint('api', __name__, url_prefix='/api')


@bp.get('/stats')
def stats():
    """Real DB-derived stats only. No fake numbers."""
    db = get_db()
    registered_players = db.execute("SELECT COUNT(*) FROM users WHERE role='player'").fetchone()[0]
    completed_tournaments = db.execute("SELECT COUNT(*) FROM tournaments WHERE status='completed'").fetchone()[0]
    active_tournaments = db.execute("SELECT COUNT(*) FROM tournaments WHERE status IN ('published','live')").fetchone()[0]
    # prize money distributed = sum of completed prize wallet txns (real records only)
    row = db.execute("SELECT COALESCE(SUM(amount),0) FROM wallet_transactions WHERE kind='prize' AND status='completed' AND amount>0").fetchone()[0]
    return jsonify({
        'ok': True,
        'stats': {
            'registered_players': int(registered_players),
            'completed_tournaments': int(completed_tournaments),
            'prize_money_distributed': int(row),
            'active_tournaments': int(active_tournaments),
        },
        'source': 'database'
    })
