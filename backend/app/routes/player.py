from flask import Blueprint, jsonify, request
from ..security import require_login, require_csrf, current_user, audit
from ..db import get_db

bp = Blueprint('player', __name__, url_prefix='/api/player')


@bp.get('/me')
@require_login
def me():
    user = current_user()
    db = get_db()
    wallet = db.execute('SELECT * FROM wallet_accounts WHERE user_id=?', (user['id'],)).fetchone()
    teams = db.execute('''SELECT t.id, t.name, t.tag, t.status, t.tournament_id, tr.title as tournament_title, tr.mode, tr.match_time, (tr.entry_fee_per_player * tr.team_size) as fee_amount
                          FROM teams t JOIN tournaments tr ON tr.id=t.tournament_id
                          WHERE t.captain_user_id=? ORDER BY t.created_at DESC''', (user['id'],)).fetchall()
    payments = db.execute('''SELECT p.id, p.amount, p.utr, p.status, p.created_at, tr.title as tournament_title
                             FROM payments p JOIN tournaments tr ON tr.id=p.tournament_id
                             WHERE p.user_id=? ORDER BY p.created_at DESC LIMIT 50''', (user['id'],)).fetchall()
    return jsonify({
        'ok': True,
        'user': dict(user),
        'wallet': dict(wallet) if wallet else None,
        'teams': [dict(r) for r in teams],
        'payments': [dict(r) for r in payments],
    })


@bp.post('/profile')
@require_login
@require_csrf
def update_profile():
    user = current_user()
    data = request.get_json(silent=True) or {}
    name = (data.get('name') or user['name']).strip()
    phone = (data.get('phone') or '').strip() or None
    ff_uid = (data.get('ff_uid') or '').strip() or None
    ff_ign = (data.get('ff_ign') or '').strip() or None
    avatar_url = (data.get('avatar_url') or '').strip() or None
    if len(name) < 2:
        return jsonify({'ok': False, 'error': 'Name is required.'}), 400
    db = get_db()
    db.execute('''UPDATE users SET name=?, phone=?, ff_uid=?, ff_ign=?, avatar_url=?, updated_at=CURRENT_TIMESTAMP WHERE id=?''',
               (name, phone, ff_uid, ff_ign, avatar_url, user['id']))
    db.commit()
    audit('profile_updated', 'user', user['id'])
    row = db.execute('SELECT id,name,email,role,phone,ff_uid,ff_ign,avatar_url FROM users WHERE id=?', (user['id'],)).fetchone()
    return jsonify({'ok': True, 'user': dict(row)})
