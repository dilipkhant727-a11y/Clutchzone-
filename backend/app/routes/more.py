from flask import Blueprint, jsonify, request
from ..db import get_db
from ..security import require_login, require_admin, require_csrf, current_user, audit

bp = Blueprint('more', __name__, url_prefix='/api')


def _extract_youtube_id(url: str):
    if not url:
        return None
    u = url.strip()
    for marker in ('v=', 'youtu.be/', 'live/', 'embed/'):
        if marker in u:
            part = u.split(marker, 1)[1].split('?')[0].split('&')[0].split('/')[0]
            if len(part) >= 11:
                return part[:11]
    # if already an id
    if len(u) == 11 and u.isalnum():
        return u
    return None


@bp.get('/streams')
def streams():
    user = current_user()
    db = get_db()
    rows = db.execute('SELECT * FROM streams ORDER BY is_live DESC, created_at DESC').fetchall()
    out = []
    for r in rows:
        item = dict(r)
        has_access = not item['restricted_elite_pro']
        if item['restricted_elite_pro']:
            if user and user['role'] == 'admin':
                has_access = True
            elif user:
                m = db.execute("SELECT id FROM memberships WHERE user_id=? AND plan_code='ELITE_PRO' AND status='active' ORDER BY id DESC LIMIT 1", (user['id'],)).fetchone()
                # Check expiry if set
                has_access = bool(m)
                if has_access:
                    exp_row = db.execute("SELECT expires_at FROM memberships WHERE id=?", (m['id'],)).fetchone()
                    if exp_row and exp_row['expires_at']:
                        from datetime import datetime, timezone
                        try:
                            exp = datetime.fromisoformat(exp_row['expires_at'])
                            if exp < datetime.now(timezone.utc).replace(tzinfo=None):
                                has_access = False
                        except Exception:
                            pass
        item['has_access'] = has_access
        item['youtube_embed_url'] = f"https://www.youtube.com/embed/{_extract_youtube_id(item['youtube_url'])}" if _extract_youtube_id(item['youtube_url']) and has_access else None
        out.append(item)
    return jsonify({'ok': True, 'items': out, 'note': 'YouTube Live embeds (not native camera broadcasting).'})


@bp.post('/admin/streams')
@require_admin
@require_csrf
def admin_create_stream():
    data = request.get_json(silent=True) or {}
    title = (data.get('title') or '').strip()
    yt = (data.get('youtube_url') or '').strip()
    if not title or not _extract_youtube_id(yt):
        return jsonify({'ok': False, 'error': 'Valid title and YouTube URL are required.'}), 400
    db = get_db()
    cur = db.execute('INSERT INTO streams (title, youtube_url, thumbnail_url, is_live, restricted_elite_pro) VALUES (?,?,?,?,?)',
                     (title, yt, data.get('thumbnail_url'), 1 if data.get('is_live') else 0, 1 if data.get('restricted_elite_pro') else 0))
    db.commit()
    audit('stream_created', 'stream', cur.lastrowid, title)
    return jsonify({'ok': True, 'id': cur.lastrowid}), 201


@bp.get('/leaderboard')
def leaderboard():
    """Real leaderboard from match results in DB (no fake entries)."""
    period = (request.args.get('period') or 'all').lower()
    sort = (request.args.get('sort') or 'points').lower()
    db = get_db()
    where = ''
    if period == 'weekly':
        where = "WHERE mr.created_at >= datetime('now', '-7 days')"
    elif period == 'monthly':
        where = "WHERE mr.created_at >= datetime('now', '-30 days')"
    order = 'points'
    if sort == 'kills':
        order = 'kills'
    elif sort == 'wins':
        order = 'wins'
    rows = db.execute(f'''SELECT tm.id as team_id, tm.name as team_name, tm.tag,
                                 COALESCE(SUM(mr.total_points),0) as points,
                                 COALESCE(SUM(mr.kills),0) as kills,
                                 COALESCE(SUM(CASE WHEN mr.booyah=1 THEN 1 ELSE 0 END),0) as wins
                          FROM match_results mr
                          JOIN teams tm ON tm.id=mr.team_id
                          {where}
                          GROUP BY tm.id
                          ORDER BY {order} DESC
                          LIMIT 100''').fetchall()
    return jsonify({'ok': True, 'period': period, 'items': [dict(r) for r in rows], 'source': 'database'})


@bp.post('/admin/results')
@require_admin
@require_csrf
def admin_add_results():
    """Admin declares results for a tournament and credits prizes (explicitly authorized)."""
    data = request.get_json(silent=True) or {}
    tournament_id = int(data.get('tournament_id') or 0)
    results = data.get('results') or []  # [{team_id, rank, kills, placement_points, kill_points, total_points, booyah, prize_amount}]
    db = get_db()
    t = db.execute('SELECT * FROM tournaments WHERE id=?', (tournament_id,)).fetchone()
    if not t:
        return jsonify({'ok': False, 'error': 'Tournament not found'}), 404
    try:
        for r in results:
            team_id = int(r['team_id'])
            team = db.execute('SELECT * FROM teams WHERE id=? AND tournament_id=?', (team_id, tournament_id)).fetchone()
            if not team:
                raise ValueError(f'Invalid team {team_id} for tournament')
            rank = r.get('rank')
            kills = int(r.get('kills') or 0)
            placement_pts = int(r.get('placement_points') or 0)
            kill_pts = int(r.get('kill_points') or 0)
            total = int(r.get('total_points') or (placement_pts + kill_pts))
            booyah = 1 if (rank == 1 or r.get('booyah')) else 0
            prize = max(0, int(r.get('prize_amount') or 0))
            db.execute('''INSERT INTO match_results (tournament_id,team_id,rank,kills,placement_points,kill_points,total_points,booyah,prize_amount)
                          VALUES (?,?,?,?,?,?,?,?,?)''',
                       (tournament_id, team_id, rank, kills, placement_pts, kill_pts, total, booyah, prize))
            if prize > 0:
                # ensure wallet
                w = db.execute('SELECT user_id FROM wallet_accounts WHERE user_id=?', (team['captain_user_id'],)).fetchone()
                if not w:
                    db.execute('INSERT INTO wallet_accounts (user_id) VALUES (?)', (team['captain_user_id'],))
                db.execute('UPDATE wallet_accounts SET winning_balance = winning_balance + ?, updated_at=CURRENT_TIMESTAMP WHERE user_id=?',
                           (prize, team['captain_user_id']))
                db.execute("INSERT INTO wallet_transactions (user_id,kind,amount,status,meta) VALUES (?,?,?,?,?)",
                           (team['captain_user_id'], 'prize', prize, 'completed', f'tournament_id={tournament_id};team_id={team_id};admin_credited'))
        # record tournament completed
        db.execute("UPDATE tournaments SET status='completed' WHERE id=?", (tournament_id,))
        audit('results_declared', 'tournament', tournament_id, f'entries={len(results)}')
        db.commit()
    except Exception as e:
        db.rollback()
        return jsonify({'ok': False, 'error': 'Could not save results: ' + str(e)[:200]}), 400
    return jsonify({'ok': True, 'message': 'Results saved and prizes credited to winning team captains.'}), 201


@bp.get('/admin/streams')
@require_admin
def admin_streams_list():
    db = get_db()
    rows = db.execute('SELECT * FROM streams ORDER BY created_at DESC').fetchall()
    return jsonify({'ok': True, 'items': [dict(r) for r in rows]})


@bp.patch('/admin/streams/<int:stream_id>')
@require_admin
@require_csrf
def admin_update_stream(stream_id):
    db = get_db()
    s = db.execute('SELECT * FROM streams WHERE id=?', (stream_id,)).fetchone()
    if not s:
        return jsonify({'ok': False, 'error': 'Stream not found'}), 404
    data = request.get_json(silent=True) or {}
    title = (data.get('title') or s['title']).strip()
    yt = (data.get('youtube_url') or s['youtube_url']).strip()
    thumb = data.get('thumbnail_url', s['thumbnail_url'])
    is_live = 1 if data.get('is_live', bool(s['is_live'])) else 0
    restricted = 1 if data.get('restricted_elite_pro', bool(s['restricted_elite_pro'])) else 0
    if not title or not _extract_youtube_id(yt):
        return jsonify({'ok': False, 'error': 'Valid title and YouTube URL required.'}), 400
    db.execute('UPDATE streams SET title=?, youtube_url=?, thumbnail_url=?, is_live=?, restricted_elite_pro=? WHERE id=?',
               (title, yt, thumb, is_live, restricted, stream_id))
    db.commit()
    audit('stream_updated', 'stream', stream_id, title)
    return jsonify({'ok': True})


@bp.delete('/admin/streams/<int:stream_id>')
@require_admin
@require_csrf
def admin_delete_stream(stream_id):
    db = get_db()
    db.execute('DELETE FROM streams WHERE id=?', (stream_id,))
    db.commit()
    audit('stream_deleted', 'stream', stream_id)
    return jsonify({'ok': True})
