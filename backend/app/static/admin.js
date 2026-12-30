/* ClutchZone Admin Control Center — server-enforced role='admin' */
(function () {
  'use strict';
  let csrf = null;
  let me = null;
  const A = {};
  window.A = A;

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function inr(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
  function badge(s) { return '<span class="badge ' + esc(String(s || '').toLowerCase()) + '">' + esc(String(s || '-').toUpperCase()) + '</span>'; }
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
      const err = new Error(msg); err.status = r.status; throw err;
    }
    return data;
  }

  function notice(msg, type) {
    el('notice').innerHTML = '<div class="alert ' + esc(type || 'info') + '">' + esc(msg) + '</div>';
    clearTimeout(notice._t);
    notice._t = setTimeout(() => { el('notice').innerHTML = ''; }, 6000);
  }

  function modal(html) {
    el('modal-root').innerHTML = '<div class="modal-bg" onclick="if(event.target===this)A.closeModal()"><div class="modal">' + html + '</div></div>';
  }
  A.closeModal = function () { el('modal-root').innerHTML = ''; };

  function table(headers, rowsHtml, emptyText) {
    if (!rowsHtml) return '<div class="card"><p class="muted">' + esc(emptyText || 'No records found.') + '</p></div>';
    return '<div class="table-wrap"><table><thead><tr>' + headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rowsHtml + '</tbody></table></div>';
  }

  A.go = function (tab) {
    document.querySelectorAll('#admin-nav .nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('#admin-shell > section').forEach(s => s.hidden = (s.id !== 'tab-' + tab));
    const fn = A['load_' + tab];
    if (fn) fn();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  document.querySelectorAll('#admin-nav .nav-btn').forEach(b => {
    b.addEventListener('click', () => A.go(b.dataset.tab));
  });

  function renderGate(msg) {
    el('admin-shell').hidden = true;
    el('admin-nav').hidden = true;
    el('auth-gate').innerHTML = '<div class="hero" style="max-width:480px;margin:40px auto">' +
      '<h2>Admin Login Required</h2>' +
      '<p class="muted">' + esc(msg || 'Sign in with an account that has admin role. All admin APIs check role on the server.') + '</p>' +
      '<label>Admin Email</label><input id="ag-email" type="email" autocomplete="username">' +
      '<label>Password</label><input id="ag-pass" type="password" autocomplete="current-password">' +
      '<button class="btn btn-primary" onclick="A.login()">Login as Admin</button></div>';
    el('admin-auth-box').innerHTML = '';
  }

  A.login = async function () {
    try {
      const d = await api('/api/auth/login', {
        method: 'POST',
        body: { email: el('ag-email').value.trim(), password: el('ag-pass').value }
      });
      me = d.user; csrf = null;
      await init();
    } catch (e) { renderGate(e.message); }
  };

  A.logout = async function () {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
    me = null; csrf = null;
    renderGate('Logged out.');
  };

  /* ---------- Overview ---------- */
  A.load_overview = async function () {
    try {
      const d = await api('/api/admin/overview');
      const o = d.overview;
      el('tab-overview').innerHTML = '<h2>Overview</h2><div class="grid-4 mt">' +
        [
          ['Total Users', o.users], ['Registered Players', o.players], ['Tournaments', o.tournaments],
          ['Active Tournaments', o.active_tournaments], ['Pending Payments', o.pending_payments],
          ['Pending Withdrawals', o.pending_withdrawals], ['Pending Deposits', o.pending_deposits]
        ].map(x => '<div class="card"><div class="stat-val">' + x[1] + '</div><div class="stat-label">' + esc(x[0]) + '</div></div>').join('') + '</div>' +
        '<div class="alert info">Payments are verified manually. Never approve without checking screenshot + bank UTR. All actions are written to Audit Logs.</div>';
    } catch (e) { if (e.status === 401 || e.status === 403) renderGate(); else notice(e.message, 'error'); }
  };

  /* ---------- Players ---------- */
  A.load_players = async function () {
    try {
      const d = await api('/api/admin/users');
      const rows = d.items.map(u => '<tr><td>' + u.id + '</td><td><b>' + esc(u.name) + '</b><br><span class="small muted">' + esc(u.email) + '</span></td><td>' + badge(u.role) + '</td><td>' + esc(u.phone || '-') + '</td><td><code>' + esc(u.ff_uid || '-') + '</code></td><td>' + esc(u.ff_ign || '-') + '</td><td class="small">' + esc(u.created_at) + '</td></tr>').join('');
      el('tab-players').innerHTML = '<h2>Players &amp; Users (' + d.items.length + ')</h2><div class="mt">' + table(['ID', 'User', 'Role', 'Phone', 'FF UID', 'IGN', 'Joined'], rows) + '</div>';
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Tournaments ---------- */
  let allTournaments = [];
  A.load_tournaments = async function () {
    try {
      const d = await api('/api/admin/tournaments');
      allTournaments = d.items;
      const rows = d.items.map(t => '<tr><td>' + t.id + '</td><td><b>' + esc(t.title) + '</b><br><span class="small muted">' + esc(t.mode) + '</span></td><td>' + badge(t.status) + '</td><td>' + inr(t.entry_fee_per_player) + '</td><td>' + inr(t.prize_pool) + '</td><td>' + t.max_slots + '</td><td class="small">' + esc(t.match_time || 'TBD') + '</td><td>' +
        '<button class="btn btn-sm" onclick="A.editTournament(' + t.id + ')">Edit</button></td></tr>').join('');
      el('tab-tournaments').innerHTML = '<div class="row" style="justify-content:space-between"><h2>Tournaments</h2><button class="btn btn-primary" onclick="A.editTournament(null)">+ Create Tournament</button></div><div class="mt">' +
        table(['ID', 'Title', 'Status', 'Fee/person', 'Prize Pool', 'Max Slots', 'Match Time', 'Actions'], rows) + '</div>';
    } catch (e) { notice(e.message, 'error'); }
  };

  A.editTournament = function (id) {
    const t = id ? allTournaments.find(x => x.id === id) : { title: '', mode: 'BR Squad', status: 'draft', entry_fee_per_player: 50, prize_pool: 0, max_slots: 48, room_visible_minutes_before: 10 };
    const modes = ['BR Solo', 'BR Duo', 'BR Squad', 'Clash Squad 4v4'];
    const statuses = ['draft', 'published', 'live', 'completed', 'cancelled'];
    modal('<h3>' + (id ? 'Edit' : 'Create') + ' Tournament</h3>' +
      '<div class="form-grid">' +
      '<div><label>Title</label><input id="tt-title" value="' + esc(t.title) + '"></div>' +
      '<div><label>Mode</label><select id="tt-mode">' + modes.map(m => '<option value="' + m + '" ' + (t.mode === m ? 'selected' : '') + '>' + m + '</option>').join('') + '</select></div>' +
      '<div><label>Status</label><select id="tt-status">' + statuses.map(s => '<option value="' + s + '" ' + (t.status === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select></div>' +
      '<div><label>Entry Fee Per Player (₹)</label><input id="tt-fee" type="number" value="' + (t.entry_fee_per_player || 50) + '"></div>' +
      '<div><label>Prize Pool (₹)</label><input id="tt-prize" type="number" value="' + (t.prize_pool || 0) + '"></div>' +
      '<div><label>Max Slots (teams)</label><input id="tt-slots" type="number" value="' + (t.max_slots || 48) + '"></div>' +
      '<div><label>Match Time (ISO, UTC e.g. 2027-01-14T15:00:00)</label><input id="tt-time" value="' + esc(t.match_time || '') + '" placeholder="YYYY-MM-DDTHH:MM:SS"></div>' +
      '<div><label>Registration Deadline (ISO UTC)</label><input id="tt-dead" value="' + esc(t.registration_deadline || '') + '" placeholder="YYYY-MM-DDTHH:MM:SS"></div>' +
      '<div><label>Room ID</label><input id="tt-rid" value="' + esc(t.room_id || '') + '"></div>' +
      '<div><label>Room Password</label><input id="tt-rpw" value="' + esc(t.room_password || '') + '"></div>' +
      '</div>' +
      '<label>Rules</label><textarea id="tt-rules" rows="2">' + esc(t.rules || '') + '</textarea>' +
      '<p class="muted small">Note: Match Time is compared in server local UTC. Room credentials hidden from players until 10 min before match time and only for approved captains.</p>' +
      '<div class="row"><button class="btn btn-primary" onclick="A.saveTournament(' + (id || 'null') + ')">Save</button><button class="btn" onclick="A.closeModal()">Cancel</button></div>');
  };

  A.saveTournament = async function (id) {
    try {
      const body = {
        title: el('tt-title').value.trim(),
        mode: el('tt-mode').value,
        status: el('tt-status').value,
        entry_fee_per_player: Number(el('tt-fee').value),
        prize_pool: Number(el('tt-prize').value),
        max_slots: Number(el('tt-slots').value),
        match_time: el('tt-time').value.trim() || null,
        registration_deadline: el('tt-dead').value.trim() || null,
        room_id: el('tt-rid').value.trim() || null,
        room_password: el('tt-rpw').value.trim() || null,
        rules: el('tt-rules').value
      };
      if (id) await api('/api/tournaments/' + id, { method: 'PATCH', body });
      else await api('/api/tournaments/', { method: 'POST', body });
      A.closeModal(); notice('Tournament saved.', 'success'); A.load_tournaments();
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Teams ---------- */
  A.load_teams = async function () {
    try {
      const d = await api('/api/admin/teams');
      const rows = d.items.map(t => '<tr><td>' + t.id + '</td><td><b>' + esc(t.name) + '</b> <span class="muted">' + esc(t.tag || '') + '</span><br><span class="small muted">Slot: ' + (t.slot_number || '-') + '</span></td><td class="small">' + esc(t.tournament_title) + '</td><td class="small">' + esc(t.captain_name) + '<br>' + esc(t.captain_email) + '</td><td>' + badge(t.status) + '</td><td><button class="btn btn-sm" onclick="A.teamDetail(' + t.id + ')">View</button></td></tr>').join('');
      el('tab-teams').innerHTML = '<h2>Teams (' + d.items.length + ')</h2><div class="mt">' + table(['ID', 'Team', 'Tournament', 'Captain', 'Status', ''], rows) + '</div>';
    } catch (e) { notice(e.message, 'error'); }
  };

  A.teamDetail = async function (id) {
    try {
      const d = await api('/api/admin/teams/' + id);
      modal('<h3>' + esc(d.team.name) + '</h3>' + badge(d.team.status) +
        '<h4 class="mt">Members</h4>' + table(['Role', 'Name', 'FF UID', 'IGN'], d.members.map(m => '<tr><td>' + esc(m.role) + '</td><td>' + esc(m.player_name) + '</td><td>' + esc(m.ff_uid || '-') + '</td><td>' + esc(m.ff_ign || '-') + '</td></tr>').join('')) +
        '<h4 class="mt">Payments</h4>' + table(['ID', 'UTR', 'Amount', 'Status'], d.payments.map(p => '<tr><td>' + p.id + '</td><td><code>' + esc(p.utr) + '</code></td><td>' + inr(p.amount) + '</td><td>' + badge(p.status) + '</td></tr>').join('')) +
        '<button class="btn mt" onclick="A.closeModal()">Close</button>');
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Payments ---------- */
  A.load_payments = async function () {
    try {
      const d = await api('/api/admin/payments');
      const rows = d.items.map(p => '<tr><td>' + p.id + '</td><td class="small">' + esc(p.user_name) + '<br>' + esc(p.team_name || '') + '<br><span class="muted">' + esc(p.tournament_title) + '</span></td><td><b>' + inr(p.amount) + '</b></td><td><code>' + esc(p.utr) + '</code></td><td><a href="/api/payments/' + p.id + '/screenshot" target="_blank" class="btn btn-sm">Screenshot</a></td><td>' + badge(p.status) + (p.admin_note ? '<br><span class="small muted">' + esc(p.admin_note) + '</span>' : '') + '</td><td>' +
        (p.status === 'pending' ? '<div class="row"><button class="btn btn-sm btn-green" onclick="A.reviewPayment(' + p.id + ',\'approve\')">Approve</button><button class="btn btn-sm btn-red" onclick="A.reviewPayment(' + p.id + ',\'reject\')">Reject</button></div>' : '') + '</td></tr>').join('');
      el('tab-payments').innerHTML = '<h2>UPI Payments (Manual Verification)</h2><p class="muted">Slot is confirmed ONLY after you click Approve. Reject duplicate/fake UTRs. Always verify UTR in bank/UPI app first.</p><div class="mt">' +
        table(['ID', 'Player/Team/Tournament', 'Amount', 'UTR', 'Proof', 'Status', 'Action'], rows, 'No payment submissions yet.') + '</div>';
    } catch (e) { notice(e.message, 'error'); }
  };

  A.reviewPayment = async function (id, action) {
    const note = prompt('Admin note (' + action + ' payment #' + id + '):', action === 'approve' ? 'Verified in UPI app' : '');
    if (note === null) return;
    try {
      await api('/api/payments/admin/' + id + '/review', { method: 'POST', body: { action, note } });
      notice('Payment ' + action + 'd.', 'success');
      A.load_payments();
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Wallet ---------- */
  A.load_wallet = async function () {
    try {
      const [dep, wd] = await Promise.all([api('/api/wallet/admin/deposits'), api('/api/wallet/admin/withdrawals')]);
      const depRows = dep.items.map(x => '<tr><td>' + x.id + '</td><td class="small">' + esc(x.name) + '<br>' + esc(x.email) + '</td><td>' + inr(x.amount) + '</td><td class="small">' + esc(x.meta || '') + '</td><td>' + badge(x.status) + '</td><td>' +
        (x.status === 'pending' ? '<div class="row"><button class="btn btn-sm btn-green" onclick="A.reviewDeposit(' + x.id + ',\'approve\')">Approve</button><button class="btn btn-sm btn-red" onclick="A.reviewDeposit(' + x.id + ',\'reject\')">Reject</button></div>' : '') + '</td></tr>').join('');
      const wdRows = wd.items.map(x => '<tr><td>' + x.id + '</td><td class="small">' + esc(x.name) + '</td><td>' + inr(x.amount) + '</td><td><code>' + esc(x.upi_id) + '</code></td><td>' + badge(x.status) + '</td><td>' +
        (x.status === 'pending' ? '<div class="row"><button class="btn btn-sm btn-green" onclick="A.reviewWithdraw(' + x.id + ',\'approve\')">Paid / Approve</button><button class="btn btn-sm btn-red" onclick="A.reviewWithdraw(' + x.id + ',\'reject\')">Reject</button></div>' : '') + '</td></tr>').join('');
      el('tab-wallet').innerHTML = '<h2>Wallet Administration</h2>' +
        '<h3 class="mt">Deposit Requests</h3><p class="muted">Approve ONLY after verifying UTR/payment receipt.</p><div class="mt">' + table(['ID', 'User', 'Amount', 'Meta/UTR', 'Status', 'Action'], depRows) + '</div>' +
        '<h3 class="mt">Withdrawal Requests</h3><p class="muted">Click “Paid / Approve” only after sending payout to user UPI ID.</p><div class="mt">' + table(['ID', 'User', 'Amount', 'User UPI ID', 'Status', 'Action'], wdRows) + '</div>';
    } catch (e) { notice(e.message, 'error'); }
  };

  A.reviewDeposit = async function (id, action) {
    const note = prompt('Note for deposit #' + id + ':', '');
    if (note === null) return;
    try { await api('/api/wallet/admin/deposits/' + id + '/review', { method: 'POST', body: { action, note } }); notice('Deposit updated.', 'success'); A.load_wallet(); }
    catch (e) { notice(e.message, 'error'); }
  };

  A.reviewWithdraw = async function (id, action) {
    const note = prompt('Note for withdrawal #' + id + ':', '');
    if (note === null) return;
    try { await api('/api/wallet/admin/withdrawals/' + id + '/review', { method: 'POST', body: { action, note } }); notice('Withdrawal updated.', 'success'); A.load_wallet(); }
    catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Membership ---------- */
  A.load_membership = async function () {
    try {
      const [p, list] = await Promise.all([api('/api/membership/admin/plans'), api('/api/membership/admin/list')]);
      const pRows = p.items.map(pl => '<tr><td><b>' + esc(pl.code) + '</b></td><td>' + esc(pl.name) + '</td><td><input type="number" id="mp-price-' + esc(pl.code) + '" value="' + pl.price + '" style="width:110px;margin:0"></td><td><input type="number" id="mp-days-' + esc(pl.code) + '" value="' + pl.duration_days + '" style="width:80px;margin:0"></td><td><button class="btn btn-sm btn-primary" onclick="A.savePlan(\'' + esc(pl.code) + '\')">Update</button></td></tr>').join('');
      const mRows = list.items.map(m => '<tr><td>' + m.id + '</td><td class="small">' + esc(m.user_name) + '<br>' + esc(m.user_email) + '</td><td>' + esc(m.plan_code) + '</td><td>' + inr(m.price) + '</td><td>' + badge(m.status) + '</td><td class="small">' + esc(m.expires_at || '-') + '</td><td>' +
        (m.status === 'pending' ? '<div class="row"><button class="btn btn-sm btn-green" onclick="A.reviewMembership(' + m.id + ',\'approve\')">Approve</button><button class="btn btn-sm btn-red" onclick="A.reviewMembership(' + m.id + ',\'reject\')">Reject</button></div>' : '') + '</td></tr>').join('');
      el('tab-membership').innerHTML = '<h2>Membership</h2>' +
        '<h3 class="mt">Plans (changes affect new requests)</h3>' + table(['Code', 'Name', 'Price ₹', 'Days', ''], pRows) +
        '<h3 class="mt">Membership Requests</h3>' + table(['ID', 'User', 'Plan', 'Price', 'Status', 'Expiry', 'Action'], mRows);
    } catch (e) { notice(e.message, 'error'); }
  };

  A.savePlan = async function (code) {
    try {
      await api('/api/membership/admin/plans/' + encodeURIComponent(code), {
        method: 'PATCH',
        body: { price: Number(el('mp-price-' + code).value), duration_days: Number(el('mp-days-' + code).value) }
      });
      notice('Plan updated (applies to future requests).', 'success');
    } catch (e) { notice(e.message, 'error'); }
  };

  A.reviewMembership = async function (id, action) {
    try { await api('/api/membership/admin/' + id + '/review', { method: 'POST', body: { action } }); notice('Membership ' + action + 'd.', 'success'); A.load_membership(); }
    catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Live ---------- */
  A.load_live = async function () {
    try {
      const d = await api('/api/admin/streams');
      const rows = d.items.map(s => '<tr><td>' + s.id + '</td><td><b>' + esc(s.title) + '</b><br><span class="small muted">' + esc(s.youtube_url) + '</span></td><td>' + (s.is_live ? '<span class="badge live">LIVE</span>' : '<span class="badge">UPCOMING</span>') + '</td><td>' + (s.restricted_elite_pro ? '<span class="badge pending">ELITE PRO</span>' : 'Public') + '</td><td><div class="row">' +
        '<button class="btn btn-sm" onclick="A.toggleStream(' + s.id + ')">Toggle Live</button>' +
        '<button class="btn btn-sm" onclick="A.toggleRestrict(' + s.id + ')">Toggle Pro Lock</button>' +
        '<button class="btn btn-sm btn-red" onclick="A.deleteStream(' + s.id + ')">Delete</button></div></td></tr>').join('');
      el('tab-live').innerHTML = '<h2>Live Streaming (YouTube Live Embeds)</h2>' +
        '<div class="card mt"><h3>Add Stream</h3><div class="form-grid">' +
        '<div><label>Title</label><input id="st-title"></div>' +
        '<div><label>YouTube Live URL or Video ID</label><input id="st-url" placeholder="https://www.youtube.com/watch?v=..."></div></div>' +
        '<div class="row"><label class="row"><input type="checkbox" id="st-live" style="width:auto;margin:0"> Currently Live</label>' +
        '<label class="row"><input type="checkbox" id="st-pro" style="width:auto;margin:0"> Restrict to ELITE PRO</label></div>' +
        '<button class="btn btn-primary mt" onclick="A.addStream()">Add Stream</button></div>' +
        '<div class="mt">' + table(['ID', 'Stream', 'Status', 'Access', 'Actions'], rows) + '</div>';
      A._streams = d.items;
    } catch (e) { notice(e.message, 'error'); }
  };

  A.addStream = async function () {
    try {
      await api('/api/admin/streams', {
        method: 'POST',
        body: { title: el('st-title').value.trim(), youtube_url: el('st-url').value.trim(), is_live: el('st-live').checked, restricted_elite_pro: el('st-pro').checked }
      });
      notice('Stream added.', 'success'); A.load_live();
    } catch (e) { notice(e.message, 'error'); }
  };

  A.toggleStream = async function (id) {
    const s = A._streams.find(x => x.id === id);
    try { await api('/api/admin/streams/' + id, { method: 'PATCH', body: { is_live: !s.is_live } }); A.load_live(); }
    catch (e) { notice(e.message, 'error'); }
  };
  A.toggleRestrict = async function (id) {
    const s = A._streams.find(x => x.id === id);
    try { await api('/api/admin/streams/' + id, { method: 'PATCH', body: { restricted_elite_pro: !s.restricted_elite_pro } }); A.load_live(); }
    catch (e) { notice(e.message, 'error'); }
  };
  A.deleteStream = async function (id) {
    if (!confirm('Delete this stream?')) return;
    try { await api('/api/admin/streams/' + id, { method: 'DELETE' }); notice('Stream deleted.', 'success'); A.load_live(); }
    catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Content (announcements, banners, social links) ---------- */
  A.load_content = async function () {
    try {
      const d = await api('/api/site-content');
      A._banners = d.banners || [];
      const aRows = d.announcements.map(a => '<tr><td>' + esc(a.title) + (a.is_live ? ' <span class="badge live">LIVE</span>' : '') + '</td><td class="small">' + esc(a.body) + '</td><td><button class="btn btn-sm btn-red" onclick="A.deleteAnn(' + a.id + ')">Delete</button></td></tr>').join('');
      const sl = d.social_links || {};
      el('tab-content').innerHTML = '<h2>Announcements, Banners &amp; Social Links</h2>' +
        '<div class="grid mt"><div class="card"><h3>New Announcement</h3>' +
        '<label>Title</label><input id="an-title"><label>Body</label><textarea id="an-body" rows="2"></textarea>' +
        '<label class="row"><input type="checkbox" id="an-live" style="width:auto;margin:0"> Live badge</label>' +
        '<button class="btn btn-primary" onclick="A.addAnn()">Publish</button></div>' +
        '<div class="card"><h3>Banners (JSON list)</h3><p class="muted small">Each item: {"title": "...", "text": "..."}</p>' +
        '<textarea id="bn-json" rows="4">' + esc(JSON.stringify(A._banners, null, 2)) + '</textarea>' +
        '<button class="btn btn-primary" onclick="A.saveBanners()">Save Banners</button></div></div>' +
        '<h3 class="mt">Published Announcements</h3>' + table(['Title', 'Body', ''], aRows) +
        '<div class="card mt"><h3>Social Links</h3><div class="form-grid">' +
        ['instagram', 'youtube', 'discord', 'telegram'].map(k => '<div><label>' + k.toUpperCase() + ' URL</label><input id="sl-' + k + '" value="' + esc(sl[k] || '') + '"></div>').join('') +
        '</div><button class="btn btn-primary" onclick="A.saveSocial()">Save Social Links</button></div>';
    } catch (e) { notice(e.message, 'error'); }
  };

  A.addAnn = async function () {
    try {
      await api('/api/admin/announcements', { method: 'POST', body: { title: el('an-title').value.trim(), body: el('an-body').value.trim(), is_live: el('an-live').checked } });
      notice('Announcement published.', 'success'); A.load_content();
    } catch (e) { notice(e.message, 'error'); }
  };
  A.deleteAnn = async function (id) {
    try { await api('/api/admin/announcements/' + id, { method: 'DELETE' }); A.load_content(); } catch (e) { notice(e.message, 'error'); }
  };
  A.saveBanners = async function () {
    try {
      const val = JSON.parse(el('bn-json').value);
      await api('/api/admin/settings', { method: 'POST', body: { banners: val } });
      notice('Banners saved.', 'success');
    } catch (e) { notice('Invalid JSON or save error: ' + e.message, 'error'); }
  };
  A.saveSocial = async function () {
    try {
      const body = { social_links: { instagram: el('sl-instagram').value.trim(), youtube: el('sl-youtube').value.trim(), discord: el('sl-discord').value.trim(), telegram: el('sl-telegram').value.trim() } };
      await api('/api/admin/settings', { method: 'POST', body });
      notice('Social links saved.', 'success');
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Prizes / Results ---------- */
  A.load_prizes = async function () {
    try {
      const t = await api('/api/admin/tournaments');
      A._t = t.items;
      const opts = t.items.map(x => '<option value="' + x.id + '">' + esc(x.title) + ' (' + esc(x.status) + ')</option>').join('');
      el('tab-prizes').innerHTML = '<h2>Prize Management &amp; Results</h2>' +
        '<div class="alert info">Results declare final standings and credit prizes to team captains\' winning balances. Prizes are paid ONLY when you explicitly enter amounts and submit (admin authorization).</div>' +
        '<div class="card"><label>Select Tournament</label><select id="pr-tid" onchange="A.renderResultRows()">' + opts + '</select>' +
        '<div id="pr-rows"></div>' +
        '<button class="btn btn-primary mt" onclick="A.submitResults()">Declare Results &amp; Credit Prizes</button></div>';
      A.load_teams_cache = (await api('/api/admin/teams')).items;
      A.renderResultRows();
    } catch (e) { notice(e.message, 'error'); }
  };

  A.renderResultRows = function () {
    const tid = Number(el('pr-tid').value);
    const teams = (A.load_teams_cache || []).filter(x => x.tournament_id === tid);
    const box = el('pr-rows');
    if (!teams.length) { box.innerHTML = '<p class="muted mt">No teams in this tournament.</p>'; return; }
    box.innerHTML = teams.map((tm, idx) =>
      '<div class="card mt" style="padding:12px"><b>' + esc(tm.name) + '</b> (ID ' + tm.id + ')' +
      '<input type="hidden" class="pr-team" value="' + tm.id + '">' +
      '<div class="form-grid mt">' +
      '<div><label>Rank</label><input type="number" class="pr-rank" value="' + (idx + 1) + '"></div>' +
      '<div><label>Kills</label><input type="number" class="pr-kills" value="0"></div>' +
      '<div><label>Placement Points</label><input type="number" class="pr-pp" value="0"></div>' +
      '<div><label>Kill Points</label><input type="number" class="pr-kp" value="0"></div>' +
      '<div><label>Prize Amount ₹</label><input type="number" class="pr-prize" value="0"></div>' +
      '</div></div>'
    ).join('');
  };

  A.submitResults = async function () {
    if (!confirm('Declare these results and credit specified prize amounts?')) return;
    try {
      const teams = Array.from(document.querySelectorAll('.pr-team')).map(e => e.value);
      const ranks = Array.from(document.querySelectorAll('.pr-rank')).map(e => Number(e.value));
      const kills = Array.from(document.querySelectorAll('.pr-kills')).map(e => Number(e.value));
      const pp = Array.from(document.querySelectorAll('.pr-pp')).map(e => Number(e.value));
      const kp = Array.from(document.querySelectorAll('.pr-kp')).map(e => Number(e.value));
      const prizes = Array.from(document.querySelectorAll('.pr-prize')).map(e => Number(e.value));
      const results = teams.map((t, i) => ({ team_id: Number(t), rank: ranks[i], kills: kills[i], placement_points: pp[i], kill_points: kp[i], total_points: pp[i] + kp[i], prize_amount: prizes[i] }));
      const tid = Number(el('pr-tid').value);
      const d = await api('/api/admin/results', { method: 'POST', body: { tournament_id: tid, results } });
      notice(d.message || 'Results saved.', 'success');
    } catch (e) { notice(e.message, 'error'); }
  };

  /* ---------- Audit ---------- */
  A.load_audit = async function () {
    try {
      const d = await api('/api/admin/audit-logs');
      const rows = d.items.map(a => '<tr><td>' + a.id + '</td><td class="small">' + esc(a.created_at) + '</td><td class="small">' + esc(a.actor_email || a.actor_user_id || 'system') + '</td><td><code>' + esc(a.action) + '</code></td><td class="small">' + esc(a.entity_type || '') + '#' + esc(a.entity_id || '') + '</td><td class="small">' + esc(a.details || '') + '</td></tr>').join('');
      el('tab-audit').innerHTML = '<h2>Audit Logs (latest ' + d.items.length + ')</h2><div class="mt">' + table(['ID', 'Time', 'Actor', 'Action', 'Entity', 'Details'], rows) + '</div>';
    } catch (e) { notice(e.message, 'error'); }
  };

  async function init() {
    try {
      const m = await api('/api/auth/me');
      if (!m.authenticated || m.user.role !== 'admin') { renderGate(); return; }
      me = m.user;
      el('auth-gate').innerHTML = '';
      el('admin-shell').hidden = false;
      el('admin-nav').hidden = false;
      el('admin-auth-box').innerHTML = '<span class="badge ok">' + esc(me.email) + '</span><button class="btn btn-sm" onclick="A.logout()">Logout</button>';
      A.go('overview');
    } catch (e) {
      renderGate(e.message);
    }
  }

  init();
})();
