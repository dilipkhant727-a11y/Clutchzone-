import os, tempfile, unittest

class SmokeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ['DATABASE_URL'] = 'sqlite:///' + os.path.join(self.tmp.name, 'test.db')
        os.environ['SECRET_KEY'] = 'test-secret'
        os.environ['ADMIN_EMAIL'] = ''
        os.environ['ADMIN_PASSWORD'] = ''
        from app import create_app
        self.app = create_app()
        self.client = self.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_health_and_stats(self):
        r = self.client.get('/health')
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.get_json()['ok'])
        r = self.client.get('/api/stats')
        self.assertEqual(r.status_code, 200)
        data = r.get_json()
        self.assertEqual(data['stats']['registered_players'], 0)
        self.assertEqual(data['source'], 'database')

    def test_csrf_and_register_validation(self):
        r = self.client.get('/api/auth/csrf')
        token = r.get_json()['csrf_token']
        # bad password
        r = self.client.post('/api/auth/register', json={'name':'A','email':'a@b.com','password':'short'}, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 400)
        # good
        r = self.client.post('/api/auth/register', json={'name':'Test User','email':'test@example.com','password':'password123'}, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 201)
        self.assertTrue(r.get_json()['ok'])

if __name__ == '__main__':
    unittest.main()
