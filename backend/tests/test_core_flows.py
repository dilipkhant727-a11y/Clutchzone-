import os, io, tempfile, unittest
from datetime import datetime, timedelta, timezone

class CoreFlowsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ['DATABASE_URL'] = 'sqlite:///' + os.path.join(self.tmp.name, 'test.db')
        os.environ['SECRET_KEY'] = 'test-secret'
        os.environ['ADMIN_EMAIL'] = 'admin@clutchzone.test'
        os.environ['ADMIN_PASSWORD'] = 'AdminPass123!'
        os.environ['ADMIN_NAME'] = 'Admin'
        # reload-safe import
        from app import create_app
        self.app = create_app()
        self.app.config.update(TESTING=True)
        self.client = self.app.test_client()
        self.admin = self.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def csrf(self, client):
        r = client.get('/api/auth/csrf')
        self.assertEqual(r.status_code, 200)
        return r.get_json()['csrf_token']

    def register(self, client, name, email, password='password123'):
        token = self.csrf(client)
        r = client.post('/api/auth/register', json={'name': name, 'email': email, 'password': password}, headers={'X-CSRF-Token': token})
        return r

    def login(self, client, email, password):
        token = self.csrf(client)
        r = client.post('/api/auth/login', json={'email': email, 'password': password}, headers={'X-CSRF-Token': token})
        return r

    def test_admin_bootstrap_and_tournament_flow(self):
        # admin was bootstrapped
        r = self.login(self.admin, 'admin@clutchzone.test', 'AdminPass123!')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()['user']['role'], 'admin')

        # create tournament
        token = self.csrf(self.admin)
        match_time = (datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=30)).isoformat()
        r = self.admin.post('/api/tournaments/', json={
            'title': 'Test Cup', 'mode': 'BR Squad', 'status': 'published',
            'entry_fee_per_player': 50, 'prize_pool': 1000, 'max_slots': 2,
            'match_time': match_time, 'room_id': 'ROOM123', 'room_password': 'PASS123'
        }, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 201)
        tid = r.get_json()['item']['id']

        # player registers
        r = self.register(self.client, 'Captain', 'cap@example.com')
        self.assertEqual(r.status_code, 201)

        # register team
        token = self.csrf(self.client)
        r = self.client.post(f'/api/tournaments/{tid}/register-team', json={
            'team_name': 'Alpha Squad', 'tag': 'ALP',
            'members': [
                {'player_name':'P1','ff_uid':'1','ff_ign':'P1'},
                {'player_name':'P2','ff_uid':'2','ff_ign':'P2'},
                {'player_name':'P3','ff_uid':'3','ff_ign':'P3'},
                {'player_name':'P4','ff_uid':'4','ff_ign':'P4'},
            ]
        }, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 201)
        team_id = r.get_json()['team']['id']

        # room access before 10 min (match is 30 min away) should be forbidden for non-approved
        r = self.client.get(f'/api/tournaments/{tid}/room')
        self.assertEqual(r.status_code, 403)

        # submit payment (manual UPI)
        token = self.csrf(self.client)
        data = {
            'tournament_id': str(tid),
            'team_id': str(team_id),
            'utr': 'UTR12345678',
            'screenshot': (io.BytesIO(b'fakeimage'), 'shot.png')
        }
        r = self.client.post('/api/payments/submit', data=data, headers={'X-CSRF-Token': token}, content_type='multipart/form-data')
        self.assertEqual(r.status_code, 201)
        pid = r.get_json()['payment']['id']

        # duplicate UTR blocked
        token = self.csrf(self.client)
        data2 = {
            'tournament_id': str(tid),
            'team_id': str(team_id),
            'utr': 'UTR12345678',
            'screenshot': (io.BytesIO(b'fakeimage2'), 'shot2.png')
        }
        r = self.client.post('/api/payments/submit', data=data2, headers={'X-CSRF-Token': token}, content_type='multipart/form-data')
        self.assertEqual(r.status_code, 409)

        # admin approves payment
        token = self.csrf(self.admin)
        r = self.admin.post(f'/api/payments/admin/{pid}/review', json={'action': 'approve', 'note': 'ok'}, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()['payment']['status'], 'approved')

        # team should now be approved; room still not visible (>10 min before)
        r = self.client.get(f'/api/tournaments/{tid}/room')
        self.assertEqual(r.status_code, 403)
        self.assertIn('visible', r.get_json()['error'].lower())

        # admin can view room anytime
        r = self.admin.get(f'/api/tournaments/{tid}/room')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()['room']['room_id'], 'ROOM123')

    def test_room_visible_within_10_minutes_for_approved_captain(self):
        self.login(self.admin, 'admin@clutchzone.test', 'AdminPass123!')
        token = self.csrf(self.admin)
        match_time = (datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=5)).isoformat()  # within 10 min
        r = self.admin.post('/api/tournaments/', json={
            'title': 'Soon Cup', 'mode': 'BR Solo', 'status': 'published', 'team_size': 1,
            'entry_fee_per_player': 50, 'max_slots': 10,
            'match_time': match_time, 'room_id': 'R1', 'room_password': 'P1'
        }, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 201)
        tid = r.get_json()['item']['id']

        self.register(self.client, 'Solo', 'solo@example.com')
        token = self.csrf(self.client)
        r = self.client.post(f'/api/tournaments/{tid}/register-team', json={
            'team_name': 'SoloGuy', 'members': [{'player_name':'Solo','ff_ign':'Solo'}]
        }, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 201)
        team_id = r.get_json()['team']['id']
        # submit and approve
        token = self.csrf(self.client)
        data = {'tournament_id': str(tid), 'team_id': str(team_id), 'utr': 'UTRSOLO1', 'screenshot': (io.BytesIO(b'img'), 's.png')}
        r = self.client.post('/api/payments/submit', data=data, headers={'X-CSRF-Token': token}, content_type='multipart/form-data')
        pid = r.get_json()['payment']['id']
        token = self.csrf(self.admin)
        r = self.admin.post(f'/api/payments/admin/{pid}/review', json={'action':'approve'}, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 200)

        # now approved captain can see room within 10 min
        r = self.client.get(f'/api/tournaments/{tid}/room')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()['room']['room_password'], 'P1')

    def test_wallet_deposit_and_withdraw_admin_review(self):
        self.login(self.admin, 'admin@clutchzone.test', 'AdminPass123!')
        self.register(self.client, 'WalletUser', 'w@example.com')
        token = self.csrf(self.client)
        r = self.client.post('/api/wallet/deposit-request', json={'amount': 500, 'utr': 'DEP1'}, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 201)
        tx_id = r.get_json()['transaction_id']

        # approve deposit
        token = self.csrf(self.admin)
        r = self.admin.post(f'/api/wallet/admin/deposits/{tx_id}/review', json={'action':'approve'}, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 200)

        # check balance
        r = self.client.get('/api/wallet/me')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()['wallet']['deposit_balance'], 500)

        # withdraw should fail (winning balance is 0)
        token = self.csrf(self.client)
        r = self.client.post('/api/wallet/withdraw-request', json={'amount': 100, 'upi_id': 'test@upi'}, headers={'X-CSRF-Token': token})
        self.assertEqual(r.status_code, 400)

if __name__ == '__main__':
    unittest.main()
