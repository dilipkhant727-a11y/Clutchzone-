import json
from flask import Blueprint, jsonify, request
from ..db import get_db
from ..security import require_admin, require_csrf, audit

bp = Blueprint('content', __name__, url_prefix='/api')

DEFAULT_SETTINGS = {
    'banners': [],
    'social_links': {'instagram': '', 'youtube': '', 'discord': '', 'telegram': ''},
}


def _get_setting(key, default):
    db = get_db()
    r = db.execute('SELECT value FROM site_settings WHERE key=?', (key,)).fetchone()
    if not r:
        return default
    try:
        return json.loads(r['value'])
    except Exception:
        return default


def _set_setting(key, value):
    db = get_db()
    db.execute('''INSERT INTO site_settings (key,value,updated_at) VALUES (?,?,CURRENT_TIMESTAMP)
                  ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP''',
               (key, json.dumps(value, ensure_ascii=False)))
    db.commit()


@bp.get('/site-content')
def site_content():
    db = get_db()
    anns = db.execute('SELECT id,title,body,is_live,created_at FROM announcements ORDER BY created_at DESC LIMIT 20').fetchall()
    return jsonify({
        'ok': True,
        'announcements': [dict(r) for r in anns],
        'banners': _get_setting('banners', []),
        'social_links': _get_setting('social_links', DEFAULT_SETTINGS['social_links']),
    })


@bp.post('/admin/announcements')
@require_admin
@require_csrf
def admin_create_announcement():
    data = request.get_json(silent=True) or {}
    title = (data.get('title') or '').strip()
    body = (data.get('body') or '').strip()
    is_live = 1 if data.get('is_live') else 0
    if not title or not body:
        return jsonify({'ok': False, 'error': 'Title and body are required.'}), 400
    db = get_db()
    cur = db.execute('INSERT INTO announcements (title,body,is_live) VALUES (?,?,?)', (title, body, is_live))
    db.commit()
    audit('announcement_created', 'announcement', cur.lastrowid, title)
    return jsonify({'ok': True, 'id': cur.lastrowid}), 201


@bp.delete('/admin/announcements/<int:ann_id>')
@require_admin
@require_csrf
def admin_delete_announcement(ann_id):
    db = get_db()
    db.execute('DELETE FROM announcements WHERE id=?', (ann_id,))
    db.commit()
    audit('announcement_deleted', 'announcement', ann_id)
    return jsonify({'ok': True})


@bp.post('/admin/settings')
@require_admin
@require_csrf
def admin_update_settings():
    data = request.get_json(silent=True) or {}
    updated = []
    if 'banners' in data:
        if not isinstance(data['banners'], list):
            return jsonify({'ok': False, 'error': 'banners must be a list'}), 400
        _set_setting('banners', data['banners'])
        updated.append('banners')
    if 'social_links' in data:
        if not isinstance(data['social_links'], dict):
            return jsonify({'ok': False, 'error': 'social_links must be an object'}), 400
        _set_setting('social_links', data['social_links'])
        updated.append('social_links')
    audit('site_settings_updated', 'settings', 'site', ','.join(updated))
    return jsonify({'ok': True, 'updated': updated})
