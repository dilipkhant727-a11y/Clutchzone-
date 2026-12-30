from datetime import datetime, timedelta, timezone
from flask import Blueprint, jsonify, request
from ..db import get_db
from ..security import require_login, require_admin, require_csrf, current_user, audit

bp = Blueprint('membership', __name__, url_prefix='/api/membership')


@bp.get('/plans')
def plans():
    db = get_db()
    rows = db.execute('SELECT code,name,price,duration_days FROM membership_plans WHERE active=1 ORDER BY price ASC').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.get('/my')
@require_login
def my_membership():
    user = current_user()
    db = get_db()
    rows = db.execute('SELECT * FROM memberships WHERE user_id=? ORDER BY created_at DESC LIMIT 20', (user['id'],)).fetchall()
    # auto-expire
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    changed = False
    for r in rows:
        if r['status'] == 'active' and r['expires_at']:
            try:
                exp = datetime.fromisoformat(r['expires_at'])
                if exp < now:
                    db.execute("UPDATE memberships SET status='expired' WHERE id=?", (r['id'],))
                    changed = True
            except Exception:
                pass
    if changed:
        db.commit()
        rows = db.execute('SELECT * FROM memberships WHERE user_id=? ORDER BY created_at DESC LIMIT 20', (user['id'],)).fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.post('/request')
@require_login
@require_csrf
def request_membership():
    user = current_user()
    data = request.get_json(silent=True) or {}
    code = (data.get('plan_code') or '').strip().upper()
    db = get_db()
    plan = db.execute('SELECT * FROM membership_plans WHERE code=? AND active=1', (code,)).fetchone()
    if not plan:
        return jsonify({'ok': False, 'error': 'Invalid membership plan.'}), 400
    cur = db.execute('INSERT INTO memberships (user_id, plan_code, price, status) VALUES (?,?,?,?)',
                     (user['id'], code, int(plan['price']), 'pending'))
    db.commit()
    audit('membership_requested', 'membership', cur.lastrowid, code)
    return jsonify({'ok': True, 'membership_id': cur.lastrowid, 'status': 'pending', 'price': int(plan['price'])}), 201


@bp.get('/admin/plans')
@require_admin
def admin_plans():
    db = get_db()
    rows = db.execute('SELECT * FROM membership_plans ORDER BY price ASC').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.patch('/admin/plans/<code>')
@require_admin
@require_csrf
def admin_update_plan(code):
    code = code.strip().upper()
    data = request.get_json(silent=True) or {}
    db = get_db()
    plan = db.execute('SELECT * FROM membership_plans WHERE code=?', (code,)).fetchone()
    if not plan:
        return jsonify({'ok': False, 'error': 'Plan not found'}), 404
    price = int(data.get('price', plan['price']))
    duration = int(data.get('duration_days', plan['duration_days']))
    active = int(bool(data.get('active', plan['active'])))
    if price <= 0 or duration <= 0:
        return jsonify({'ok': False, 'error': 'Price and duration must be positive.'}), 400
    db.execute('UPDATE membership_plans SET price=?, duration_days=?, active=? WHERE code=?', (price, duration, active, code))
    db.commit()
    audit('membership_plan_updated', 'membership_plan', code, f'price={price}')
    row = db.execute('SELECT * FROM membership_plans WHERE code=?', (code,)).fetchone()
    return jsonify({'ok': True, 'item': dict(row)})


@bp.post('/admin/<int:membership_id>/review')
@require_admin
@require_csrf
def admin_review_membership(membership_id):
    data = request.get_json(silent=True) or {}
    action = (data.get('action') or '').strip().lower()
    if action not in ('approve', 'reject'):
        return jsonify({'ok': False, 'error': 'action must be approve or reject'}), 400
    db = get_db()
    m = db.execute('SELECT * FROM memberships WHERE id=?', (membership_id,)).fetchone()
    if not m:
        return jsonify({'ok': False, 'error': 'Membership not found'}), 404
    if m['status'] != 'pending':
        return jsonify({'ok': False, 'error': 'Already reviewed.'}), 400
    if action == 'approve':
        plan = db.execute('SELECT * FROM membership_plans WHERE code=?', (m['plan_code'],)).fetchone()
        days = int(plan['duration_days']) if plan else 30
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        exp = now + timedelta(days=days)
        db.execute("UPDATE memberships SET status='active', starts_at=?, expires_at=? WHERE id=?",
                   (now.isoformat(), exp.isoformat(), membership_id))
    else:
        db.execute("UPDATE memberships SET status='rejected' WHERE id=?", (membership_id,))
    db.commit()
    audit('membership_reviewed', 'membership', membership_id, action)
    row = db.execute('SELECT * FROM memberships WHERE id=?', (membership_id,)).fetchone()
    return jsonify({'ok': True, 'item': dict(row)})


@bp.get('/admin/list')
@require_admin
def admin_memberships():
    db = get_db()
    rows = db.execute('''SELECT m.*, u.name as user_name, u.email as user_email
                         FROM memberships m JOIN users u ON u.id=m.user_id
                         ORDER BY m.created_at DESC LIMIT 300''').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})
