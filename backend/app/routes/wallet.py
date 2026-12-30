from flask import Blueprint, jsonify, request
from ..db import get_db
from ..security import require_login, require_admin, require_csrf, current_user, audit, ensure_wallet

bp = Blueprint('wallet', __name__, url_prefix='/api/wallet')


@bp.get('/me')
@require_login
def my_wallet():
    user = current_user()
    ensure_wallet(user['id'])
    db = get_db()
    w = db.execute('SELECT * FROM wallet_accounts WHERE user_id=?', (user['id'],)).fetchone()
    tx = db.execute('SELECT * FROM wallet_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 100', (user['id'],)).fetchall()
    wr = db.execute('SELECT * FROM withdrawal_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 50', (user['id'],)).fetchall()
    total = (w['deposit_balance'] + w['winning_balance'] + w['bonus_balance']) if w else 0
    return jsonify({'ok': True, 'wallet': dict(w) if w else None, 'total_balance': total, 'transactions': [dict(r) for r in tx], 'withdrawals': [dict(r) for r in wr]})


@bp.post('/deposit-request')
@require_login
@require_csrf
def deposit_request():
    """Manual deposit request (creates pending transaction). Admin confirms after verifying payment."""
    user = current_user()
    data = request.get_json(silent=True) or {}
    amount = int(data.get('amount') or 0)
    utr = (data.get('utr') or '').strip() or None
    note = (data.get('note') or '').strip() or None
    if amount < 10 or amount > 100000:
        return jsonify({'ok': False, 'error': 'Amount must be between 10 and 100000.'}), 400
    db = get_db()
    ensure_wallet(user['id'])
    meta = f'utr={utr};note={note}' if (utr or note) else None
    cur = db.execute("INSERT INTO wallet_transactions (user_id,kind,amount,status,meta) VALUES (?,?,?,?,?)",
                     (user['id'], 'deposit', amount, 'pending', meta))
    db.commit()
    audit('wallet_deposit_requested', 'wallet_transaction', cur.lastrowid, f'amount={amount}')
    return jsonify({'ok': True, 'transaction_id': cur.lastrowid, 'status': 'pending', 'message': 'Deposit request submitted. Balance will update after admin verification.'}), 201


@bp.post('/withdraw-request')
@require_login
@require_csrf
def withdraw_request():
    user = current_user()
    data = request.get_json(silent=True) or {}
    amount = int(data.get('amount') or 0)
    upi_id = (data.get('upi_id') or '').strip()
    if amount < 50:
        return jsonify({'ok': False, 'error': 'Minimum withdrawal is 50.'}), 400
    if not upi_id or len(upi_id) < 5:
        return jsonify({'ok': False, 'error': 'Valid UPI ID is required.'}), 400
    db = get_db()
    ensure_wallet(user['id'])
    w = db.execute('SELECT * FROM wallet_accounts WHERE user_id=?', (user['id'],)).fetchone()
    # withdraw from winning balance only (common rule); keep simple/safe
    if not w or w['winning_balance'] < amount:
        return jsonify({'ok': False, 'error': 'Insufficient winning balance.'}), 400
    cur = db.execute('INSERT INTO withdrawal_requests (user_id,amount,upi_id,status) VALUES (?,?,?,?)',
                     (user['id'], amount, upi_id, 'pending'))
    db.execute('INSERT INTO wallet_transactions (user_id,kind,amount,status,meta) VALUES (?,?,?,?,?)',
               (user['id'], 'withdraw', -amount, 'pending', f'withdraw_request_id={cur.lastrowid};upi={upi_id}'))
    db.commit()
    audit('wallet_withdraw_requested', 'withdrawal_request', cur.lastrowid, f'amount={amount}')
    return jsonify({'ok': True, 'withdrawal_id': cur.lastrowid, 'status': 'pending'}), 201


@bp.get('/admin/withdrawals')
@require_admin
def admin_withdrawals():
    db = get_db()
    rows = db.execute('''SELECT wr.*, u.name, u.email FROM withdrawal_requests wr
                         JOIN users u ON u.id=wr.user_id ORDER BY wr.created_at DESC LIMIT 200''').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.post('/admin/withdrawals/<int:req_id>/review')
@require_admin
@require_csrf
def admin_review_withdrawal(req_id):
    user = current_user()
    data = request.get_json(silent=True) or {}
    action = (data.get('action') or '').strip().lower()
    note = (data.get('note') or '').strip() or None
    if action not in ('approve', 'reject'):
        return jsonify({'ok': False, 'error': 'action must be approve or reject'}), 400
    db = get_db()
    wr = db.execute('SELECT * FROM withdrawal_requests WHERE id=?', (req_id,)).fetchone()
    if not wr:
        return jsonify({'ok': False, 'error': 'Request not found'}), 404
    if wr['status'] != 'pending':
        return jsonify({'ok': False, 'error': 'Request already reviewed.'}), 400
    try:
        if action == 'approve':
            w = db.execute('SELECT * FROM wallet_accounts WHERE user_id=?', (wr['user_id'],)).fetchone()
            if not w or w['winning_balance'] < wr['amount']:
                return jsonify({'ok': False, 'error': 'Insufficient winning balance at approval time.'}), 400
            db.execute('UPDATE wallet_accounts SET winning_balance = winning_balance - ?, updated_at=CURRENT_TIMESTAMP WHERE user_id=?',
                       (wr['amount'], wr['user_id']))
            db.execute("UPDATE withdrawal_requests SET status='approved', admin_note=?, reviewed_at=CURRENT_TIMESTAMP, reviewed_by=? WHERE id=?",
                       (note, user['id'], req_id))
            db.execute("UPDATE wallet_transactions SET status='completed' WHERE user_id=? AND kind='withdraw' AND status='pending' AND meta LIKE ?",
                       (wr['user_id'], f'%withdraw_request_id={req_id}%'))
        else:
            db.execute("UPDATE withdrawal_requests SET status='rejected', admin_note=?, reviewed_at=CURRENT_TIMESTAMP, reviewed_by=? WHERE id=?",
                       (note, user['id'], req_id))
            db.execute("UPDATE wallet_transactions SET status='rejected' WHERE user_id=? AND kind='withdraw' AND status='pending' AND meta LIKE ?",
                       (wr['user_id'], f'%withdraw_request_id={req_id}%'))
        audit('withdrawal_reviewed', 'withdrawal_request', req_id, f'action={action}')
        db.commit()
    except Exception:
        db.rollback()
        return jsonify({'ok': False, 'error': 'Could not review withdrawal.'}), 500
    row = db.execute('SELECT * FROM withdrawal_requests WHERE id=?', (req_id,)).fetchone()
    return jsonify({'ok': True, 'item': dict(row)})


@bp.post('/admin/deposits/<int:tx_id>/review')
@require_admin
@require_csrf
def admin_review_deposit(tx_id):
    user = current_user()
    data = request.get_json(silent=True) or {}
    action = (data.get('action') or '').strip().lower()
    note = (data.get('note') or '').strip() or None
    if action not in ('approve', 'reject'):
        return jsonify({'ok': False, 'error': 'action must be approve or reject'}), 400
    db = get_db()
    tx = db.execute("SELECT * FROM wallet_transactions WHERE id=? AND kind='deposit'", (tx_id,)).fetchone()
    if not tx:
        return jsonify({'ok': False, 'error': 'Deposit transaction not found'}), 404
    if tx['status'] != 'pending':
        return jsonify({'ok': False, 'error': 'Deposit already reviewed.'}), 400
    try:
        if action == 'approve':
            ensure_wallet(tx['user_id'])
            db.execute('UPDATE wallet_accounts SET deposit_balance = deposit_balance + ?, updated_at=CURRENT_TIMESTAMP WHERE user_id=?',
                       (tx['amount'], tx['user_id']))
            db.execute("UPDATE wallet_transactions SET status='completed', meta=COALESCE(meta,'') || ? WHERE id=?",
                       (f';review_note={note or ""}', tx_id))
        else:
            db.execute("UPDATE wallet_transactions SET status='rejected', meta=COALESCE(meta,'') || ? WHERE id=?",
                       (f';review_note={note or ""}', tx_id))
        audit('deposit_reviewed', 'wallet_transaction', tx_id, f'action={action}')
        db.commit()
    except Exception:
        db.rollback()
        return jsonify({'ok': False, 'error': 'Could not review deposit.'}), 500
    row = db.execute('SELECT * FROM wallet_transactions WHERE id=?', (tx_id,)).fetchone()
    return jsonify({'ok': True, 'item': dict(row)})


@bp.get('/admin/deposits')
@require_admin
def admin_deposits():
    db = get_db()
    rows = db.execute('''SELECT w.*, u.name, u.email FROM wallet_transactions w
                         JOIN users u ON u.id=w.user_id
                         WHERE w.kind='deposit' ORDER BY w.created_at DESC LIMIT 200''').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})
