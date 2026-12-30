import os
import uuid
from flask import Blueprint, jsonify, request, current_app, Response, send_file
from werkzeug.utils import secure_filename
from ..db import get_db
from ..rate_limit import rate_limit
from ..security import require_login, require_admin, require_csrf, audit, current_user

bp = Blueprint('payments', __name__, url_prefix='/api/payments')
ALLOWED_EXT = {'png', 'jpg', 'jpeg', 'webp'}


def _allowed(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXT


@bp.get('/config')
@require_login
def config():
    # Public-ish payment instruction for logged-in user; manual verification only.
    return jsonify({
        'ok': True,
        'upi': {
            'upi_id': current_app.config.get('UPI_ID'),
            'name': current_app.config.get('UPI_NAME'),
            'mode': 'manual_verification',
            'note': 'Pay via UPI, then submit UTR + screenshot. Admin verifies manually. Slot confirms only after approval.'
        }
    })


@bp.post('/submit')
@require_login
@rate_limit(max_hits=20, window_sec=300)
@require_csrf
def submit():
    """Manual UPI submission: requires tournament_id, team_id, utr and screenshot."""
    user = current_user()
    form = request.form
    tournament_id = form.get('tournament_id', type=int)
    team_id = form.get('team_id', type=int)
    utr = (form.get('utr') or '').strip()
    screenshot = request.files.get('screenshot')

    if not tournament_id or not team_id or not utr:
        return jsonify({'ok': False, 'error': 'tournament_id, team_id and UTR are required.'}), 400
    if len(utr) < 6 or len(utr) > 64:
        return jsonify({'ok': False, 'error': 'Invalid UTR format.'}), 400
    if not screenshot or not screenshot.filename:
        return jsonify({'ok': False, 'error': 'Payment screenshot is required.'}), 400
    if not _allowed(screenshot.filename):
        return jsonify({'ok': False, 'error': 'Screenshot must be png/jpg/jpeg/webp.'}), 400

    db = get_db()
    t = db.execute('SELECT * FROM tournaments WHERE id=?', (tournament_id,)).fetchone()
    team = db.execute('SELECT * FROM teams WHERE id=? AND tournament_id=?', (team_id, tournament_id)).fetchone()
    if not t or not team:
        return jsonify({'ok': False, 'error': 'Tournament/team not found.'}), 404
    if team['captain_user_id'] != user['id'] and user['role'] != 'admin':
        return jsonify({'ok': False, 'error': 'Only the team captain can submit payment for this team.'}), 403
    if team['status'] == 'approved':
        return jsonify({'ok': False, 'error': 'Team is already approved.'}), 400

    # duplicate UTR prevention (DB UNIQUE also enforces)
    dup = db.execute('SELECT id, status FROM payments WHERE utr=?', (utr,)).fetchone()
    if dup:
        return jsonify({'ok': False, 'error': 'This UTR was already submitted.'}), 409

    # prevent multiple pending submissions for same team
    pending = db.execute("SELECT id FROM payments WHERE team_id=? AND status='pending'", (team_id,)).fetchone()
    if pending:
        return jsonify({'ok': False, 'error': 'A payment for this team is already pending review.'}), 409

    amount = int(t['entry_fee_per_player']) * int(t['team_size'])
    ext = screenshot.filename.rsplit('.', 1)[1].lower()
    fname = f"pay_{team_id}_{uuid.uuid4().hex}.{ext}"
    save_path = os.path.join(current_app.config['UPLOAD_FOLDER'], secure_filename(fname))
    screenshot.save(save_path)
    rel_path = os.path.relpath(save_path, current_app.config['UPLOAD_FOLDER'])

    try:
        cur = db.execute('''INSERT INTO payments (user_id,tournament_id,team_id,amount,utr,screenshot_path,status)
                            VALUES (?,?,?,?,?,?, 'pending')''',
                         (user['id'], tournament_id, team_id, amount, utr, rel_path))
        db.commit()
    except Exception as e:
        db.rollback()
        if 'UNIQUE' in str(e).upper():
            return jsonify({'ok': False, 'error': 'This UTR was already submitted.'}), 409
        return jsonify({'ok': False, 'error': 'Could not submit payment.'}), 500

    pid = cur.lastrowid
    audit('payment_submitted', 'payment', pid, f'team={team_id} utr={utr} amount={amount}')
    return jsonify({'ok': True, 'payment': {'id': pid, 'status': 'pending', 'amount': amount, 'utr': utr}}), 201


@bp.get('/my')
@require_login
def my_payments():
    user = current_user()
    db = get_db()
    rows = db.execute('''SELECT p.*, t.title as tournament_title, tm.name as team_name
                         FROM payments p
                         JOIN tournaments t ON t.id=p.tournament_id
                         LEFT JOIN teams tm ON tm.id=p.team_id
                         WHERE p.user_id=? ORDER BY p.created_at DESC''', (user['id'],)).fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.get('/admin/pending')
@require_admin
def admin_pending():
    db = get_db()
    rows = db.execute('''SELECT p.*, u.name as user_name, u.email as user_email, t.title as tournament_title, tm.name as team_name
                         FROM payments p
                         JOIN users u ON u.id=p.user_id
                         JOIN tournaments t ON t.id=p.tournament_id
                         LEFT JOIN teams tm ON tm.id=p.team_id
                         WHERE p.status='pending' ORDER BY p.created_at ASC''').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.post('/admin/<int:payment_id>/review')
@require_admin
@require_csrf
def admin_review(payment_id):
    user = current_user()
    data = request.get_json(silent=True) or {}
    action = (data.get('action') or '').strip().lower()  # approve|reject
    note = (data.get('note') or '').strip() or None
    if action not in ('approve', 'reject'):
        return jsonify({'ok': False, 'error': 'action must be approve or reject'}), 400
    db = get_db()
    p = db.execute('SELECT * FROM payments WHERE id=?', (payment_id,)).fetchone()
    if not p:
        return jsonify({'ok': False, 'error': 'Payment not found'}), 404
    if p['status'] != 'pending':
        return jsonify({'ok': False, 'error': 'Payment already reviewed.'}), 400

    new_status = 'approved' if action == 'approve' else 'rejected'
    try:
        db.execute('''UPDATE payments SET status=?, admin_note=?, reviewed_at=CURRENT_TIMESTAMP, reviewed_by=? WHERE id=?''',
                   (new_status, note, user['id'], payment_id))
        if action == 'approve' and p['team_id']:
            # confirm slot only after approval
            team = db.execute('SELECT * FROM teams WHERE id=?', (p['team_id'],)).fetchone()
            if team and team['status'] != 'approved':
                # capacity check at approval time
                t = db.execute('SELECT max_slots FROM tournaments WHERE id=?', (team['tournament_id'],)).fetchone()
                approved_count = db.execute("SELECT COUNT(*) FROM teams WHERE tournament_id=? AND status='approved'", (team['tournament_id'],)).fetchone()[0]
                if t and approved_count >= t['max_slots']:
                    db.rollback()
                    return jsonify({'ok': False, 'error': 'Cannot approve: tournament slots are full.'}), 400
                # assign slot number if empty
                slot = team['slot_number']
                if slot is None:
                    max_slot = db.execute("SELECT COALESCE(MAX(slot_number),0) FROM teams WHERE tournament_id=? AND status='approved'", (team['tournament_id'],)).fetchone()[0]
                    slot = int(max_slot) + 1
                db.execute("UPDATE teams SET status='approved', slot_number=? WHERE id=?", (slot, p['team_id']))
                # wallet ledger entry for entry fee (record only)
                db.execute('INSERT INTO wallet_transactions (user_id,kind,amount,status,meta) VALUES (?,?,?,?,?)',
                           (p['user_id'], 'entry', -int(p['amount']), 'completed', f'payment_id={payment_id};team_id={p["team_id"]}'))
        audit('payment_reviewed', 'payment', payment_id, f'action={action};team={p["team_id"]}')
        db.commit()
    except Exception:
        db.rollback()
        return jsonify({'ok': False, 'error': 'Could not review payment.'}), 500

    row = db.execute('SELECT * FROM payments WHERE id=?', (payment_id,)).fetchone()
    return jsonify({'ok': True, 'payment': dict(row)})


@bp.get('/qr.svg')
@require_login
def payment_qr():
    """Generate real UPI payment QR (SVG) for a tournament. Verification is still manual."""
    tid = request.args.get('tournament_id', type=int)
    db = get_db()
    t = db.execute('SELECT * FROM tournaments WHERE id=?', (tid,)).fetchone() if tid else None
    if not t:
        return jsonify({'ok': False, 'error': 'Valid tournament_id is required.'}), 400
    amount = int(t['entry_fee_per_player']) * int(t['team_size'])
    upi_id = current_app.config.get('UPI_ID')
    upi_name = current_app.config.get('UPI_NAME') or 'ClutchZone'
    from urllib.parse import quote
    upi_link = f"upi://pay?pa={quote(str(upi_id))}&pn={quote(str(upi_name))}&am={amount}&cu=INR&tn={quote('Tournament ' + str(t['id']))}"
    try:
        import qrcode
        import qrcode.image.svg
        img = qrcode.make(upi_link, image_factory=qrcode.image.svg.SvgPathImage)
        import io
        buf = io.BytesIO()
        img.save(buf)
        svg_bytes = buf.getvalue()
        return Response(svg_bytes, mimetype='image/svg+xml')
    except Exception:
        # Fallback: client can use link to generate/open UPI app on mobile
        return jsonify({'ok': False, 'upi_link': upi_link, 'error': 'QR library not installed on server.'}), 501


@bp.get('/<int:payment_id>/screenshot')
@require_admin
def payment_screenshot(payment_id):
    """Admin-only secure serving of uploaded payment screenshots (no arbitrary path access)."""
    db = get_db()
    p = db.execute('SELECT screenshot_path FROM payments WHERE id=?', (payment_id,)).fetchone()
    if not p or not p['screenshot_path']:
        return jsonify({'ok': False, 'error': 'Screenshot not found'}), 404
    fname = os.path.basename(p['screenshot_path'])
    if fname != p['screenshot_path']:
        return jsonify({'ok': False, 'error': 'Invalid file reference'}), 400
    folder = current_app.config['UPLOAD_FOLDER']
    return send_file(os.path.join(folder, fname), as_attachment=False)
