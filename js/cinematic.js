/* ==========================================================================
   ClutchZone 2026 — Cinematic UI Enhancer + Live Server Pulse (Option B)
   Additive progressive enhancement:
   - Never modifies js/app.js state or localStorage keys.
   - Never fabricates stats, leaderboard rows, announcements or payments.
   - Works on file:// and GitHub Pages (no external network dependencies).
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var reduceMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var finePointerMq = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;

  function motionAllowed() { return !(reduceMq && reduceMq.matches); }
  function finePointer() { return !!(finePointerMq && finePointerMq.matches); }
  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  function currentLang() {
    return root.getAttribute('lang') === 'en' ? 'en' : 'hi';
  }

  /* ------------------- Bilingual strings for additive UI only ------------------- */
  var STR = {
    hi: {
      eyebrow: 'LIVE SERVER FEED // डेटाबेस से सीधा',
      title: 'लाइव प्लेटफ़ॉर्म पल्स',
      sub: 'यह सेक्शन सीधे ClutchZone सर्वर डेटाबेस से जुड़ता है। सर्वर उपलब्ध न होने पर यहाँ कोई काल्पनिक आँकड़ा या नकली रैंकिंग नहीं दिखाई जाती।',
      retry: 'कनेक्शन जाँचें',
      checkingBtn: 'जाँच हो रही है…',
      statusOffline: 'स्टैटिक / लोकल डेमो मोड',
      statusLive: 'लाइव सर्वर कनेक्टेड',
      statusChecking: 'सर्वर कनेक्शन जाँच जारी…',
      offTitle: 'लाइव सर्वर अभी कनेक्ट नहीं है',
      offText: 'ऊपर दिया गया ब्रैकेट, वॉलेट, रूम ID और रजिस्ट्रेशन आपके ब्राउज़र के लोकल डेमो डेटा (localStorage) पर चलते हैं। Flask सर्वर चालू होने पर यहाँ डेटाबेस के असली पंजीकृत खिलाड़ी, सर्वर टूर्नामेंट, आधिकारिक मैच परिणामों की लीडरबोर्ड और घोषणाएँ दिखाई देंगी।',
      openApp: 'प्लेयर प्लेटफ़ॉर्म खोलें',
      ctaPlayer: 'असली अकाउंट / प्लेयर प्लेटफ़ॉर्म',
      tournamentsTitle: 'सर्वर टूर्नामेंट',
      lbTitle: 'सर्वर लीडरबोर्ड (शीर्ष 5)',
      annTitle: 'आधिकारिक घोषणाएँ',
      commTitle: 'कम्युनिटी और आधिकारिक लिंक',
      commDesc: 'एडमिन द्वारा सेट किए गए आधिकारिक सोशल मीडिया लिंक और असली प्लेयर प्लेटफ़ॉर्म।',
      statPlayers: 'पंजीकृत खिलाड़ी',
      statActiveT: 'सक्रिय टूर्नामेंट',
      statCompletedT: 'पूर्ण टूर्नामेंट',
      statPrizeDist: 'वितरित इनाम (₹)',
      statRealDb: 'सर्वर डेटाबेस रिकॉर्ड',
      emptyTournaments: 'सर्वर पर अभी कोई टूर्नामेंट प्रकाशित (published/live/completed) नहीं किया गया है। नया टूर्नामेंट प्रकाशित होते ही यहाँ दिखेगा।',
      emptyLb: 'अभी कोई आधिकारिक मैच परिणाम दर्ज नहीं हुआ है — इसलिए लीडरबोर्ड खाली है। परिणाम admin द्वारा सबमिट होने पर यहाँ दिखेगा।',
      emptyAnn: 'सर्वर पर अभी कोई आधिकारिक घोषणा नहीं है।',
      emptySocials: 'एडमिन ने अभी कोई सोशल मीडिया लिंक सेट नहीं किया है।',
      loadErr: 'इस हिस्से का डेटा सर्वर से लोड नहीं हो सका। बाद में पुनः प्रयास करें।',
      fee: 'एंट्री/खिलाड़ी',
      pool: 'प्राइज़ पूल',
      slots: 'टीमें',
      matchAt: 'मैच समय',
      perPlayer: '/ खिलाड़ी',
      pts: 'PTS',
      kills: 'किल',
      booyah: 'Booyah',
      liveAnn: 'नई घोषणा',
      backTop: 'ऊपर वापस जाएं',
      st: { published: 'पंजीकरण खुला', live: 'लाइव', completed: 'पूर्ण' }
    },
    en: {
      eyebrow: 'LIVE SERVER FEED // STRAIGHT FROM DATABASE',
      title: 'Live Platform Pulse',
      sub: 'This block connects directly to the ClutchZone server database. When the server is offline, no made-up stats or fake rankings are shown here.',
      retry: 'Check Connection',
      checkingBtn: 'Checking…',
      statusOffline: 'Static / Local Demo Mode',
      statusLive: 'Live Server Connected',
      statusChecking: 'Checking server connection…',
      offTitle: 'Live backend server is not connected',
      offText: 'The bracket, wallet, room ID and registration features above run on your browser’s local demo data (localStorage). Once the Flask backend is reachable, this block shows real registered players, server tournaments, official match-result leaderboards and announcements from the database.',
      openApp: 'Open Player Platform',
      ctaPlayer: 'Real Account / Player Platform',
      tournamentsTitle: 'Server Tournaments',
      lbTitle: 'Server Leaderboard (Top 5)',
      annTitle: 'Official Announcements',
      commTitle: 'Community & Official Links',
      commDesc: 'Official social links configured by admin, plus the real account platform.',
      statPlayers: 'Registered Players',
      statActiveT: 'Active Tournaments',
      statCompletedT: 'Completed Tournaments',
      statPrizeDist: 'Prize Distributed',
      statRealDb: 'Database record',
      emptyTournaments: 'No tournaments have been published on the server yet (published / live / completed). Newly published tournaments will appear here.',
      emptyLb: 'No official match results have been recorded yet — so the leaderboard is genuinely empty. It populates only after admin submits results.',
      emptyAnn: 'There are no official announcements on the server yet.',
      emptySocials: 'Admin has not configured social media links yet.',
      loadErr: 'Could not load data for this panel from the server. Please retry shortly.',
      fee: 'Entry/player',
      pool: 'Prize pool',
      slots: 'Teams',
      matchAt: 'Match time',
      perPlayer: '/ player',
      pts: 'PTS',
      kills: 'kills',
      booyah: 'Booyah',
      liveAnn: 'ANNOUNCEMENT',
      backTop: 'Back to top',
      st: { published: 'Open', live: 'Live', completed: 'Completed' }
    }
  };

  function t(key) { return STR[currentLang()][key] || STR.en[key] || key; }

  /* ------------------- Backend base & safe network helpers ------------------- */
  var metaEl = doc.querySelector('meta[name="cz-backend-url"]');
  var configuredBase = (window.CZ_BACKEND_URL || (metaEl && metaEl.getAttribute('content')) || '').replace(/\/+$/, '');

  function fetchJson(path, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var url = (configuredBase || '') + path;
      var ctrl = 'AbortController' in window ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (ctrl) ctrl.abort();
        reject(new Error('timeout'));
      }, timeoutMs || 3500);
      var opts = { method: 'GET', credentials: 'omit', headers: { 'Accept': 'application/json' } };
      if (ctrl) opts.signal = ctrl.signal;
      fetch(url, opts).then(function (r) {
        clearTimeout(timer);
        if (!r.ok) { reject(new Error('HTTP ' + r.status)); return; }
        return r.json();
      }).then(function (json) {
        if (json !== undefined) resolve(json);
      }).catch(function (err) {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  function fmtInt(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';
    try { return Math.round(n).toLocaleString('en-IN'); } catch (e) { return String(Math.round(n)); }
  }
  function fmtINR(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';
    return '₹' + fmtInt(n);
  }
  function fmtDateIST(isoStr) {
    if (!isoStr) return '';
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr).slice(0, 16);
    try {
      return d.toLocaleString(currentLang() === 'hi' ? 'hi-IN' : 'en-IN', {
        timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
      }) + ' IST';
    } catch (e) {
      return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    }
  }
  function safeHttpUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      var u = new URL(raw.trim());
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
      return u.href;
    } catch (e) { return null; }
  }

  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  /* ------------------- Live Platform Pulse Controller ------------------- */
  var lastPayload = null;
  var loadSeq = 0;

  function setText(id, txt) { var n = doc.getElementById(id); if (n) n.textContent = txt; }

  function updateAppLinks(isLive) {
    var appHref = (configuredBase || '') + '/app';
    var crossOrigin = !!configuredBase && configuredBase !== window.location.origin;
    ['lp-open-app', 'lp-cta-player'].forEach(function (id) {
      var a = doc.getElementById(id);
      if (!a) return;
      a.setAttribute('href', appHref);
      if (crossOrigin) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
      else { a.removeAttribute('target'); a.removeAttribute('rel'); }
    });
    var openBtn = doc.getElementById('lp-open-app');
    if (openBtn) openBtn.hidden = !isLive;
  }

  function applyStaticStrings() {
    var map = {
      'lp-eyebrow': 'eyebrow', 'lp-title': 'title', 'lp-sub': 'sub',
      'lp-offline-title': 'offTitle', 'lp-offline-text': 'offText',
      'lp-open-app': 'openApp', 'lp-cta-player': 'ctaPlayer',
      'lp-tournaments-title': 'tournamentsTitle', 'lp-lb-title': 'lbTitle',
      'lp-ann-title': 'annTitle', 'lp-comm-title': 'commTitle', 'lp-comm-desc': 'commDesc'
    };
    Object.keys(map).forEach(function (id) { setText(id, t(map[id])); });

    var retryBtn = doc.getElementById('lp-retry-btn');
    var shell = doc.getElementById('lp-shell');
    var state = shell ? shell.getAttribute('data-state') : 'offline';
    if (retryBtn) retryBtn.textContent = state === 'loading' ? t('checkingBtn') : t('retry');
    var stTxt = state === 'live' ? t('statusLive') : (state === 'loading' ? t('statusChecking') : t('statusOffline'));
    setText('lp-status-text', stTxt);

    var backTop = doc.getElementById('cz-backtop');
    if (backTop) backTop.setAttribute('aria-label', t('backTop'));
  }

  function setStatus(state) {
    var shell = doc.getElementById('lp-shell');
    var pill = doc.getElementById('lp-status-pill');
    if (shell) shell.setAttribute('data-state', state);
    if (pill) {
      pill.classList.toggle('is-live', state === 'live');
      pill.classList.toggle('is-loading', state === 'loading');
    }
    applyStaticStrings();
  }

  function renderEmpty(container, msgKey) {
    container.innerHTML = '';
    container.appendChild(el('div', 'lp-empty', t(msgKey)));
  }

  function renderPayload(p) {
    lastPayload = p;
    var offNote = doc.getElementById('lp-offline-note');
    var liveWrap = doc.getElementById('lp-live-wrap');
    if (offNote) offNote.hidden = true;
    if (liveWrap) liveWrap.hidden = false;
    updateAppLinks(true);
    setStatus('live');

    // 1. Real DB stats
    var statsGrid = doc.getElementById('lp-stats-grid');
    if (statsGrid) {
      statsGrid.innerHTML = '';
      var st = p.stats && p.stats.ok && p.stats.stats;
      if (st) {
        var cards = [
          { v: fmtInt(st.registered_players), l: t('statPlayers'), cls: '' },
          { v: fmtInt(st.active_tournaments), l: t('statActiveT'), cls: '' },
          { v: fmtInt(st.completed_tournaments), l: t('statCompletedT'), cls: '' },
          { v: fmtINR(st.prize_money_distributed), l: t('statPrizeDist'), cls: ' gold' }
        ];
        cards.forEach(function (c) {
          var box = el('div', 'lp-stat');
          box.appendChild(el('div', 'lp-stat-val' + c.cls, c.v));
          box.appendChild(el('span', 'lp-stat-lbl', c.l));
          box.appendChild(el('span', 'lp-stat-sub', t('statRealDb')));
          statsGrid.appendChild(box);
        });
      } else {
        statsGrid.style.gridTemplateColumns = '1fr';
        renderEmpty(statsGrid, 'loadErr');
      }
    }

    // 2. Real server tournaments
    var tWrap = doc.getElementById('lp-tournaments');
    if (tWrap) {
      tWrap.innerHTML = '';
      var tItems = p.tournaments && p.tournaments.ok && Array.isArray(p.tournaments.items) ? p.tournaments.items : null;
      if (!tItems) { renderEmpty(tWrap, 'loadErr'); }
      else if (!tItems.length) { renderEmpty(tWrap, 'emptyTournaments'); }
      else {
        tItems.slice(0, 6).forEach(function (item) {
          var row = el('div', 'lp-t-item');
          var top = el('div', 'lp-t-top');
          top.appendChild(el('span', 'lp-t-name', item.title || '—'));
          var stCode = String(item.status || '');
          var badgeCls = 'lp-badge' + (stCode === 'live' ? ' st-live' : (stCode === 'completed' ? ' st-completed' : ''));
          top.appendChild(el('span', badgeCls, t('st')[stCode] || stCode));
          row.appendChild(top);

          var meta = el('div', 'lp-t-meta');
          if (item.mode) {
            var m = el('span'); m.textContent = String(item.mode); meta.appendChild(m);
          }
          if (typeof item.entry_fee_per_player === 'number') {
            var f = el('span');
            f.textContent = t('fee') + ': ';
            var fs = el('strong', null, fmtINR(item.entry_fee_per_player));
            f.appendChild(fs); meta.appendChild(f);
          }
          if (typeof item.prize_pool === 'number') {
            var pr = el('span');
            pr.textContent = t('pool') + ': ';
            pr.appendChild(el('strong', null, fmtINR(item.prize_pool)));
            meta.appendChild(pr);
          }
          var slots = el('span');
          slots.textContent = t('slots') + ': ';
          slots.appendChild(el('strong', null, fmtInt(Number(item.registered_teams)) + ' / ' + fmtInt(Number(item.max_slots))));
          meta.appendChild(slots);
          if (item.match_time) {
            var mt = el('span');
            mt.textContent = fmtDateIST(item.match_time);
            meta.appendChild(mt);
          }
          row.appendChild(meta);
          tWrap.appendChild(row);
        });
      }
    }

    // 3. Real leaderboard from match_results
    var lbWrap = doc.getElementById('lp-leaderboard');
    if (lbWrap) {
      lbWrap.innerHTML = '';
      var lbItems = p.leaderboard && p.leaderboard.ok && Array.isArray(p.leaderboard.items) ? p.leaderboard.items : null;
      if (!lbItems) { renderEmpty(lbWrap, 'loadErr'); }
      else if (!lbItems.length) { renderEmpty(lbWrap, 'emptyLb'); }
      else {
        lbItems.slice(0, 5).forEach(function (it, idx) {
          var row = el('div', 'lp-lb-row');
          row.appendChild(el('div', 'lp-lb-rank', String(idx + 1)));
          var mid = el('div', 'lp-lb-team');
          mid.appendChild(el('div', 'lp-lb-name', (it.tag ? '[' + it.tag + '] ' : '') + (it.team_name || '')));
          mid.appendChild(el('div', 'lp-lb-sub', fmtInt(Number(it.kills)) + ' ' + t('kills') + ' • ' + fmtInt(Number(it.wins)) + ' ' + t('booyah')));
          row.appendChild(mid);
          var right = el('div', 'lp-lb-pts');
          right.appendChild(el('strong', null, fmtInt(Number(it.points))));
          right.appendChild(el('span', null, t('pts')));
          row.appendChild(right);
          lbWrap.appendChild(row);
        });
      }
    }

    // 4. Real announcements + admin social links
    var annWrap = doc.getElementById('lp-announcements');
    if (annWrap) {
      annWrap.innerHTML = '';
      var anns = p.content && p.content.ok && Array.isArray(p.content.announcements) ? p.content.announcements : null;
      if (!anns) { renderEmpty(annWrap, 'loadErr'); }
      else if (!anns.length) { renderEmpty(annWrap, 'emptyAnn'); }
      else {
        anns.slice(0, 4).forEach(function (a) {
          var box = el('div', 'lp-ann' + (a.is_live ? ' is-live' : ''));
          var head = el('div', 'lp-ann-head');
          head.appendChild(el('span', 'lp-ann-title', a.title || ''));
          if (a.is_live) head.appendChild(el('span', 'lp-badge st-live', t('liveAnn')));
          box.appendChild(head);
          if (a.created_at) box.appendChild(el('div', 'lp-ann-date', fmtDateIST(a.created_at)));
          box.appendChild(el('p', 'lp-ann-body', a.body || ''));
          annWrap.appendChild(box);
        });
      }
    }

    var socWrap = doc.getElementById('lp-socials');
    if (socWrap) {
      socWrap.innerHTML = '';
      var sl = p.content && p.content.social_links && typeof p.content.social_links === 'object' ? p.content.social_links : {};
      var labels = { instagram: 'Instagram', youtube: 'YouTube', discord: 'Discord', telegram: 'Telegram' };
      var count = 0;
      Object.keys(labels).forEach(function (k) {
        var href = safeHttpUrl(sl[k]);
        if (!href) return;
        count++;
        var a = el('a', 'lp-social-link', labels[k] + ' ↗');
        a.setAttribute('href', href);
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
        socWrap.appendChild(a);
      });
      if (!count) socWrap.appendChild(el('p', 'lp-muted', t('emptySocials')));
    }
  }

  function renderOffline() {
    lastPayload = null;
    var offNote = doc.getElementById('lp-offline-note');
    var liveWrap = doc.getElementById('lp-live-wrap');
    if (offNote) offNote.hidden = false;
    if (liveWrap) liveWrap.hidden = true;
    updateAppLinks(false);
    setStatus('offline');
  }

  function loadLiveFeed() {
    var seq = ++loadSeq;
    // On file:// without explicit HTTP(S) backend URL, never attempt a bogus relative fetch.
    if (window.location.protocol === 'file:' && !/^https?:\/\//i.test(configuredBase)) {
      renderOffline();
      return Promise.resolve(false);
    }

    setStatus('loading');
    return fetchJson('/health', 1800).then(function (h) {
      if (seq !== loadSeq) return false;
      if (!h || h.ok !== true) { renderOffline(); return false; }

      return Promise.allSettled([
        fetchJson('/api/stats', 4000),
        fetchJson('/api/tournaments/', 4000),
        fetchJson('/api/leaderboard?period=all&sort=points', 4000),
        fetchJson('/api/site-content', 4000)
      ]).then(function (res) {
        if (seq !== loadSeq) return false;
        function val(r) { return r.status === 'fulfilled' ? r.value : null; }
        renderPayload({
          stats: val(res[0]),
          tournaments: val(res[1]),
          leaderboard: val(res[2]),
          content: val(res[3])
        });
        return true;
      });
    }).catch(function () {
      if (seq === loadSeq) renderOffline();
      return false;
    });
  }

  function initLivePulse() {
    var shell = doc.getElementById('lp-shell');
    if (!shell) return;
    applyStaticStrings();
    renderOffline(); // honest baseline immediately, then upgrade if /health responds ok:true

    var retryBtn = doc.getElementById('lp-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', function () { loadLiveFeed(); });
    window.addEventListener('online', function () { loadLiveFeed(); });

    loadLiveFeed();

    var lastLang = currentLang();
    var mo = new MutationObserver(function (muts) {
      var langChanged = false;
      muts.forEach(function (m) { if (m.attributeName === 'lang') langChanged = true; });
      if (langChanged && currentLang() !== lastLang) {
        lastLang = currentLang();
        applyStaticStrings();
        var shellNow = doc.getElementById('lp-shell');
        if (shellNow && shellNow.getAttribute('data-state') === 'live' && lastPayload) renderPayload(lastPayload);
      }
    });
    mo.observe(root, { attributes: true, attributeFilter: ['lang'] });
  }

  /* ------------------- Header Elevation + Back-to-Top ------------------- */
  function initScrollChrome() {
    var header = doc.getElementById('site-header');
    var backTop = doc.createElement('button');
    backTop.type = 'button';
    backTop.className = 'cz-backtop';
    backTop.id = 'cz-backtop';
    backTop.setAttribute('aria-label', t('backTop'));
    backTop.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(180deg)"><use href="#i-chevron-down"></use></svg>';
    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: motionAllowed() ? 'smooth' : 'auto' });
    });
    doc.body.appendChild(backTop);

    var ticking = false;
    function update() {
      ticking = false;
      var y = window.pageYOffset || root.scrollTop || 0;
      if (header) header.classList.toggle('is-scrolled', y > 24);
      backTop.classList.toggle('is-visible', y > 640);
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  /* ------------------- Scroll Reveal (JS-gated, reduced-motion safe) ------------------- */
  var REVEAL_SEL = [
    '.section-head', '.hub-card', '.map-pool-head', '.map-detail', '.broadcast-desk',
    '.room-panel', '.lp-shell', '.form-card', '.checkout-card', '.panel-card',
    '.balance-card', '.prize-section', '.rules-section', '.venue-card',
    '.standings-layout', '.bracket-meta-strip', '.map-card'
  ].join(',');
  var revealObserver = null;

  function tagRevealCandidates() {
    if (!revealObserver) return;
    $$(REVEAL_SEL, doc.getElementById('main') || doc).forEach(function (node) {
      if (node.getAttribute('data-cz-rev')) return;
      node.setAttribute('data-cz-rev', '1');
      node.classList.add('cz-reveal');
      // Subtle sibling stagger without slowing down interaction
      var parent = node.parentNode;
      if (parent && parent.children) {
        var idx = Array.prototype.indexOf.call(parent.children, node);
        if (idx > 0 && idx < 6) node.style.setProperty('--reveal-delay', (idx * 55) + 'ms');
      }
      revealObserver.observe(node);
    });
  }

  function initReveal() {
    if ('IntersectionObserver' in window) {
      revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.06, rootMargin: '0px 0px -24px 0px' });
    }

    function syncMotionMode() {
      if (!revealObserver || !motionAllowed()) {
        root.classList.remove('cz-motion-ok');
        $$('.cz-reveal').forEach(function (n) { n.classList.add('is-revealed'); });
        return;
      }
      root.classList.add('cz-motion-ok');
      tagRevealCandidates();
    }

    syncMotionMode();

    // Re-scan after app.js re-renders dynamic lists or switches routes
    var main = doc.getElementById('main');
    if (main && revealObserver && 'MutationObserver' in window) {
      var scheduled = false;
      var mo = new MutationObserver(function () {
        if (scheduled || !revealObserver || !motionAllowed()) return;
        scheduled = true;
        window.requestAnimationFrame(function () { scheduled = false; tagRevealCandidates(); });
      });
      mo.observe(main, { childList: true, subtree: true });
    }

    if (reduceMq && reduceMq.addEventListener) {
      reduceMq.addEventListener('change', syncMotionMode);
    }
  }

  /* ------------------- Pointer Spotlight & Hero Parallax (desktop only) ------------------- */
  var spotRaf = null;
  var lastSpotEvt = null;

  function onSpotMove(e) {
    lastSpotEvt = e;
    if (spotRaf) return;
    spotRaf = window.requestAnimationFrame(function () {
      spotRaf = null;
      if (!lastSpotEvt || !lastSpotEvt.target || !lastSpotEvt.target.closest) return;
      var card = lastSpotEvt.target.closest('.match-card, .map-card, .hub-card, .balance-card, .lp-panel, .panel-card, .form-card');
      if (!card) return;
      card.classList.add('spot-glow');
      var r = card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      card.style.setProperty('--mx', ((lastSpotEvt.clientX - r.left) / r.width * 100).toFixed(1) + '%');
      card.style.setProperty('--my', ((lastSpotEvt.clientY - r.top) / r.height * 100).toFixed(1) + '%');
    });
  }

  function initPointerFx() {
    var hero = $('.hero');
    var fxActive = false;

    function enable() {
      if (fxActive || !finePointer() || !motionAllowed()) return;
      fxActive = true;
      doc.addEventListener('pointermove', onSpotMove, { passive: true });
      if (hero) hero.addEventListener('pointermove', onHeroMove, { passive: true });
      if (hero) hero.addEventListener('pointerleave', onHeroLeave);
    }
    function disable() {
      if (!fxActive) return;
      fxActive = false;
      doc.removeEventListener('pointermove', onSpotMove);
      if (hero) {
        hero.removeEventListener('pointermove', onHeroMove);
        hero.removeEventListener('pointerleave', onHeroLeave);
        hero.style.removeProperty('--px');
        hero.style.removeProperty('--py');
        hero.style.removeProperty('--hx');
        hero.style.removeProperty('--hy');
      }
    }
    var hxRaf = null, lastHx = 0, lastHy = 0;
    function onHeroMove(e) {
      var rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var nx = (e.clientX - rect.left) / rect.width - 0.5;
      var ny = (e.clientY - rect.top) / rect.height - 0.5;
      lastHx = nx; lastHy = ny;
      if (hxRaf) return;
      hxRaf = window.requestAnimationFrame(function () {
        hxRaf = null;
        hero.style.setProperty('--px', (lastHx * -12).toFixed(1) + 'px');
        hero.style.setProperty('--py', (lastHy * -8).toFixed(1) + 'px');
        hero.style.setProperty('--hx', (lastHx * 20).toFixed(1) + 'px');
        hero.style.setProperty('--hy', (lastHy * 14).toFixed(1) + 'px');
      });
    }
    function onHeroLeave() {
      hero.style.setProperty('--px', '0px');
      hero.style.setProperty('--py', '0px');
      hero.style.setProperty('--hx', '0px');
      hero.style.setProperty('--hy', '0px');
    }

    enable();
    if (reduceMq && reduceMq.addEventListener) {
      reduceMq.addEventListener('change', function () { if (reduceMq.matches) disable(); else enable(); });
    }
    if (finePointerMq && finePointerMq.addEventListener) {
      finePointerMq.addEventListener('change', function () { enable(); });
    }
  }

  /* ------------------- Boot ------------------- */
  function boot() {
    try { initScrollChrome(); } catch (e) { /* non-fatal */ }
    try { initReveal(); } catch (e) { /* non-fatal */ }
    try { initPointerFx(); } catch (e) { /* non-fatal */ }
    try { initLivePulse(); } catch (e) { /* non-fatal */ }
  }

  // Expose a tiny honest inspection/refresh hook for diagnostics & future integrations
  window.CZ_CINEMATIC = {
    refreshFeed: loadLiveFeed,
    version: '1.0.0'
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
