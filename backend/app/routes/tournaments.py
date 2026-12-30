from datetime import datetime, timedelta, timezone, timezone
from flask import Blueprint, jsonify, request
from ..db import get_db
from ..security import require_login, require_admin, require_csrf, audit, current_user

bp = Blueprint('tournaments', __name__, url_prefix='/api/tournaments')

MODES = {
    'BR Solo': 1,
    'BR Duo': 2,
    'BR Squad': 4,
    'Clash Squad 4v4': 4,
}


def _row_to_dict(r):
    return dict(r) if r else None


def _parse_iso(v):
    if not v:
        return None
    try:
        dt = datetime.fromisoformat(str(v).strip().replace('Z', '+00:00'))
        if dt.tzinfo is not None:
            return dt.astimezone(timezone.utc).replace(tzinfo=None)
        # Naive input is treated as UTC
        return dt
    except Exception:
        return None


@bp.get('/')
def list_tournaments():
    db = get_db()
    rows = db.execute('''SELECT id, title, game, mode, status, entry_fee_per_player, prize_pool, team_size, max_slots,
                                registration_deadline, match_time, banner_url, created_at
                         FROM tournaments WHERE status IN ('published','live','completed')
                         ORDER BY created_at DESC''').fetchall()
    items = []
    for r in rows:
        item = dict(r)
        item['registered_teams'] = db.execute(
            "SELECT COUNT(*) FROM teams WHERE tournament_id=? AND status IN ('pending','approved')", (r['id'],)
        ).fetchone()[0]
        # never expose room credentials in list
        items.append(item)
    return jsonify({'ok': True, 'items': items})


@bp.get('/<int:tournament_id>')
def get_tournament(tournament_id):
    db = get_db()
    r = db.execute('SELECT * FROM tournaments WHERE id=?', (tournament_id,)).fetchone()
    if not r or r['status'] == 'draft':
        # allow admin? handled by admin endpoint
        return jsonify({'ok': False, 'error': 'Tournament not found'}), 404
    item = dict(r)
    # hide room credentials from public detail
    item.pop('room_id', None)
    item.pop('room_password', None)
    item['registered_teams'] = db.execute(
        "SELECT COUNT(*) FROM teams WHERE tournament_id=? AND status IN ('pending','approved')", (tournament_id,)
    ).fetchone()[0]
    return jsonify({'ok': True, 'item': item})


@bp.post('/')
@require_admin
@require_csrf
def create_tournament():
    data = request.get_json(silent=True) or {}
    title = (data.get('title') or '').strip()
    mode = (data.get('mode') or '').strip()
    if not title or mode not in MODES:
        return jsonify({'ok': False, 'error': 'Valid title and mode are required.'}), 400
    team_size = int(data.get('team_size') or MODES[mode])
    if team_size != MODES[mode]:
        team_size = MODES[mode]
    entry_fee = max(0, int(data.get('entry_fee_per_player') or 50))
    prize_pool = max(0, int(data.get('prize_pool') or 0))
    max_slots = max(2, int(data.get('max_slots') or 48))
    status = (data.get('status') or 'draft').strip()
    if status not in ('draft', 'published', 'live', 'completed', 'cancelled'):
        status = 'draft'
    db = get_db()
    cur = db.execute('''INSERT INTO tournaments
        (title, game, mode, status, entry_fee_per_player, prize_pool, team_size, max_slots, registration_deadline, match_time, room_id, room_password, room_visible_minutes_before, rules, banner_url)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (
            title,
            (data.get('game') or 'Free Fire MAX').strip() or 'Free Fire MAX',
            mode,
            status,
            entry_fee,
            prize_pool,
            team_size,
            max_slots,
            (data.get('registration_deadline') or None),
            (data.get('match_time') or None),
            (data.get('room_id') or None),
            (data.get('room_password') or None),
            int(data.get('room_visible_minutes_before') or 10),
            (data.get('rules') or None),
            (data.get('banner_url') or None),
        ))
    db.commit()
    tid = cur.lastrowid
    audit('tournament_created', 'tournament', tid, title)
    row = db.execute('SELECT * FROM tournaments WHERE id=?', (tid,)).fetchone()
    return jsonify({'ok': True, 'item': dict(row)}), 201


@bp.patch('/<int:tournament_id>')
@require_admin
@require_csrf
def update_tournament(tournament_id):
    db = get_db()
    row = db.execute('SELECT * FROM tournaments WHERE id=?', (tournament_id,)).fetchone()
    if not row:
        return jsonify({'ok': False, 'error': 'Tournament not found'}), 404
    data = request.get_json(silent=True) or {}
    fields = {}
    for key in ('title', 'status', 'registration_deadline', 'match_time', 'room_id', 'room_password', 'rules', 'banner_url', 'game'):
        if key in data:
            fields[key] = (data[key].strip() if isinstance(data[key], str) else data[key])
    for key in ('entry_fee_per_player', 'prize_pool', 'max_slots', 'room_visible_minutes_before'):
        if key in data:
            fields[key] = int(data[key])
    if 'mode' in data:
        mode = str(data['mode']).strip()
        if mode in MODES:
            fields['mode'] = mode
            fields['team_size'] = MODES[mode]
    if not fields:
        return jsonify({'ok': False, 'error': 'No valid fields to update.'}), 400
    # validate status
    if 'status' in fields and fields['status'] not in ('draft', 'published', 'live', 'completed', 'cancelled'):
        return jsonify({'ok': False, 'error': 'Invalid status.'}), 400
    sets = ', '.join([f"{k}=?" for k in fields.keys()])
    vals = list(fields.values()) + [tournament_id]
    db.execute(f'UPDATE tournaments SET {sets} WHERE id=?', vals)
    db.commit()
    audit('tournament_updated', 'tournament', tournament_id, str(list(fields.keys())))
    row = db.execute('SELECT * FROM tournaments WHERE id=?', (tournament_id,)).fetchone()
    return jsonify({'ok': True, 'item': dict(row)})


@bp.post('/<int:tournament_id>/register-team')
@require_login
@require_csrf
def register_team(tournament_id):
    user = current_user()
    db = get_db()
    t = db.execute('SELECT * FROM tournaments WHERE id=?', (tournament_id,)).fetchone()
    if not t or t['status'] not in ('published', 'live'):
        return jsonify({'ok': False, 'error': 'Tournament is not open for registration.'}), 400
    deadline = _parse_iso(t['registration_deadline'])
    if deadline and datetime.now(timezone.utc).replace(tzinfo=None) > deadline.replace(tzinfo=None):
        return jsonify({'ok': False, 'error': 'Registration deadline has passed.'}), 400

    # slot/capacity check
    taken = db.execute("SELECT COUNT(*) FROM teams WHERE tournament_id=? AND status IN ('pending','approved')", (tournament_id,)).fetchone()[0]
    if taken >= t['max_slots']:
        return jsonify({'ok': False, 'error': 'Tournament slots are full.'}), 400

    # prevent duplicate captain registration for same tournament
    existing = db.execute("SELECT id FROM teams WHERE tournament_id=? AND captain_user_id=? AND status IN ('pending','approved')", (tournament_id, user['id'])).fetchone()
    if existing:
        return jsonify({'ok': False, 'error': 'You already registered a team for this tournament.'}), 409

    data = request.get_json(silent=True) or {}
    name = (data.get('team_name') or '').strip()
    tag = (data.get('tag') or '').strip() or None
    members = data.get('members') or []
    if len(name) < 2:
        return jsonify({'ok': False, 'error': 'Team name is required.'}), 400
    if not isinstance(members, list) or len(members) < t['team_size']:
        return jsonify({'ok': False, 'error': f"Exactly/at least {t['team_size']} players required for {t['mode']}."}), 400
    # normalize members
    clean = []
    for i, m in enumerate(members[:t['team_size']]):
        if not isinstance(m, dict):
            return jsonify({'ok': False, 'error': 'Invalid member data.'}), 400
        pname = (m.get('player_name') or m.get('name') or '').strip()
        if not pname:
            return jsonify({'ok': False, 'error': f'Player name required for member {i+1}.'}), 400
        clean.append({
            'player_name': pname,
            'ff_uid': (m.get('ff_uid') or m.get('uid') or '').strip() or None,
            'ff_ign': (m.get('ff_ign') or m.get('ign') or pname).strip(),
            'role': 'captain' if i == 0 else 'member'
        })

    try:
        cur = db.execute('INSERT INTO teams (tournament_id, captain_user_id, name, tag, status) VALUES (?,?,?,?,?)',
                         (tournament_id, user['id'], name, tag, 'pending'))
        team_id = cur.lastrowid
        for m in clean:
            db.execute('INSERT INTO team_members (team_id, player_name, ff_uid, ff_ign, role) VALUES (?,?,?,?,?)',
                       (team_id, m['player_name'], m['ff_uid'], m['ff_ign'], m['role']))
        db.commit()
    except Exception as e:
        db.rollback()
        if 'UNIQUE' in str(e).upper():
            return jsonify({'ok': False, 'error': 'Team name already used in this tournament.'}), 409
        return jsonify({'ok': False, 'error': 'Could not register team.'}), 500

    audit('team_registered', 'team', team_id, f'tournament={tournament_id}')
    team = db.execute('SELECT * FROM teams WHERE id=?', (team_id,)).fetchone()
    members_rows = db.execute('SELECT * FROM team_members WHERE team_id=? ORDER BY id', (team_id,)).fetchall()
    return jsonify({'ok': True, 'team': dict(team), 'members': [dict(m) for m in members_rows],
                    'payment_required': {'amount': t['entry_fee_per_player'] * t['team_size'], 'currency': 'INR', 'note': 'Submit manual UPI payment for admin verification. Slot is confirmed only after approval.'}}), 201


@bp.get('/<int:tournament_id>/room')
@require_login
def room_access(tournament_id):
    """Room credentials are visible only to authorized registered participants 10 min before match."""
    user = current_user()
    db = get_db()
    t = db.execute('SELECT * FROM tournaments WHERE id=?', (tournament_id,)).fetchone()
    if not t or t['status'] == 'draft':
        return jsonify({'ok': False, 'error': 'Tournament not found'}), 404

    # admin can view
    is_admin = user['role'] == 'admin'
    team = db.execute('''SELECT * FROM teams WHERE tournament_id=? AND captain_user_id=? AND status='approved' ''',
                      (tournament_id, user['id'])).fetchone()
    if not is_admin and not team:
        return jsonify({'ok': False, 'error': 'Room access is only for approved registered participants.'}), 403

    match_time = _parse_iso(t['match_time'])
    if not match_time:
        return jsonify({'ok': False, 'error': 'Match time not set yet.'}), 400
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    # normalize naive
    mt = match_time.replace(tzinfo=None)
    visible_from = mt - timedelta(minutes=int(t['room_visible_minutes_before'] or 10))
    if not is_admin and now < visible_from:
        return jsonify({'ok': False, 'error': 'Room credentials will be visible 10 minutes before match time.', 'visible_at': visible_from.isoformat()}), 403

    if not t['room_id'] or not t['room_password']:
        return jsonify({'ok': False, 'error': 'Room credentials not published yet.'}), 404

    return jsonify({'ok': True, 'room': {
        'room_id': t['room_id'],
        'room_password': t['room_password'],
        'match_time': t['match_time'],
        'visible_minutes_before': t['room_visible_minutes_before'],
    }})
