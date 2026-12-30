"""Real HTTP smoke test against a running Flask server (subprocess), using cookies like a browser."""
import json, os, subprocess, sys, tempfile, time, urllib.request, urllib.parse, http.cookiejar, io, uuid

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

class Client:
    def __init__(self, base):
        self.base = base
        self.cj = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cj))
        self.csrf = None
    def csrf_token(self):
        if not self.csrf:
            r = self.request('/api/auth/csrf')
            self.csrf = r['csrf_token']
        return self.csrf
    def request(self, path, method='GET', json_body=None, form=None, files=None):
        url = self.base + path
        headers = {}
        data = None
        if method in ('POST', 'PATCH', 'DELETE', 'PUT'):
            headers['X-CSRF-Token'] = self.csrf_token()
        if json_body is not None:
            data = json.dumps(json_body).encode()
            headers['Content-Type'] = 'application/json'
        elif form is not None or files is not None:
            boundary = '----cz' + uuid.uuid4().hex
            parts = []
            for k, v in (form or {}).items():
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{str(v)}\r\n'.encode())
            for k, (fn, content, ctype) in (files or {}).items():
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{fn}"\r\nContent-Type: {ctype}\r\n\r\n'.encode() + content + b'\r\n')
            parts.append(f'--{boundary}--\r\n'.encode())
            data = b''.join(parts)
            headers['Content-Type'] = f'multipart/form-data; boundary={boundary}'
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        with self.opener.open(req, timeout=10) as resp:
            ct = resp.headers.get('Content-Type', '')
            body = resp.read()
            if 'application/json' in ct:
                return json.loads(body)
            return {'_raw': body, '_ct': ct, '_status': resp.status}

def main():
    tmp = tempfile.TemporaryDirectory()
    env = dict(os.environ)
    env['DATABASE_URL'] = 'sqlite:///' + os.path.join(tmp.name, 'live.db')
    env['UPLOAD_FOLDER'] = os.path.join(tmp.name, 'uploads')
    env['SECRET_KEY'] = 'live-test-secret'
    env['ADMIN_EMAIL'] = 'admin@live.test'
    env['ADMIN_PASSWORD'] = 'AdminPass123'
    env['PORT'] = '5123'
    env['FLASK_ENV'] = 'development'
    proc = subprocess.Popen([sys.executable, 'run.py'], cwd=os.path.join(ROOT, 'backend'), env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    base = 'http://127.0.0.1:5123'
    try:
        for _ in range(40):
            try:
                with urllib.request.urlopen(base + '/health', timeout=2) as r:
                    if r.status == 200: break
            except Exception:
                time.sleep(0.25)
        admin = Client(base)
        player = Client(base)
        # pages
        for p in ['/', '/app', '/admin']:
            res = player.request(p)
            assert b'<!DOCTYPE html>' in res['_raw'] or b'<!doctype html>' in res['_raw'].lower(), p
        # static js/css
        for p in ['/static/platform.js', '/static/admin.js', '/static/portal.css', '/js/app.js']:
            res = player.request(p)
            assert res['_status'] == 200, p
        # admin login
        r = admin.request('/api/auth/login', 'POST', {'email': 'admin@live.test', 'password': 'AdminPass123'})
        assert r['ok'] and r['user']['role'] == 'admin'
        # create tournament
        mt = '2026-12-30T06:00:00Z'  # now-ish (past/near -> within 10 min)
        import datetime
        now = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=2)
        mt = now.isoformat()
        r = admin.request('/api/tournaments/', 'POST', {
            'title': 'Live HTTP Cup', 'mode': 'BR Squad', 'status': 'published',
            'entry_fee_per_player': 50, 'prize_pool': 1000, 'max_slots': 4,
            'match_time': mt, 'room_id': 'LIVE99', 'room_password': 'secretpw'
        })
        tid = r['item']['id']
        # player register
        r = player.request('/api/auth/register', 'POST', {'name': 'LivePlayer', 'email': 'liveplayer@test.com', 'password': 'password123'})
        assert r['ok']
        # register team
        members = [{'player_name': f'P{i}', 'ff_uid': str(100+i), 'ff_ign': f'IGN{i}'} for i in range(4)]
        r = player.request(f'/api/tournaments/{tid}/register-team', 'POST', {'team_name': 'LiveSquad', 'tag': 'LV', 'members': members})
        team_id = r['team']['id']
        # room forbidden before approval
        try:
            player.request(f'/api/tournaments/{tid}/room')
            raise AssertionError('Room should be forbidden')
        except urllib.error.HTTPError as e:
            assert e.code == 403
        # qr svg
        qr = player.request(f'/api/payments/qr.svg?tournament_id={tid}')
        assert b'<svg' in qr['_raw'], 'QR SVG must contain svg'
        # submit payment
        r = player.request('/api/payments/submit', 'POST',
                           form={'tournament_id': tid, 'team_id': team_id, 'utr': 'LIVEUTR12345'},
                           files={'screenshot': ('proof.png', b'fake-image-content', 'image/png')})
        pid = r['payment']['id']
        # admin approve
        admin.request(f'/api/payments/admin/{pid}/review', 'POST', {'action': 'approve', 'note': 'verified'})
        # room now accessible (within 2 min, approved)
        r = player.request(f'/api/tournaments/{tid}/room')
        assert r['room']['room_id'] == 'LIVE99'
        print('LIVE HTTP SMOKE TEST PASSED')
    finally:
        proc.terminate()
        try:
            out = proc.communicate(timeout=5)[0].decode(errors='ignore')
        except Exception:
            proc.kill(); out = ''
        tmp.cleanup()

if __name__ == '__main__':
    main()
