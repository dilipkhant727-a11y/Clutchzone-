from flask import Blueprint, jsonify, request
from ..db import get_db
from ..security import require_admin, require_csrf, audit, current_user

bp = Blueprint('admin', __name__, url_prefix='/api/admin')


@bp.get('/status')
@require_admin
def status():
    return jsonify({'ok': True, 'admin': True})


@bp.get('/overview')
@require_admin
def overview():
    db = get_db()
    def one(q, args=()):
        return db.execute(q, args).fetchone()[0]
    data = {
        'users': one('SELECT COUNT(*) FROM users'),
        'players': one("SELECT COUNT(*) FROM users WHERE role='player'"),
        'tournaments': one('SELECT COUNT(*) FROM tournaments'),
        'active_tournaments': one("SELECT COUNT(*) FROM tournaments WHERE status IN ('published','live')"),
        'pending_payments': one("SELECT COUNT(*) FROM payments WHERE status='pending'"),
        'pending_withdrawals': one("SELECT COUNT(*) FROM withdrawal_requests WHERE status='pending'"),
        'pending_deposits': one("SELECT COUNT(*) FROM wallet_transactions WHERE kind='deposit' AND status='pending'"),
    }
    return jsonify({'ok': True, 'overview': data})


@bp.get('/users')
@require_admin
def users():
    db = get_db()
    rows = db.execute('SELECT id,name,email,role,phone,ff_uid,ff_ign,created_at FROM users ORDER BY created_at DESC LIMIT 500').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.get('/tournaments')
@require_admin
def tournaments():
    db = get_db()
    rows = db.execute('SELECT * FROM tournaments ORDER BY created_at DESC').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.get('/teams')
@require_admin
def teams():
    db = get_db()
    rows = db.execute('''SELECT tm.*, t.title as tournament_title, u.name as captain_name, u.email as captain_email
                         FROM teams tm
                         JOIN tournaments t ON t.id=tm.tournament_id
                         JOIN users u ON u.id=tm.captain_user_id
                         ORDER BY tm.created_at DESC LIMIT 500''').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.get('/payments')
@require_admin
def payments():
    db = get_db()
    rows = db.execute('''SELECT p.*, u.name as user_name, u.email as user_email, t.title as tournament_title, tm.name as team_name
                         FROM payments p JOIN users u ON u.id=p.user_id
                         JOIN tournaments t ON t.id=p.tournament_id
                         LEFT JOIN teams tm ON tm.id=p.team_id
                         ORDER BY p.created_at DESC LIMIT 500''').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.get('/audit-logs')
@require_admin
def audit_logs():
    db = get_db()
    rows = db.execute('''SELECT a.*, u.email as actor_email FROM audit_logs a
                         LEFT JOIN users u ON u.id=a.actor_user_id
                         ORDER BY a.created_at DESC LIMIT 500''').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.get('/teams/<int:team_id>')
@require_admin
def team_detail(team_id):
    db = get_db()
    team = db.execute('SELECT * FROM teams WHERE id=?', (team_id,)).fetchone()
    if not team:
        return jsonify({'ok': False, 'error': 'Team not found'}), 404
    members = db.execute('SELECT * FROM team_members WHERE team_id=? ORDER BY id', (team_id,)).fetchall()
    payments = db.execute('SELECT id, amount, utr, status, created_at FROM payments WHERE team_id=? ORDER BY created_at DESC', (team_id,)).fetchall()
    return jsonify({'ok': True, 'team': dict(team), 'members': [dict(m) for m in members], 'payments': [dict(p) for p in payments]})
