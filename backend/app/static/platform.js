/* ClutchZone Player Platform — connected to Flask APIs (no localStorage fake balances) */
(function () {
  'use strict';
  let csrf = null;
  let me = null;
  const P = {};
  window.P = P;

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function inr(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
  function badge(status) {
    const cls = String(status || '').toLowerCase();
    return '<span class="badge ' + esc(cls) + '">' + esc(String(status || '-').toUpperCase()) + '</span>';
  }
  function el(id) { return document.getElementById(id); }

  async function ensureCsrf() {
    if (csrf) return csrf;
    const r = await fetch('/api/auth/csrf', { credentials: 'include' });
    const d = await r.json();
    csrf = d.csrf_token;
    return csrf;
  }

  async function api(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const headers = Object.assign({}, opts.headers || {});
    let body = opts.body;
    if (method !== 'GET' && method !== 'HEAD') {
      headers['X-CSRF-Token'] = await ensureCsrf();
      if (body && !(body instanceof FormData) && typeof body === 'object') {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
      }
    }
    const r = await fetch(url, { method, headers, body, credentials: 'include' });
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await r.json() : await r.text();
    if (!r.ok) {
      const msg = (data && data.error) ? data.error : ('Request failed (' + r.status + ')');
      throw new Error(msg);
    }
    return data;
  }

  function notice(msg, type) {
    el('notice').innerHTML = '<div class="alert ' + esc(type || 'info') + '">' + esc(msg) + '</div>';
    clearTimeout(notice._t);
    notice._t = setTimeout(() => { el('notice').innerHTML = ''; }, 6000);
  }

  function modal(html) {
    el('modal-root').innerHTML = '<div class="modal-bg" onclick="if(event.target===this)P.closeModal()"><div class="modal">' + html + '</div></div>';
  }
  P.closeModal = function () { el('modal-root').innerHTML = ''; };

  function requireLogin() {
    if (!me) {
      notice('Please login or register first (Profile tab / Login button).', 'error');
      P.go('profile');
      return false;
    }
    return true;
  }

  P.go = function (tab) {
    document.querySelectorAll('.nav-btn[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('main > section').forEach(s => s.hidden = (s.id !== 'tab-' + tab));
    if (tab === 'tournaments') P.loadTournaments();
    if (tab === 'wallet') P.loadWallet();
    if (tab === 'membership') P.loadMembership();
    if (tab === 'live') P.loadStreams();
    if (tab === 'leaderboard') P.loadLeaderboard();
    if (tab === 'profile') renderProfile();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  document.querySelectorAll('.nav-btn[data-tab]').forEach(b => {
    b.addEventListener('click', () => P.go(b.dataset.tab));
  });

  function renderAuthTop() {
    const box = el('auth-top');
    if (me) {
      box.innerHTML = '<span class="badge ok">' + esc(me.name) + '</span> <button class="btn btn-sm" onclick="P.logout()">Logout</button>';
      if (me.role === 'admin') el('admin-link').hidden = false;
      else el('admin-link').hidden = true;
    } else {
      box.innerHTML = '<button class="btn btn-sm btn-primary" onclick="P.go(\'profile\')">Login / Register</button>';
      el('admin-link').hidden = true;
    }
  }

  P.refreshMe = async function () {
    const d = await api('/api/auth/me');
    me = d.authenticated ? d.user : null;
    renderAuthTop();
  };

  P.logout = async function () {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      me = null;
      csrf = null;
      renderAuthTop();
      notice('Logged out.', 'success');
      P.go('home');
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Home ---------- */
  async function loadHome() {
    try {
      const d = await api('/api/stats');
      const s = d.stats;
      el('stats-grid').innerHTML = [
        ['Registered Players', s.registered_players],
        ['Completed Tournaments', s.completed_tournaments],
        ['Prize Money Distributed', inr(s.prize_money_distributed)],
        ['Active Tournaments', s.active_tournaments]
      ].map(x => '<div class="card"><div class="stat-val">' + esc(x[1]) + '</div><div class="stat-label">' + esc(x[0]) + '</div></div>').join('');
    } catch (e) { notice(e.message, 'error'); }

    try {
      const d = await api('/api/site-content');
      el('announcements').innerHTML = d.announcements.length ? d.announcements.map(a =>
        '<div class="card mt"><div class="row">' + (a.is_live ? '<span class="badge live">LIVE</span>' : '') + '<h4>' + esc(a.title) + '</h4></div><p class="muted">' + esc(a.body) + '</p></div>'
      ).join('') : '<p class="muted mt">No announcements yet.</p>';
      const sl = d.social_links || {};
      el('social-links').innerHTML = Object.keys(sl).filter(k => sl[k]).map(k =>
        '<a class="btn btn-sm" href="' + esc(sl[k]) + '" target="_blank" rel="noopener">' + esc(k.toUpperCase()) + '</a>'
      ).join('');
    } catch (e) { /* non-fatal */ }
  }

  /* ---------- Auth / Profile ---------- */
  function renderProfile() {
    const box = el('profile-box');
    if (!me) {
      box.innerHTML = '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">' +
        '<div class="card"><h3>Login</h3>' +
        '<label>Email</label><input id="li-email" type="email" autocomplete="email">' +
        '<label>Password</label><input id="li-pass" type="password" autocomplete="current-password">' +
        '<button class="btn btn-primary" onclick="P.login()">Login</button>' +
        '<p class="muted small mt"><a href="#" onclick="P.showForgot();return false;">Forgot password?</a></p></div>' +
        '<div class="card"><h3>Register Player</h3>' +
        '<label>Full Name</label><input id="rg-name">' +
        '<label>Email</label><input id="rg-email" type="email">' +
        '<label>Free Fire UID (optional)</label><input id="rg-uid">' +
        '<label>In-game Name / IGN (optional)</label><input id="rg-ign">' +
        '<label>Password (min 8 chars)</label><input id="rg-pass" type="password">' +
        '<button class="btn btn-primary" onclick="P.register()">Create Account</button></div></div>';
      return;
    }
    box.innerHTML = '<div class="card" style="max-width:680px">' +
      '<p class="muted">Logged in as <b>' + esc(me.email) + '</b> (' + esc(me.role) + ')</p>' +
      '<div class="form-grid">' +
      '<div><label>Name</label><input id="pf-name" value="' + esc(me.name) + '"></div>' +
      '<div><label>Phone</label><input id="pf-phone" value="' + esc(me.phone || '') + '"></div>' +
      '<div><label>Free Fire UID</label><input id="pf-uid" value="' + esc(me.ff_uid || '') + '"></div>' +
      '<div><label>Free Fire IGN</label><input id="pf-ign" value="' + esc(me.ff_ign || '') + '"></div>' +
      '</div>' +
      '<div><label>Avatar URL</label><input id="pf-av" value="' + esc(me.avatar_url || '') + '"></div>' +
      '<button class="btn btn-primary" onclick="P.saveProfile()">Save Profile</button></div>';
  }

  P.login = async function () {
    try {
      const email = el('li-email').value.trim();
      const password = el('li-pass').value;
      const d = await api('/api/auth/login', { method: 'POST', body: { email, password } });
      me = d.user; csrf = null;
      renderAuthTop(); renderProfile();
      notice('Welcome back, ' + me.name + '!', 'success');
    } catch (e) { notice(e.message, 'error'); }
  };

  P.register = async function () {
    try {
      const d = await api('/api/auth/register', {
        method: 'POST',
        body: {
          name: el('rg-name').value.trim(),
          email: el('rg-email').value.trim(),
          password: el('rg-pass').value,
          ff_uid: el('rg-uid').value.trim(),
          ff_ign: el('rg-ign').value.trim()
        }
      });
      me = d.user; csrf = null;
      renderAuthTop(); renderProfile();
      notice('Account created successfully!', 'success');
    } catch (e) { notice(e.message, 'error'); }
  };

  P.showForgot = function () {
    modal('<h3>Forgot Password</h3><p class="muted">Submit your email. Server logs a reset token in dev mode (configure SMTP for real email delivery).</p>' +
      '<label>Email</label><input id="fg-email" type="email"><div class="row">' +
      '<button class="btn btn-primary" onclick="P.forgot()">Request Reset</button><button class="btn" onclick="P.closeModal()">Close</button></div>' +
      '<hr style="opacity:.15;margin:16px 0"><label>Reset Token</label><input id="rs-token"><label>New Password (min 8)</label><input id="rs-pass" type="password">' +
      '<button class="btn" onclick="P.resetPass()">Reset Password</button>');
  };

  P.forgot = async function () {
    try {
      const d = await api('/api/auth/forgot-password', { method: 'POST', body: { email: el('fg-email').value.trim() } });
      notice(d.message || 'If the account exists, a reset token was generated.', 'info');
    } catch (e) { notice(e.message, 'error'); }
  };

  P.resetPass = async function () {
    try {
      const d = await api('/api/auth/reset-password', { method: 'POST', body: { token: el('rs-token').value.trim(), password: el('rs-pass').value } });
      P.closeModal(); notice(d.message || 'Password reset.', 'success');
    } catch (e) { notice(e.message, 'error'); }
  };

  P.saveProfile = async function () {
    try {
      const d = await api('/api/player/profile', {
        method: 'POST',
        body: {
          name: el('pf-name').value, phone: el('pf-phone').value,
          ff_uid: el('pf-uid').value, ff_ign: el('pf-ign').value, avatar_url: el('pf-av').value
        }
      });
      me = d.user;
      renderAuthTop(); renderProfile();
      notice('Profile saved.', 'success');
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Tournaments ---------- */
  let tournaments = [];
  P.loadTournaments = async function () {
    try {
      const d = await api('/api/tournaments/');
      tournaments = d.items || [];
      const list = el('tournaments-list');
      if (!tournaments.length) {
        list.innerHTML = '<div class="card" style="grid-column:1/-1"><p class="muted">No published tournaments yet. Admin can create them in Admin → Tournaments.</p></div>';
      } else {
        list.innerHTML = tournaments.map(t => {
          const feeTeam = (t.entry_fee_per_player || 0) * (t.team_size || 1);
          return '<div class="card">' +
            '<div class="row" style="justify-content:space-between"><span class="badge">' + esc(t.mode) + '</span>' + badge(t.status) + '</div>' +
            '<h3 class="mt">' + esc(t.title) + '</h3>' +
            '<div class="kv"><span>Prize Pool</span><b>' + inr(t.prize_pool) + '</b></div>' +
            '<div class="kv"><span>Entry Fee</span><b>' + inr(t.entry_fee_per_player) + '/player (' + inr(feeTeam) + ' team)</b></div>' +
            '<div class="kv"><span>Slots</span><b>' + (t.registered_teams || 0) + ' / ' + t.max_slots + '</b></div>' +
            '<div class="kv"><span>Match Time</span><b>' + esc(t.match_time || 'TBD') + '</b></div>' +
            '<div class="kv"><span>Deadline</span><b>' + esc(t.registration_deadline || 'TBD') + '</b></div>' +
            '<div class="row mt">' +
            (t.status === 'published' ? '<button class="btn btn-primary btn-sm" onclick="P.openJoin(' + t.id + ')">Join Tournament</button>' : '') +
            '<button class="btn btn-sm" onclick="P.openRoom(' + t.id + ')">Room ID</button>' +
            '</div></div>';
        }).join('');
      }
      await loadMyTeamsPayments();
    } catch (e) { notice(e.message, 'error'); }
  };

  async function loadMyTeamsPayments() {
    const box = el('my-teams-payments');
    if (!me) { box.innerHTML = '<p class="muted">Login to see your teams and payment status.</p>'; return; }
    try {
      const d = await api('/api/player/me');
      const teams = d.teams || [];
      const pays = d.payments || [];
      box.innerHTML = '<div class="grid">' +
        '<div class="card"><h3>My Teams</h3>' + (teams.length ? teams.map(t =>
          '<div class="kv"><span>' + esc(t.name) + ' <span class="muted">(' + esc(t.tournament_title) + ')</span></span><span>' + badge(t.status) + '</span></div>' + (t.status === 'pending' ? '<button class="btn btn-sm btn-primary mb mt" onclick="P.payTeam(' + t.id + ',' + t.tournament_id + ',' + (t.fee_amount || 0) + ')">Pay Entry Fee (UPI)</button>' : '')
        ).join('') : '<p class="muted">No teams registered.</p>') + '</div>' +
        '<div class="card"><h3>My Payments</h3>' + (pays.length ? pays.map(p =>
          '<div class="kv"><span>' + esc(p.tournament_title) + '<br><code>' + esc(p.utr) + '</code></span><span>' + inr(p.amount) + ' ' + badge(p.status) + '</span></div>'
        ).join('') : '<p class="muted">No payments submitted.</p>') + '</div></div>';
    } catch (e) { box.innerHTML = '<p class="muted">' + esc(e.message) + '</p>'; }
  }

  P.openJoin = function (tid) {
    if (!requireLogin()) return;
    const t = tournaments.find(x => x.id === tid);
    if (!t) return;
    let memberFields = '';
    for (let i = 0; i < (t.team_size || 1); i++) {
      memberFields += '<div class="card" style="margin-bottom:10px;padding:12px"><b>Player ' + (i + 1) + (i === 0 ? ' (Captain)' : '') + '</b>' +
        '<div class="form-grid mt"><div><label>Player Name</label><input id="m-name-' + i + '" value="' + (i === 0 ? esc(me.name) : '') + '"></div>' +
        '<div><label>Free Fire UID</label><input id="m-uid-' + i + '" value="' + (i === 0 ? esc(me.ff_uid || '') : '') + '"></div>' +
        '<div><label>IGN</label><input id="m-ign-' + i + '" value="' + (i === 0 ? esc(me.ff_ign || '') : '') + '"></div></div></div>';
    }
    modal('<h3>Join: ' + esc(t.title) + '</h3>' +
      '<p class="muted">Mode: ' + esc(t.mode) + ' • Team fee: ' + inr(t.entry_fee_per_player * t.team_size) + '</p>' +
      '<label>Team Name</label><input id="jt-name">' +
      '<label>Tag (optional)</label><input id="jt-tag" maxlength="6">' +
      memberFields +
      '<div class="row"><button class="btn btn-primary" onclick="P.submitTeam(' + tid + ',' + (t.team_size || 1) + ')">Create Team</button>' +
      '<button class="btn" onclick="P.closeModal()">Cancel</button></div>');
  };

  P.submitTeam = async function (tid, size) {
    try {
      const members = [];
      for (let i = 0; i < size; i++) {
        members.push({ player_name: el('m-name-' + i).value.trim(), ff_uid: el('m-uid-' + i).value.trim(), ff_ign: el('m-ign-' + i).value.trim() });
      }
      const d = await api('/api/tournaments/' + tid + '/register-team', {
        method: 'POST',
        body: { team_name: el('jt-name').value.trim(), tag: el('jt-tag').value.trim(), members }
      });
      notice('Team created (pending payment approval). Now submit UPI payment.', 'success');
      openPaymentModal(d.team.id, d.payment_required.amount, tid);
    } catch (e) { notice(e.message, 'error'); }
  };

  async function openPaymentModal(teamId, amount, tid) {
    let upiHtml = '<p class="muted">Loading payment info...</p>';
    modal('<h3>Manual UPI Payment</h3><div id="pay-body"><p class="muted">Loading...</p></div>');
    try {
      const cfg = await api('/api/payments/config');
      const upi = cfg.upi;
      const body = el('pay-body');
      body.innerHTML = '<div class="alert info">Pay <b>' + inr(amount) + '</b> to UPI ID: <code>' + esc(upi.upi_id) + '</code> (' + esc(upi.name) + ')<br>' +
        '<span class="small">' + esc(upi.note) + '</span></div>' +
        '<div class="row mt" style="align-items:flex-start">' +
        '<div><div class="qr-img"><img src="/api/payments/qr.svg?tournament_id=' + tid + '" alt="UPI QR" style="width:100%;height:100%" onerror="this.parentNode.innerHTML=\'QR unavailable\'"></div></div>' +
        '<div style="flex:1;min-width:220px">' +
        '<input type="hidden" id="pay-tid" value="' + tid + '">' +
        '<label>Team ID</label><input id="pay-team" value="' + teamId + '" readonly>' +
        '<label>UTR / Reference Number</label><input id="pay-utr" placeholder="12-digit UTR">' +
        '<label>Payment Screenshot</label><input id="pay-shot" type="file" accept="image/png,image/jpeg,image/webp">' +
        '<button class="btn btn-primary" onclick="P.submitPayment()">Submit for Verification</button>' +
        '</div></div>';
    } catch (e) {
      el('pay-body').innerHTML = '<div class="alert error">' + esc(e.message) + '</div>';
    }
  }

  P.openPaymentForTeam = async function (teamId, tournamentId, amount) {
    openPaymentModal(teamId, amount, tournamentId);
  };

  P.submitPayment = async function () {
    try {
      const fd = new FormData();
      fd.append('tournament_id', el('pay-tid').value);
      fd.append('team_id', el('pay-team').value);
      fd.append('utr', el('pay-utr').value.trim());
      const f = el('pay-shot').files[0];
      if (f) fd.append('screenshot', f);
      await api('/api/payments/submit', { method: 'POST', body: fd });
      P.closeModal();
      notice('Payment submitted! Status: PENDING admin verification.', 'success');
      loadTournaments();
    } catch (e) { notice(e.message, 'error'); }
  };

  P.openRoom = async function (tid) {
    modal('<h3>Room Access</h3><div id="room-out"><p class="muted">Checking authorization...</p></div><div class="row mt"><button class="btn" onclick="P.closeModal()">Close</button></div>');
    try {
      const d = await api('/api/tournaments/' + tid + '/room');
      el('room-out').innerHTML = '<div class="card">' +
        '<div class="kv"><span>Room ID</span><b style="font-size:20px">' + esc(d.room.room_id) + '</b></div>' +
        '<div class="kv"><span>Password</span><b style="font-size:20px">' + esc(d.room.room_password) + '</b></div>' +
        '<p class="muted small mt">Match time: ' + esc(d.room.match_time) + ' • Share only with your squad.</p></div>';
    } catch (e) {
      el('room-out').innerHTML = '<div class="alert error">' + esc(e.message) + '</div>';
    }
  };

  /* ---------- Wallet ---------- */
  P.loadWallet = async function () {
    const box = el('wallet-box');
    if (!me) { box.innerHTML = '<p class="muted">Please login to view your wallet.</p>'; return; }
    try {
      const d = await api('/api/wallet/me');
      const w = d.wallet || {};
      box.innerHTML = '<div class="grid-4">' +
        '<div class="card"><div class="stat-val">' + inr(d.total_balance) + '</div><div class="stat-label">Total Balance</div></div>' +
        '<div class="card"><div class="stat-val">' + inr(w.deposit_balance) + '</div><div class="stat-label">Deposit</div></div>' +
        '<div class="card"><div class="stat-val">' + inr(w.winning_balance) + '</div><div class="stat-label">Winning</div></div>' +
        '<div class="card"><div class="stat-val">' + inr(w.bonus_balance) + '</div><div class="stat-label">Bonus</div></div></div>' +
        '<div class="row"><button class="btn btn-primary" onclick="P.openDeposit()">Request Deposit</button>' +
        '<button class="btn" onclick="P.openWithdraw()">Request Withdrawal</button></div>' +
        '<h3 class="mt">Transactions</h3>' +
        (d.transactions.length ? '<div class="table-wrap"><table><thead><tr><th>Type</th><th>Amount</th><th>Status</th><th>Note</th><th>Time</th></tr></thead><tbody>' +
          d.transactions.map(t => '<tr><td>' + esc(t.kind) + '</td><td>' + inr(t.amount) + '</td><td>' + badge(t.status) + '</td><td class="small muted">' + esc(t.meta || '') + '</td><td class="small">' + esc(t.created_at) + '</td></tr>').join('') +
          '</tbody></table></div>' : '<p class="muted">No transactions yet.</p>');
    } catch (e) { notice(e.message, 'error'); }
  };

  P.openDeposit = function () {
    modal('<h3>Request Wallet Deposit</h3><p class="muted">This creates a pending request for admin verification. It does not credit balance automatically.</p>' +
      '<label>Amount (₹)</label><input id="dep-amt" type="number" min="10" value="100">' +
      '<label>UTR (optional)</label><input id="dep-utr">' +
      '<div class="row"><button class="btn btn-primary" onclick="P.submitDeposit()">Submit</button><button class="btn" onclick="P.closeModal()">Cancel</button></div>');
  };
  P.submitDeposit = async function () {
    try {
      await api('/api/wallet/deposit-request', { method: 'POST', body: { amount: Number(el('dep-amt').value), utr: el('dep-utr').value.trim() } });
      P.closeModal(); notice('Deposit request submitted (pending admin approval).', 'success'); P.loadWallet();
    } catch (e) { notice(e.message, 'error'); }
  };

  P.openWithdraw = function () {
    modal('<h3>Request Withdrawal</h3><p class="muted">Withdrawals are paid manually by admin from your winning balance after approval.</p>' +
      '<label>Amount (₹, min 50)</label><input id="wd-amt" type="number" min="50" value="50">' +
      '<label>Your UPI ID</label><input id="wd-upi" placeholder="name@bank">' +
      '<div class="row"><button class="btn btn-primary" onclick="P.submitWithdraw()">Submit</button><button class="btn" onclick="P.closeModal()">Cancel</button></div>');
  };
  P.submitWithdraw = async function () {
    try {
      await api('/api/wallet/withdraw-request', { method: 'POST', body: { amount: Number(el('wd-amt').value), upi_id: el('wd-upi').value.trim() } });
      P.closeModal(); notice('Withdrawal request submitted (pending admin approval).', 'success'); P.loadWallet();
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Membership ---------- */
  P.loadMembership = async function () {
    try {
      const p = await api('/api/membership/plans');
      const desc = {
        VIP: ['Priority announcements', 'VIP badge'],
        ELITE: ['All VIP benefits', 'Premium match reminders'],
        ELITE_PRO: ['All ELITE benefits', 'Access to restricted ELITE PRO live streams']
      };
      el('membership-plans').innerHTML = (p.items || []).map(pl =>
        '<div class="card"><h3>' + esc(pl.name) + '</h3><div class="stat-val">' + inr(pl.price) + '<span class="muted small"> / ' + pl.duration_days + ' days</span></div>' +
        '<ul class="mt">' + (desc[pl.code] || []).map(x => '<li class="muted">• ' + esc(x) + '</li>').join('') + '</ul>' +
        '<button class="btn btn-primary mt" onclick="P.requestMembership(\'' + esc(pl.code) + '\')">Buy / Request ' + esc(pl.name) + '</button></div>'
      ).join('');
      const m = el('my-memberships');
      if (!me) { m.innerHTML = '<p class="muted">Login to see your memberships.</p>'; return; }
      const my = await api('/api/membership/my');
      m.innerHTML = (my.items.length ? '<div class="table-wrap"><table><thead><tr><th>Plan</th><th>Price</th><th>Status</th><th>Expires</th></tr></thead><tbody>' +
        my.items.map(x => '<tr><td>' + esc(x.plan_code) + '</td><td>' + inr(x.price) + '</td><td>' + badge(x.status) + '</td><td>' + esc(x.expires_at || '-') + '</td></tr>').join('') +
        '</tbody></table></div>' : '<p class="muted">No membership requests yet.</p>');
    } catch (e) { notice(e.message, 'error'); }
  };

  P.requestMembership = async function (code) {
    if (!requireLogin()) return;
    try {
      const d = await api('/api/membership/request', { method: 'POST', body: { plan_code: code } });
      notice('Membership request submitted for ' + inr(d.price) + '. It becomes active only after admin verifies payment and approves it.', 'info');
      P.loadMembership();
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Streams ---------- */
  P.loadStreams = async function () {
    try {
      const d = await api('/api/streams');
      const list = el('streams-list');
      if (!d.items.length) {
        list.innerHTML = '<div class="card" style="grid-column:1/-1"><p class="muted">No streams configured by admin yet.</p></div>';
        return;
      }
      P._embedMap = {};
      list.innerHTML = d.items.map(s => {
        P._embedMap[s.id] = s.youtube_embed_url || '';
        let media = '';
        if (!s.has_access) {
          media = '<div class="alert mt">Restricted stream — active <b>ELITE PRO</b> membership required.<br><button class="btn btn-sm btn-primary mt" data-go="membership">View Membership</button></div>';
        } else {
          media = '<div id="stream-wrap-' + s.id + '" class="mt"><button class="btn btn-primary btn-sm" data-play-stream="' + s.id + '">Play YouTube Stream</button></div>';
        }
        return '<div class="card"><div class="row">' + (s.is_live ? '<span class="badge live">LIVE</span>' : '<span class="badge">UPCOMING</span>') +
          (s.restricted_elite_pro ? '<span class="badge pending">ELITE PRO</span>' : '') + '</div>' +
          '<h3 class="mt">' + esc(s.title) + '</h3>' + media + '</div>';
      }).join('');
    } catch (e) { notice(e.message, 'error'); }
  };

  el('streams-list').addEventListener('click', function (ev) {
    var goBtn = ev.target.closest('[data-go]');
    if (goBtn) { P.go(goBtn.getAttribute('data-go')); return; }
    var btn = ev.target.closest('[data-play-stream]');
    if (btn) {
      var id = btn.getAttribute('data-play-stream');
      var embedUrl = (P._embedMap && P._embedMap[id]) || '';
      if (!embedUrl) { notice('Stream URL unavailable.', 'error'); return; }
      var wrap = el('stream-wrap-' + id);
      if (wrap) {
        var iframe = document.createElement('iframe');
        iframe.className = 'yt';
        iframe.src = embedUrl;
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        iframe.allowFullscreen = true;
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        wrap.innerHTML = '';
        wrap.appendChild(iframe);
      }
    }
  });

  /* ---------- Leaderboard ---------- */
  P.loadLeaderboard = async function () {
    try {
      const period = el('lb-period').value;
      const sort = el('lb-sort').value;
      const d = await api('/api/leaderboard?period=' + encodeURIComponent(period) + '&sort=' + encodeURIComponent(sort));
      const box = el('leaderboard-box');
      if (!d.items.length) {
        box.innerHTML = '<div class="card"><p class="muted">No match results recorded in this period yet.</p></div>';
        return;
      }
      box.innerHTML = '<div class="table-wrap"><table><thead><tr><th>#</th><th>Team</th><th>Points</th><th>Kills</th><th>Booyahs / Wins</th></tr></thead><tbody>' +
        d.items.map((r, i) => '<tr><td>' + (i + 1) + '</td><td><b>' + esc(r.team_name) + '</b> <span class="muted">' + esc(r.tag || '') + '</span></td><td>' + r.points + '</td><td>' + r.kills + '</td><td>' + r.wins + '</td></tr>').join('') +
        '</tbody></table></div>';
    } catch (e) { notice(e.message, 'error'); }
  };

  P.payTeam = function (teamId, tournamentId, amount) { openPaymentModal(teamId, amount, tournamentId); };

  // init
  (async function init() {
    try { await P.refreshMe(); } catch (e) { me = null; renderAuthTop(); }
    loadHome();
  })();
})();
