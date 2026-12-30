import os, io, tempfile, unittest
from datetime import datetime, timedelta, timezone

class WebAndAdminTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.updir = tempfile.TemporaryDirectory()
        os.environ['DATABASE_URL'] = 'sqlite:///' + os.path.join(self.tmp.name, 'test.db')
        os.environ['UPLOAD_FOLDER'] = self.updir.name
        os.environ['SECRET_KEY'] = 'test-secret'
        os.environ['ADMIN_EMAIL'] = 'admin@clutchzone.test'
        os.environ['ADMIN_PASSWORD'] = 'AdminPass123!'
        from app import create_app
        self.app = create_app()
        self.app.config.update(TESTING=True)
        self.admin = self.app.test_client()
        self.player = self.app.test_client()

    def tearDown(self):
        os.environ.pop('UPLOAD_FOLDER', None)
        self.tmp.cleanup()
        self.updir.cleanup()

    def csrf(self, c):
        return c.get('/api/auth/csrf').get_json()['csrf_token']

    def login_admin(self):
        t = self.csrf(self.admin)
        return self.admin.post('/api/auth/login', json={'email':'admin@clutchzone.test','password':'AdminPass123!'}, headers={'X-CSRF-Token': t})

    def test_pages_and_access_control(self):
        # pages
        self.assertEqual(self.player.get('/app').status_code, 200)
        self.assertEqual(self.player.get('/admin').status_code, 200)
        r = self.player.get('/')
        self.assertEqual(r.status_code, 200)
        r.close()

        # unauthorized admin endpoints blocked
        self.assertIn(self.player.get('/api/admin/overview').status_code, (401, 403))

        # register player -> not admin
        t = self.csrf(self.player)
        self.player.post('/api/auth/register', json={'name':'PlayerOne','email':'p@x.com','password':'password123'}, headers={'X-CSRF-Token': t})
        self.assertEqual(self.player.get('/api/admin/overview').status_code, 403)
        self.assertEqual(self.player.get('/api/payments/1/screenshot').status_code, 403)

    def test_qr_screenshot_approval_content(self):
        self.login_admin()
        t = self.csrf(self.admin)
        mt = (datetime.now(timezone.utc).replace(tzinfo=None).isoformat())
        r = self.admin.post('/api/tournaments/', json={
            'title':'QR Cup','mode':'BR Solo','status':'published','entry_fee_per_player':50,'max_slots':10,
            'match_time': mt, 'room_id':'RID9','room_password':'PW9'
        }, headers={'X-CSRF-Token': t})
        self.assertEqual(r.status_code, 201)
        tid = r.get_json()['item']['id']

        # QR svg for tournament
        t = self.csrf(self.player)
        self.player.post('/api/auth/register', json={'name':'SoloP','email':'s@x.com','password':'password123'}, headers={'X-CSRF-Token': t})
        r = self.player.get(f'/api/payments/qr.svg?tournament_id={tid}')
        self.assertEqual(r.status_code, 200)
        self.assertIn('svg', r.headers.get('content-type', ''))

        # team + payment
        t = self.csrf(self.player)
        r = self.player.post(f'/api/tournaments/{tid}/register-team', json={'team_name':'SoloOne','members':[{'player_name':'SoloP','ff_uid':'99'}]}, headers={'X-CSRF-Token': t})
        team_id = r.get_json()['team']['id']

        t = self.csrf(self.player)
        data = {'tournament_id': str(tid), 'team_id': str(team_id), 'utr': 'UTRQR9999', 'screenshot': (io.BytesIO(b'fakepngbytes'), 'proof.png')}
        r = self.player.post('/api/payments/submit', data=data, headers={'X-CSRF-Token': t}, content_type='multipart/form-data')
        self.assertEqual(r.status_code, 201)
        pid = r.get_json()['payment']['id']

        # admin can view screenshot, player cannot
        r = self.admin.get(f'/api/payments/{pid}/screenshot')
        self.assertEqual(r.status_code, 200)
        r.close()
        self.assertEqual(self.player.get(f'/api/payments/{pid}/screenshot').status_code, 403)

        # approve -> team approved
        t = self.csrf(self.admin)
        self.admin.post(f'/api/payments/admin/{pid}/review', json={'action':'approve'}, headers={'X-CSRF-Token': t})
        # match_time set to now -> within 10 min -> room visible to approved captain
        r = self.player.get(f'/api/tournaments/{tid}/room')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()['room']['room_password'], 'PW9')

        # announcements + settings
        t = self.csrf(self.admin)
        r = self.admin.post('/api/admin/announcements', json={'title':'Hello','body':'World','is_live':True}, headers={'X-CSRF-Token': t})
        self.assertEqual(r.status_code, 201)
        t = self.csrf(self.admin)
        r = self.admin.post('/api/admin/settings', json={'social_links':{'youtube':'https://youtube.com/@clutchzone'}}, headers={'X-CSRF-Token': t})
        self.assertEqual(r.status_code, 200)
        r = self.player.get('/api/site-content')
        self.assertEqual(r.get_json()['announcements'][0]['title'], 'Hello')
        self.assertEqual(r.get_json()['social_links']['youtube'], 'https://youtube.com/@clutchzone')

    def test_redesign_assets_and_seo_files(self):
        for path, expected_type in (
            ('/css/redesign.css', 'text/css'),
            ('/js/cinematic.js', 'javascript'),
            ('/robots.txt', 'text/plain'),
            ('/sitemap.xml', 'xml'),
        ):
            r = self.player.get(path)
            self.assertEqual(r.status_code, 200, path)
            self.assertIn(expected_type, r.headers.get('content-type', ''))
            r.close()

        r = self.player.get('/')
        html = r.get_data(as_text=True)
        r.close()
        order = [
            html.index('css/fonts.css'),
            html.index('css/styles.css'),
            html.index('css/views.css'),
            html.index('css/views-extra.css'),
            html.index('css/redesign.css'),
        ]
        self.assertEqual(order, sorted(order))
        scripts = [
            html.index('js/data.js'),
            html.index('js/app.js'),
            html.index('js/backend-links.js'),
            html.index('js/cinematic.js'),
        ]
        self.assertEqual(scripts, sorted(scripts))
        self.assertIn('id="lp-shell"', html)

if __name__ == '__main__':
    unittest.main()
