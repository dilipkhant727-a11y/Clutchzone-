import os, tempfile, unittest

class ExtraFlowsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ['DATABASE_URL'] = 'sqlite:///' + os.path.join(self.tmp.name, 'test.db')
        os.environ['SECRET_KEY'] = 'test-secret'
        os.environ['ADMIN_EMAIL'] = 'admin@clutchzone.test'
        os.environ['ADMIN_PASSWORD'] = 'AdminPass123!'
        from app import create_app
        self.app = create_app()
        self.app.config.update(TESTING=True)
        self.admin = self.app.test_client()
        self.player = self.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def csrf(self, c):
        return c.get('/api/auth/csrf').get_json()['csrf_token']

    def test_membership_streams_and_real_leaderboard(self):
        # login admin
        t = self.csrf(self.admin)
        r = self.admin.post('/api/auth/login', json={'email':'admin@clutchzone.test','password':'AdminPass123!'}, headers={'X-CSRF-Token': t})
        self.assertEqual(r.status_code, 200)

        # default plans exist
        r = self.player.get('/api/membership/plans')
        codes = [p['code'] for p in r.get_json()['items']]
        self.assertIn('VIP', codes)
        self.assertIn('ELITE_PRO', codes)

        # register player and request membership -> pending (not active yet)
        t = self.csrf(self.player)
        r = self.player.post('/api/auth/register', json={'name':'M User','email':'m@example.com','password':'password123'}, headers={'X-CSRF-Token': t})
        self.assertEqual(r.status_code, 201)
        uid = r.get_json()['user']['id']

        t = self.csrf(self.player)
        r = self.player.post('/api/membership/request', json={'plan_code':'ELITE_PRO'}, headers={'X-CSRF-Token': t})
        mid = r.get_json()['membership_id']

        # admin create restricted stream
        t = self.csrf(self.admin)
        r = self.admin.post('/api/admin/streams', json={
            'title':'Pro Stream', 'youtube_url':'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'is_live':True, 'restricted_elite_pro':True
        }, headers={'X-CSRF-Token': t})
        self.assertEqual(r.status_code, 201)

        # player without active membership cannot see embed url
        r = self.player.get('/api/streams')
        self.assertFalse(r.get_json()['items'][0]['has_access'])
        self.assertIsNone(r.get_json()['items'][0]['youtube_embed_url'])

        # approve membership
        t = self.csrf(self.admin)
        r = self.admin.post(f'/api/membership/admin/{mid}/review', json={'action':'approve'}, headers={'X-CSRF-Token': t})
        self.assertEqual(r.status_code, 200)

        # now player can see embed url
        r = self.player.get('/api/streams')
        self.assertTrue(r.get_json()['items'][0]['has_access'])
        self.assertIsNotNone(r.get_json()['items'][0]['youtube_embed_url'])

        # leaderboard initially empty (real data)
        r = self.player.get('/api/leaderboard')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()['items'], [])

if __name__ == '__main__':
    unittest.main()
