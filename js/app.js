/* ==========================================================================
   ClutchZone 2026 — Free Fire MAX Masters (Frontend Simulation)
   Vanilla JS. No external runtime dependencies. Works on file:// and http://.
   ========================================================================== */
(function () {
  'use strict';

  const D = window.CZ_DATA;
  if (!D) return;

  const STORAGE_KEY = 'cz2026_state_ff_v1';
  const THEME_KEY = 'cz2026_theme';
  const LANG_KEY = 'cz2026_lang';
  const GROUPS = D.GAME.groups; // ['A','B','C','D']
  const ALL_GROUPS = ['ALL', 'A', 'B', 'C', 'D'];
  const FEE = D.GAME.entryFee; // 50
  const BONUS_CAP = D.GAME.bonusCapPerMatch; // 25
  const SLOTS_PER_GROUP = D.GAME.slotsPerGroup; // 12

  /* -------------------- Safe helpers -------------------- */
  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function icon(id, cls) {
    return '<svg class="icon' + (cls ? ' ' + esc(cls) : '') + '" aria-hidden="true"><use href="#i-' + esc(id) + '"/></svg>';
  }
  function fmtINR(n) {
    const v = Math.round(Number(n) || 0);
    return '₹' + v.toLocaleString('en-IN');
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function clampInt(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  function readStorage(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeStorage(key, val) {
    try { localStorage.setItem(key, val); return true; } catch (e) { return false; }
  }

  /* -------------------- State -------------------- */
  function cloneJSON(obj) { return JSON.parse(JSON.stringify(obj)); }

  function initialBracket() {
    const qf = cloneJSON(D.BRACKET_QF_SEED);
    const sf = [
      { id: 'sf-0', round: 1, a: null, b: null, scoreA: 0, scoreB: 0, status: 'upcoming', map: 'Kalahari + Alpine', time: '17:00 IST', viewers: 0 },
      { id: 'sf-1', round: 1, a: null, b: null, scoreA: 0, scoreB: 0, status: 'upcoming', map: 'Bermuda + Purgatory', time: '18:00 IST', viewers: 0 }
    ];
    const gf = [
      { id: 'gf-0', round: 2, a: null, b: null, scoreA: 0, scoreB: 0, status: 'upcoming', map: 'Bermuda (Decider)', time: '20:30 IST', viewers: 0 }
    ];
    const all = qf.concat(sf, gf);
    return reconcileBracketList(all);
  }

  function defaultState() {
    return {
      v: 1,
      wallet: cloneJSON(D.SEED_WALLET),
      transactions: cloneJSON(D.SEED_TRANSACTIONS),
      squads: cloneJSON(D.SEED_SQUADS),
      nextPassNum: 501,
      matches: cloneJSON(D.CUSTOM_MATCHES),
      bracket: initialBracket(),
      adminMode: true,
      promoUsed: false,
      reminders: ['sch-2'],
      ui: {
        group: 'ALL',
        map: 'bermuda',
        bcFilter: 'all',
        stTab: 'standings',
        stSearch: '',
        stSort: { key: 'total', dir: 'desc' },
        mvpSort: { key: 'finishes', dir: 'desc' },
        calcRank: 1,
        calcFinishes: 8,
        roomGroup: 'A',
        roomUnlocked: false,
        roomPassUsed: '',
        roomPassSlot: null,
        roomPassHide: true,
        roomLockEndsAt: 0,
        roomLockTotalSec: D.GAME.groupMeta.A.lockSec,
        txFilter: 'all',
        regGroup: 'auto',
        regDraft: { squadName: '', tag: '', igl: '', uid: '', p2: '', p3: '', p4: '', sub: '', contact: '' },
        depMethod: 'upi',
        openRules: [0],
        squadsDrawerGroup: 'ALL',
        squadsDrawerSearch: '',
        pendingShortfall: 0,
        lastIssuedPass: null
      }
    };
  }

  function loadState() {
    const fresh = defaultState();
    try {
      const raw = readStorage(STORAGE_KEY);
      if (!raw) return fresh;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.v !== 1 || !parsed.wallet || !Array.isArray(parsed.squads) || !Array.isArray(parsed.bracket) || parsed.bracket.length !== 7) {
        return fresh;
      }
      const st = Object.assign(fresh, parsed);
      st.wallet = Object.assign(cloneJSON(D.SEED_WALLET), parsed.wallet || {});
      for (const k of ['deposit', 'winning', 'bonus']) {
        if (!Number.isInteger(st.wallet[k]) || st.wallet[k] < 0) st.wallet[k] = fresh.wallet[k];
      }
      st.ui = Object.assign(fresh.ui, parsed.ui || {});
      st.ui.regDraft = Object.assign(fresh.ui.regDraft, (parsed.ui && parsed.ui.regDraft) || {});
      st.ui.openRules = Array.isArray(st.ui.openRules) ? st.ui.openRules.filter(n => Number.isInteger(n) && n >= 0 && n < 5) : [0];
      st.reminders = Array.isArray(st.reminders) ? st.reminders.filter(id => D.SCHEDULE.some(s => s.id === id)) : [];
      st.transactions = Array.isArray(st.transactions) ? st.transactions : fresh.transactions;
      st.matches = Array.isArray(st.matches) && st.matches.length === D.CUSTOM_MATCHES.length ? st.matches : fresh.matches;
      if (!D.GAME.maps.some(m => m.id === st.ui.map)) st.ui.map = 'bermuda';
      if (!ALL_GROUPS.includes(st.ui.group)) st.ui.group = 'ALL';
      if (!GROUPS.includes(st.ui.roomGroup)) st.ui.roomGroup = 'A';
      reconcileBracketList(st.bracket);
      return st;
    } catch (e) {
      return fresh;
    }
  }

  let state = loadState();
  let lang = readStorage(LANG_KEY) === 'en' ? 'en' : 'hi';
  let theme = readStorage(THEME_KEY) === 'light' ? 'light' : 'dark';
  let currentRoute = 'tournaments';
  let saveTimer = null;

  function saveState(immediate) {
    if (immediate) {
      writeStorage(STORAGE_KEY, JSON.stringify(state));
      return;
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => writeStorage(STORAGE_KEY, JSON.stringify(state)), 120);
  }

  function t(key) {
    const dict = D.I18N[lang] || D.I18N.hi;
    return (key in dict) ? dict[key] : (D.I18N.en[key] || key);
  }

  function usedSlots(group) {
    return state.squads.filter(s => s.group === group).length;
  }
  function freeSlots(group) {
    return Math.max(0, SLOTS_PER_GROUP - usedSlots(group));
  }
  function bookedInGroup(group) {
    return state.squads.filter(s => s.group === group).sort((a, b) => a.slot - b.slot);
  }

  /* -------------------- Toasts & Clipboard -------------------- */
  function toast(message, type) {
    const region = $('#toast-region');
    if (!region) return;
    const kind = type || 'info';
    const iconMap = { success: 'check', error: 'alert', warn: 'alert', info: 'info' };
    const el = document.createElement('div');
    el.className = 'toast toast-' + kind;
    el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    el.innerHTML = icon(iconMap[kind] || 'info', 'toast-icon') + '<div class="toast-msg"></div>';
    $('.toast-msg', el).textContent = message;
    region.appendChild(el);
    while (region.children.length > 4) region.removeChild(region.firstChild);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 230);
    }, 3800);
  }

  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    const val = String(text);
    const done = ok => {
      if (ok) toast(t('copied') + ' ' + val, 'success');
      else toast(t('copyFallbackToast'), 'warn');
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(val).then(() => done(true)).catch(() => done(legacyCopy(val)));
    } else {
      done(legacyCopy(val));
    }
  }

  /* -------------------- Focus / Dialog management -------------------- */
  const dialogStack = [];
  let lastDialogOpener = null;

  function focusables(container) {
    return $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', container)
      .filter(el => !el.hidden && el.offsetParent !== null);
  }

  function openLayer(el, opener) {
    if (!el || !el.hidden) return;
    el.hidden = false;
    if (el.previousElementSibling && el.previousElementSibling.classList.contains('drawer-backdrop')) {
      el.previousElementSibling.hidden = false;
    }
    lastDialogOpener = opener || document.activeElement;
    dialogStack.push(el);
    document.body.classList.add('no-scroll');
    setTimeout(() => {
      const list = focusables(el);
      if (list.length) list[0].focus();
      else el.focus();
    }, 20);
  }

  function closeLayer(el) {
    if (!el || el.hidden) return;
    el.hidden = true;
    if (el.previousElementSibling && el.previousElementSibling.classList.contains('drawer-backdrop')) {
      el.previousElementSibling.hidden = true;
    }
    const idx = dialogStack.lastIndexOf(el);
    if (idx >= 0) dialogStack.splice(idx, 1);
    if (!dialogStack.length) {
      document.body.classList.remove('no-scroll');
      if (lastDialogOpener && document.contains(lastDialogOpener) && typeof lastDialogOpener.focus === 'function') {
        try { lastDialogOpener.focus({ preventScroll: true }); } catch (e) { /* noop */ }
      }
      lastDialogOpener = null;
    }
  }

  function closeTopLayer() {
    if (!dialogStack.length) return false;
    closeLayer(dialogStack[dialogStack.length - 1]);
    return true;
  }

  /* -------------------- Theme & Language -------------------- */
  function applyTheme(newTheme, persist) {
    theme = newTheme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    if (persist) writeStorage(THEME_KEY, theme);
    const meta = $('#meta-theme-color');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#090B0F' : '#F4F5F7');
    const themeBtn = $('#theme-toggle');
    if (themeBtn) themeBtn.setAttribute('aria-label', theme === 'dark' ? t('themeToLight') : t('themeToDark'));
    const mobTxt = $('#mobile-theme-toggle span');
    if (mobTxt) mobTxt.textContent = theme === 'dark' ? t('themeToLight') : t('themeToDark');
    const themeIconUse = $('#theme-toggle use');
    if (themeIconUse) themeIconUse.setAttribute('href', theme === 'dark' ? '#i-sun' : '#i-moon');
    const mobIconUse = $('#mobile-theme-toggle use');
    if (mobIconUse) mobIconUse.setAttribute('href', theme === 'dark' ? '#i-sun' : '#i-moon');
  }

  function toggleTheme() {
    applyTheme(theme === 'dark' ? 'light' : 'dark', true);
  }

  function setLang(newLang) {
    lang = newLang === 'en' ? 'en' : 'hi';
    writeStorage(LANG_KEY, lang);
    document.documentElement.setAttribute('lang', lang);
    $$('.lang-btn[data-lang]').forEach(btn => {
      const on = btn.getAttribute('data-lang') === lang;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    applyStaticI18n();
    renderAllDynamic();
    applyTheme(theme, false);
  }

  function applyStaticI18n() {
    $$('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });
    $$('[data-i18n-ph]').forEach(el => {
      const key = el.getAttribute('data-i18n-ph');
      if (key) el.setAttribute('placeholder', t(key));
    });
    $$('[data-i18n-aria]').forEach(el => {
      const key = el.getAttribute('data-i18n-aria');
      if (key) el.setAttribute('aria-label', t(key));
    });
    $$('[data-ph-suffix]').forEach(el => {
      el.setAttribute('placeholder', t('playerPh') + ' ' + el.getAttribute('data-ph-suffix').replace('Player ', ''));
    });
    const passPh = $('#room-pass-input');
    if (passPh) passPh.setAttribute('placeholder', t('roomPassPh'));
    const stSearch = $('#standings-search');
    if (stSearch) {
      stSearch.placeholder = state.ui.stTab === 'mvp' ? t('searchMvpPh') : t('searchStPh');
      stSearch.value = state.ui.stSearch || '';
    }
  }

  /* -------------------- Router -------------------- */
  const ROUTES = ['tournaments', 'bracket', 'standings', 'register', 'wallet', 'schedule'];

  function routeFromHash() {
    const h = (location.hash || '').replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
    if (h === 'room-access') return { route: 'tournaments', anchor: 'room-access' };
    if (ROUTES.includes(h)) return { route: h, anchor: null };
    return { route: 'tournaments', anchor: null };
  }

  function navigate(route, anchorId) {
    const targetHash = anchorId ? '#' + anchorId : '#' + route;
    if (location.hash === targetHash) {
      handleRoute();
      if (anchorId) scrollToAnchor(anchorId);
      return;
    }
    location.hash = targetHash.slice(1);
  }

  function scrollToAnchor(id) {
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  function handleRoute() {
    const info = routeFromHash();
    currentRoute = info.route;

    $$('.view').forEach(v => { v.hidden = v.getAttribute('data-view') !== currentRoute; });

    $$('.nav-link[data-route]').forEach(a => {
      const active = a.getAttribute('data-route') === currentRoute;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $$('.mobile-nav-list a[data-route]').forEach(a => {
      a.classList.toggle('is-active', a.getAttribute('data-route') === currentRoute);
    });
    $$('.wallet-chip').forEach(w => w.classList.toggle('is-active', currentRoute === 'wallet'));

    renderRouteContent(currentRoute);

    if (info.anchor === 'room-access') {
      setTimeout(() => {
        scrollToAnchor('room-access');
        const input = $('#room-pass-input');
        if (input) input.focus({ preventScroll: true });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    closeDrawer('mobile');
  }

  function renderRouteContent(route) {
    if (route === 'tournaments') {
      renderHub();
      renderBroadcast();
      renderRoomGroupTabs();
      renderRoomVault();
    } else if (route === 'bracket') {
      renderAdminSwitches();
      renderBracket();
      scheduleBracketLines();
    } else if (route === 'standings') {
      renderGroupTabs($('#st-group-tabs'), state.ui.group, 'st-group');
      renderStandingsTabsAndTable();
      renderCalculator();
    } else if (route === 'register') {
      restoreRegDraftInputs();
      renderRegGroupOptions();
      renderCheckoutSummary();
      renderIssuedPass();
      $('#reg-squads-count').textContent = state.squads.length + ' / ' + D.GAME.totalSlots;
    } else if (route === 'wallet') {
      renderWallet();
    } else if (route === 'schedule') {
      renderSchedule();
      renderPrizes();
      renderRules();
      renderVenue();
    }
  }

  function renderAllDynamic() {
    applyStaticI18n();
    renderHeaderWallet();
    renderGroupTabs($('#hub-group-tabs'), state.ui.group, 'hub-group', true);
    renderRouteContent(currentRoute);
    renderSquadsDrawer();
    updateAdminText();
  }

  function renderHeaderWallet() {
    const total = state.wallet.deposit + state.wallet.winning + state.wallet.bonus;
    const chip = $('#nav-wallet-balance');
    if (chip) chip.textContent = fmtINR(total);
  }

  /* -------------------- Hero Countdown -------------------- */
  function targetKickoffMs() {
    let target = new Date('2027-01-14T15:00:00+05:30').getTime();
    const now = Date.now();
    while (target <= now) target += 7 * 24 * 60 * 60 * 1000;
    return target;
  }
  let kickoffMs = targetKickoffMs();

  function tickHeroCountdown() {
    let diff = kickoffMs - Date.now();
    if (diff <= 0) { kickoffMs = targetKickoffMs(); diff = kickoffMs - Date.now(); }
    const sec = Math.floor(diff / 1000);
    const days = Math.floor(sec / 86400);
    const hrs = Math.floor((sec % 86400) / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const secs = sec % 60;
    const d = $('#cd-days'), h = $('#cd-hours'), m = $('#cd-mins'), s = $('#cd-secs');
    if (d) d.textContent = pad2(days);
    if (h) h.textContent = pad2(hrs);
    if (m) m.textContent = pad2(mins);
    if (s) s.textContent = pad2(secs);
  }

  /* -------------------- Group Tabs & Hub -------------------- */
  function groupLabelText(g) {
    if (g === 'ALL') return t('allGroups');
    return (lang === 'hi' ? 'ग्रुप ' : 'Group ') + g;
  }

  function renderGroupTabs(container, active, action, withCounts) {
    if (!container) return;
    container.innerHTML = ALL_GROUPS.map(g => {
      const count = g === 'ALL' ? state.squads.length : usedSlots(g);
      const on = active === g;
      return '<button type="button" class="group-tab' + (on ? ' is-active' : '') + '" data-' + esc(action) + '="' + esc(g) + '" aria-pressed="' + String(on) + '">' +
        '<span>' + esc(g === 'ALL' ? t('allGroups') : groupLabelText(g)) + '</span>' +
        (withCounts ? '<span class="group-tab-count">' + count + '</span>' : '') +
        '</button>';
    }).join('');
  }

  function primaryMapForGroup(g) {
    if (GROUPS.includes(g)) return D.GAME.groupMeta[g].primaryMap;
    return 'Bermuda';
  }

  function rotationForGroup(g) {
    if (GROUPS.includes(g)) return D.GAME.groupMeta[g].rotation.slice();
    return ['Bermuda', 'Purgatory', 'Kalahari'];
  }

  function mapById(id) {
    return D.GAME.maps.find(m => m.id === id) || D.GAME.maps[0];
  }

  function selectGroup(g) {
    if (!ALL_GROUPS.includes(g)) return;
    state.ui.group = g;
    if (GROUPS.includes(g)) {
      state.ui.roomGroup = g;
      const rot = rotationForGroup(g);
      const primary = mapById(rot[0].toLowerCase());
      state.ui.map = primary.id;
    }
    // Keep selected map valid/in rotation context
    saveState();
    renderGroupTabs($('#hub-group-tabs'), state.ui.group, 'hub-group', true);
    renderGroupTabs($('#st-group-tabs'), state.ui.group, 'st-group');
    renderHub();
    renderBroadcast();
    renderRoomGroupTabs();
    renderRoomVault();
    if (currentRoute === 'standings') renderStandingsTableOnly();
  }

  function renderHub() {
    const g = state.ui.group;
    const overview = $('#hub-overview');
    if (!overview) return;
    const totalBooked = state.squads.length;
    const totalLeft = Math.max(0, D.GAME.totalSlots - totalBooked);
    const liveMatchesCount = state.matches.filter(m => m.status === 'live' && (g === 'ALL' || m.group === g)).length +
      (g === 'ALL' ? state.bracket.filter(m => m.round === 0 && m.status === 'live').length : 0);

    if (g === 'ALL') {
      overview.innerHTML =
        '<div class="hub-card">' +
          '<div class="hub-card-top">' +
            '<div class="hub-title-group">' +
              '<div class="hub-group-badge badge-all">ALL</div>' +
              '<div><h3 class="hub-title">' + esc(t('allGroups')) + ' — Free Fire MAX</h3>' +
              '<p class="hub-sub">' + esc(t('metricSlotsSub')) + ' • ' + esc(t('metricFormatSub')) + '</p></div>' +
            '</div>' +
            '<span class="hub-live-pill">' + icon('flame') + esc(t('liveMatches')) + ': ' + liveMatchesCount + '</span>' +
          '</div>' +
          '<div class="hub-stats-grid">' +
            '<div class="hub-stat"><span class="hub-stat-label">' + esc(t('slotsBooked')) + '</span><span class="hub-stat-value">' + totalBooked + ' / ' + D.GAME.totalSlots + '</span><span class="hub-stat-sub">' + esc(t('slotsLeft')) + ': ' + totalLeft + '</span></div>' +
            '<div class="hub-stat"><span class="hub-stat-label">' + esc(t('entryFee')) + '</span><span class="hub-stat-value accent">' + fmtINR(FEE) + '</span><span class="hub-stat-sub">' + esc(t('metricEntrySub')) + '</span></div>' +
            '<div class="hub-stat"><span class="hub-stat-label">' + esc(t('prizePool')) + '</span><span class="hub-stat-value gold">' + fmtINR(D.GAME.prizePool) + '</span><span class="hub-stat-sub">1st: ' + fmtINR(D.GAME.prizes.first) + '</span></div>' +
            '<div class="hub-stat"><span class="hub-stat-label">' + esc(t('liveMatches')) + '</span><span class="hub-stat-value">' + liveMatchesCount + '</span><span class="hub-stat-sub">' + esc(t('metricFormat')) + ': ' + esc(t('metricFormatSub')) + '</span></div>' +
          '</div>' +
          '<div class="slot-meter"><div class="slot-meter-head"><span>' + esc(t('slotAvailability')) + '</span><span>' + totalBooked + '/' + D.GAME.totalSlots + '</span></div>' +
            '<div class="slot-meter-track"><div class="slot-meter-fill" style="width:' + (totalBooked / D.GAME.totalSlots * 100) + '%"></div></div></div>' +
          '<div class="group-mini-grid">' +
            GROUPS.map(grp => {
              const used = usedSlots(grp);
              const meta = D.GAME.groupMeta[grp];
              return '<button type="button" class="group-mini-card" data-hub-group="' + grp + '">' +
                '<div class="gmc-head"><span class="gmc-letter">' + grp + '</span><span class="gmc-slots">' + used + '/12 • ' + (12 - used) + ' ' + esc(lang === 'hi' ? 'शेष' : 'left') + '</span></div>' +
                '<div class="gmc-meta">' + esc(meta.primaryMap) + ' • ' + esc(meta.start) + '</div>' +
                '<div class="gmc-bar"><span style="width:' + (used / 12 * 100) + '%"></span></div>' +
              '</button>';
            }).join('') +
          '</div>' +
          '<div class="hub-bottom-row"><div class="hub-meta-chips"><span>' + icon('clock') + esc(t('checkInTime')) + ': 14:00 IST</span><span>' + icon('shield') + esc(t('mobileOnly')) + '</span></div>' +
            '<div class="hub-actions"><a href="#register" data-route="register" class="btn btn-accent btn-sm">' + esc(t('ctaRegister')) + '</a></div></div>' +
        '</div>';
    } else {
      const meta = D.GAME.groupMeta[g];
      const used = usedSlots(g);
      const left = freeSlots(g);
      const rot = rotationForGroup(g);
      overview.innerHTML =
        '<div class="hub-card">' +
          '<div class="hub-card-top">' +
            '<div class="hub-title-group">' +
              '<div class="hub-group-badge">' + esc(g) + '</div>' +
              '<div><h3 class="hub-title">' + esc(groupLabelText(g)) + ' — Free Fire MAX</h3>' +
              '<p class="hub-sub">' + esc(rot.join(' → ')) + '</p></div>' +
            '</div>' +
            '<span class="hub-live-pill">' + icon('flame') + esc(t('liveMatches')) + ': ' + liveMatchesCount + '</span>' +
          '</div>' +
          '<div class="hub-stats-grid">' +
            '<div class="hub-stat"><span class="hub-stat-label">' + esc(t('slotsBooked')) + '</span><span class="hub-stat-value">' + used + ' / 12</span><span class="hub-stat-sub">' + esc(t('slotsLeft')) + ': ' + left + '</span></div>' +
            '<div class="hub-stat"><span class="hub-stat-label">' + esc(t('entryFee')) + '</span><span class="hub-stat-value accent">' + fmtINR(FEE) + '</span><span class="hub-stat-sub">' + esc(t('metricEntrySub')) + '</span></div>' +
            '<div class="hub-stat"><span class="hub-stat-label">' + esc(t('groupStartTime')) + '</span><span class="hub-stat-value" style="font-size:28px">' + esc(meta.start) + '</span><span class="hub-stat-sub">' + esc(t('checkInTime')) + ': ' + esc(meta.checkin) + '</span></div>' +
            '<div class="hub-stat"><span class="hub-stat-label">' + esc(t('mapRotation')) + '</span><span class="hub-stat-value" style="font-size:26px">' + esc(meta.primaryMap) + '</span><span class="hub-stat-sub">' + esc(t('formatLabel')) + ': 4v4 BR</span></div>' +
          '</div>' +
          '<div class="slot-meter"><div class="slot-meter-head"><span>' + esc(t('slotAvailability')) + '</span><span>' + used + '/12</span></div>' +
            '<div class="slot-meter-track"><div class="slot-meter-fill" style="width:' + (used / 12 * 100) + '%"></div></div></div>' +
          '<div class="hub-bottom-row">' +
            '<div class="hub-meta-chips"><span>' + icon('clock') + esc(t('checkInTime')) + ': ' + esc(meta.checkin) + '</span><span>' + icon('layers') + esc(t('mapRotation')) + ': ' + esc(rot.join(' / ')) + '</span></div>' +
            '<div class="hub-actions">' +
              '<button type="button" class="btn btn-accent btn-sm" data-hub-room="' + esc(g) + '">' + icon('unlock') + esc(t('viewGroupRoom')) + '</button>' +
              '<a href="#bracket" data-route="bracket" class="btn btn-outline btn-sm">' + esc(t('viewBracketBtn')) + '</a>' +
              '<a href="#standings" data-route="standings" class="btn btn-ghost btn-sm">' + esc(t('viewStandingsBtn')) + '</a>' +
            '</div>' +
          '</div>' +
        '</div>';
    }

    const rotNames = rotationForGroup(g);
    const rotChips = $('#map-rotation-chips');
    if (rotChips) {
      rotChips.innerHTML = rotNames.map((m, idx) =>
        '<button type="button" class="rotation-chip" data-select-map="' + esc(m.toLowerCase()) + '"><span class="rot-num">' + (idx + 1) + '</span>' + esc(m) + '</button>'
      ).join('');
    }

    const mapGrid = $('#map-grid');
    if (mapGrid) {
      const primaryName = primaryMapForGroup(g);
      mapGrid.innerHTML = D.GAME.maps.map(m => {
        const active = state.ui.map === m.id;
        const rotIdx = rotNames.indexOf(m.name);
        return '<button type="button" class="map-card' + (active ? ' is-active' : '') + '" data-select-map="' + esc(m.id) + '" aria-pressed="' + String(active) + '">' +
          '<div class="map-art">' + tacticalMapSvg(m.id, false) +
            '<span class="map-order-pill' + (rotIdx >= 0 ? ' in-rotation' : '') + '">' + (rotIdx >= 0 ? '#' + (rotIdx + 1) + ' ' + esc(lang === 'hi' ? 'रोटेशन' : 'Rotation') : esc(lang === 'hi' ? 'मैप पूल' : 'Map Pool')) + '</span>' +
          '</div>' +
          '<div class="map-card-body">' +
            '<div class="map-name-row"><span class="map-name">' + esc(m.name) + '</span>' + (m.name === primaryName ? '<span class="map-tag tag-primary">' + esc(t('mapRotationBadge')) + '</span>' : '') + '</div>' +
            '<div class="map-meta">' + esc(m.mode) + ' • ' + esc(m.duration) + '</div>' +
            '<div class="map-landmarks-mini">' + m.landmarks.map(l => '<span class="lm-chip">' + esc(l) + '</span>').join('') + '</div>' +
          '</div>' +
        '</button>';
      }).join('');
    }

    renderMapDetail();
  }

  function selectMap(mapId) {
    if (!D.GAME.maps.some(m => m.id === mapId)) return;
    state.ui.map = mapId;
    saveState();
    $$('#map-grid .map-card').forEach(card => {
      const on = card.getAttribute('data-select-map') === mapId;
      card.classList.toggle('is-active', on);
      card.setAttribute('aria-pressed', String(on));
    });
    renderMapDetail();
    renderRoomVault();
  }

  function renderMapDetail() {
    const box = $('#map-detail');
    if (!box) return;
    const m = mapById(state.ui.map);
    const g = state.ui.group;
    const rotNames = rotationForGroup(g);
    const rotIdx = rotNames.indexOf(m.name);
    box.innerHTML =
      '<div class="map-detail-inner">' +
        '<div class="map-detail-art">' + tacticalMapSvg(m.id, true) + '</div>' +
        '<div class="map-detail-info">' +
          '<div class="map-name-row"><h4 class="sub-title" style="font-size:28px">' + esc(m.name) + ' — Free Fire MAX</h4>' +
          (rotIdx >= 0 ? '<span class="map-tag tag-primary">#' + (rotIdx + 1) + ' ' + esc(t('mapRotation')) + '</span>' : '') + '</div>' +
          '<div class="map-spec-row">' +
            '<div class="map-spec"><span class="map-spec-label">' + esc(t('mapModeLabel')) + '</span><span>' + esc(m.mode) + '</span></div>' +
            '<div class="map-spec"><span class="map-spec-label">' + esc(t('mapDurationLabel')) + '</span><span>' + esc(m.duration) + '</span></div>' +
            '<div class="map-spec"><span class="map-spec-label">' + esc(t('mapDropHeat')) + '</span><span>' + esc(m.heat === 'high' ? t('heatHigh') : t('heatBalanced')) + '</span></div>' +
          '</div>' +
          '<p class="map-desc">' + esc(lang === 'hi' ? m.descHi : m.desc) + '</p>' +
          '<div class="map-spec-label" style="margin-top:16px">' + esc(t('mapLandmarks')) + '</div>' +
          '<div class="landmark-list">' + m.landmarks.map(l => '<span class="landmark-item">' + icon('crosshair') + esc(l) + '</span>').join('') + '</div>' +
        '</div>' +
      '</div>';
  }

  /* -------------------- Tactical SVG Map Illustrations -------------------- */
  function tacticalMapSvg(id, detailed) {
    const labelCls = 'ts-label';
    if (id === 'purgatory') {
      return '<svg class="tactical-svg" viewBox="0 0 400 250" role="img" aria-label="Purgatory tactical map">' +
        '<rect class="ts-water" width="400" height="250"/>' +
        '<path class="ts-land" d="M0,0 H168 C172,45 150,90 164,135 C178,180 158,215 166,250 H0 Z"/>' +
        '<path class="ts-land" d="M228,0 H400 V250 H236 C230,205 248,172 236,132 C224,92 236,50 228,0 Z"/>' +
        '<path class="ts-land-2" d="M20,25 L130,20 L145,95 L35,110 Z M265,145 L378,135 L385,228 L255,235 Z"/>' +
        '<path class="ts-road" d="M30,75 H160 M240,75 H370 M40,175 H162 M238,175 H365 M85,30 V215 M310,25 V225"/>' +
        '<rect class="ts-land-2" x="160" y="69" width="74" height="12" rx="2"/>' +
        '<rect class="ts-land-2" x="158" y="169" width="84" height="12" rx="2"/>' +
        '<circle class="ts-zone" cx="200" cy="125" r="78"/><circle class="ts-zone-2" cx="195" cy="118" r="46"/>' +
        '<path class="ts-path" d="M85,165 L120,120 L190,75 L260,75 L312,110"/>' +
        '<circle class="ts-poi-ring" cx="120" cy="75" r="12"/><circle class="ts-poi" cx="120" cy="75" r="4"/>' +
        '<circle class="ts-poi-ring" cx="290" cy="60" r="12"/><circle class="ts-poi" cx="290" cy="60" r="4"/>' +
        '<circle class="ts-poi-ring" cx="195" cy="120" r="12"/><circle class="ts-poi" cx="195" cy="120" r="4"/>' +
        (detailed ? '<text class="ts-label" x="92" y="52">CROSSROADS</text><text class="ts-label" x="272" y="38">SILO</text><text class="ts-label" x="172" y="148">MARBLE WORKS</text>' : '') +
      '</svg>';
    }
    if (id === 'kalahari') {
      return '<svg class="tactical-svg" viewBox="0 0 400 250" role="img" aria-label="Kalahari tactical map">' +
        '<rect class="ts-water" width="400" height="250"/>' +
        '<path class="ts-land" d="M28,30 L175,18 L260,28 L372,42 L384,195 L310,232 L140,228 L24,200 Z"/>' +
        '<path class="ts-land-2" d="M65,60 L150,48 L165,118 L75,125 Z M215,130 L340,110 L355,200 L225,205 Z"/>' +
        '<path class="ts-road" d="M40,145 L150,135 L230,95 L360,85 M110,50 L125,210 M280,40 L270,215"/>' +
        '<circle class="ts-zone" cx="198" cy="122" r="84"/><circle class="ts-zone-2" cx="210" cy="118" r="42"/>' +
        '<path class="ts-path" d="M70,185 L135,135 L210,118 L285,80 L330,65"/>' +
        '<circle class="ts-poi-ring" cx="105" cy="86" r="12"/><circle class="ts-poi" cx="105" cy="86" r="4"/>' +
        '<circle class="ts-poi-ring" cx="282" cy="72" r="12"/><circle class="ts-poi" cx="282" cy="72" r="4"/>' +
        '<circle class="ts-poi-ring" cx="278" cy="162" r="12"/><circle class="ts-poi" cx="278" cy="162" r="4"/>' +
        (detailed ? '<text class="ts-label" x="76" y="64">THE RUINS</text><text class="ts-label" x="256" y="48">REFINERY</text><text class="ts-label" x="244" y="188">COMMAND POST</text>' : '') +
      '</svg>';
    }
    if (id === 'alpine') {
      return '<svg class="tactical-svg" viewBox="0 0 400 250" role="img" aria-label="Alpine tactical map">' +
        '<rect class="ts-water" width="400" height="250"/>' +
        '<path class="ts-land" d="M0,18 L95,8 L185,32 L290,12 L400,26 V218 L295,235 L180,222 L70,240 L0,220 Z"/>' +
        '<path class="ts-land-2" d="M30,35 L135,28 L170,95 L55,112 Z M230,95 L368,80 L380,190 L245,200 Z"/>' +
        '<path class="ts-road" d="M20,155 C95,130 130,170 205,135 C275,100 320,140 385,120 M95,30 L105,220 M290,25 L275,225"/>' +
        '<circle class="ts-zone" cx="175" cy="112" r="88"/><circle class="ts-zone-2" cx="168" cy="110" r="45"/>' +
        '<path class="ts-path" d="M60,192 L118,142 L165,104 L245,118 L312,92"/>' +
        '<circle class="ts-poi-ring" cx="112" cy="74" r="12"/><circle class="ts-poi" cx="112" cy="74" r="4"/>' +
        '<circle class="ts-poi-ring" cx="282" cy="118" r="12"/><circle class="ts-poi" cx="282" cy="118" r="4"/>' +
        '<circle class="ts-poi-ring" cx="95" cy="182" r="12"/><circle class="ts-poi" cx="95" cy="182" r="4"/>' +
        (detailed ? '<text class="ts-label" x="72" y="50">OBSERVATORY</text><text class="ts-label" x="258" y="102">SKYLINE</text><text class="ts-label" x="66" y="212">WATERFRONT</text>' : '') +
      '</svg>';
    }
    // Bermuda default
    return '<svg class="tactical-svg" viewBox="0 0 400 250" role="img" aria-label="Bermuda tactical map">' +
      '<rect class="ts-water" width="400" height="250"/>' +
      '<path class="ts-land" d="M22,38 C65,14 135,22 190,26 C255,30 330,14 376,44 C392,85 375,130 382,178 C355,222 285,218 230,228 C165,236 105,224 52,214 C14,190 8,140 18,95 Z"/>' +
      '<path class="ts-land-2" d="M45,55 L155,45 L175,105 L60,118 Z M225,128 L352,118 L360,198 L238,206 Z"/>' +
      '<path class="ts-road" d="M35,92 C110,85 175,120 365,90 M70,195 C120,140 180,115 250,60 M295,42 L290,205"/>' +
      '<circle class="ts-zone" cx="202" cy="118" r="85"/><circle class="ts-zone-2" cx="196" cy="112" r="42"/>' +
      '<path class="ts-path" d="M65,178 L135,120 L192,96 L252,76 L315,142"/>' +
      '<circle class="ts-poi-ring" cx="135" cy="78" r="12"/><circle class="ts-poi" cx="135" cy="78" r="4"/>' +
      '<circle class="ts-poi-ring" cx="250" cy="66" r="12"/><circle class="ts-poi" cx="250" cy="66" r="4"/>' +
      '<circle class="ts-poi-ring" cx="292" cy="164" r="12"/><circle class="ts-poi" cx="292" cy="164" r="4"/>' +
      (detailed ? '<text class="ts-label" x="96" y="52">CLOCK TOWER</text><text class="ts-label" x="230" y="44">FACTORY</text><text class="ts-label" x="262" y="190">SHIPYARD</text>' : '') +
    '</svg>';
  }

  /* -------------------- Broadcast & Organizer Mode -------------------- */
  function statusLabel(st) {
    if (st === 'live') return t('statusLive');
    if (st === 'completed') return t('statusCompleted');
    return t('statusUpcoming');
  }

  function renderAdminSwitches() {
    const on = !!state.adminMode;
    ['#admin-mode-toggle', '#br-admin-toggle'].forEach(sel => {
      const btn = $(sel);
      if (btn) {
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-checked', String(on));
      }
    });
    updateAdminText();
  }

  function updateAdminText() {
    const on = !!state.adminMode;
    const el1 = $('#admin-mode-text');
    if (el1) el1.textContent = on ? t('adminModeOn') : t('adminModeOff');
    const el2 = $('#br-admin-text');
    if (el2) el2.textContent = on ? t('adminModeOn') : t('adminModeOff');
    const note = $('.bracket-meta-strip .admin-note span');
    if (note) note.textContent = on ? t('bracketAdminNote') : t('adminModeDesc');
  }

  function toggleAdminMode() {
    state.adminMode = !state.adminMode;
    saveState();
    renderAdminSwitches();
    if (currentRoute === 'tournaments') renderBroadcast();
    if (currentRoute === 'bracket') renderBracket();
  }

  function renderBroadcast() {
    const filterBar = $('#broadcast-filters');
    const grid = $('#broadcast-grid');
    if (!filterBar || !grid) return;
    renderAdminSwitches();

    const groupFiltered = state.matches.filter(m => state.ui.group === 'ALL' || m.group === state.ui.group);
    const counts = {
      all: groupFiltered.length,
      live: groupFiltered.filter(m => m.status === 'live').length,
      upcoming: groupFiltered.filter(m => m.status === 'upcoming').length,
      completed: groupFiltered.filter(m => m.status === 'completed').length
    };
    const filters = [
      { id: 'all', label: t('filterAll') },
      { id: 'live', label: t('filterLive') },
      { id: 'upcoming', label: t('filterUpcoming') },
      { id: 'completed', label: t('filterCompleted') }
    ];
    filterBar.innerHTML = filters.map(f =>
      '<button type="button" class="filter-pill' + (state.ui.bcFilter === f.id ? ' is-active' : '') + '" data-bc-filter="' + f.id + '" aria-pressed="' + String(state.ui.bcFilter === f.id) + '">' +
        '<span>' + esc(f.label) + '</span><span class="pill-count">' + counts[f.id] + '</span>' +
      '</button>'
    ).join('');

    const list = groupFiltered.filter(m => state.ui.bcFilter === 'all' || m.status === state.ui.bcFilter);
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state">' + icon('layers') + '<p style="margin-top:8px">' + esc(t('noMatchesFilter')) + '</p></div>';
      return;
    }

    const clickable = !!state.adminMode;
    grid.innerHTML = list.map(m => {
      const aLead = m.scoreA > m.scoreB;
      const bLead = m.scoreB > m.scoreA;
      const inner =
        '<div class="mc-top">' +
          '<span class="mc-league">' + esc(t('stageGroup')) + ' • ' + esc(groupLabelText(m.group)) + '</span>' +
          '<span class="mc-top-right">' +
            (m.viewers ? '<span class="mc-viewers">' + icon('eye') + (m.viewers / 1000).toFixed(1) + 'K</span>' : '') +
            '<span class="status-badge status-' + esc(m.status) + '">' + esc(statusLabel(m.status)) + '</span>' +
          '</span>' +
        '</div>' +
        '<div class="mc-map-row"><span class="mc-map-name">' + esc(m.map) + '</span><span class="mc-mode">' + esc(m.mode) + '</span></div>' +
        '<div class="mc-teams">' +
          '<div class="mc-team' + (aLead ? ' is-winner' : '') + '"><span class="team-tag-box">' + esc(m.a.tag) + '</span><span class="team-name-text">' + esc(m.a.name) + '</span><span class="mc-score' + (aLead ? ' is-lead' : '') + '">' + m.scoreA + '</span></div>' +
          '<div class="mc-team' + (bLead ? ' is-winner' : '') + '"><span class="team-tag-box">' + esc(m.b.tag) + '</span><span class="team-name-text">' + esc(m.b.name) + '</span><span class="mc-score' + (bLead ? ' is-lead' : '') + '">' + m.scoreB + '</span></div>' +
        '</div>' +
        '<div class="mc-bottom">' +
          '<span class="mc-time">' + esc(m.time || t('scoreUnit')) + ' • ' + esc(t('scoreUnit')) + '</span>' +
          (clickable ? '<span class="mc-edit-hint">' + icon('crosshair') + esc(t('editHint')) + '</span>' : '<span class="mc-edit-hint" style="opacity:.7">' + esc(t('adminModeOff')) + '</span>') +
        '</div>';

      if (clickable) {
        return '<button type="button" class="match-card is-clickable' + (m.status === 'live' ? ' is-live' : '') + '" data-edit-custom="' + esc(m.id) + '" aria-label="' + esc(m.a.name + ' vs ' + m.b.name + ' — ' + t('editHint')) + '">' + inner + '</button>';
      }
      return '<article class="match-card' + (m.status === 'live' ? ' is-live' : '') + '">' + inner + '</article>';
    }).join('');
  }

  /* -------------------- Custom Room Access -------------------- */
  function renderRoomGroupTabs() {
    const box = $('#room-group-tabs');
    if (!box) return;
    box.innerHTML = GROUPS.map(g =>
      '<button type="button" class="seg-btn' + (state.ui.roomGroup === g ? ' is-active' : '') + '" data-room-group="' + g + '" aria-pressed="' + String(state.ui.roomGroup === g) + '">' +
        esc(groupLabelText(g)) +
      '</button>'
    ).join('');
  }

  function resetRoomTimer(g) {
    const sec = (D.GAME.groupMeta[g] && D.GAME.groupMeta[g].lockSec) || 900;
    state.ui.roomLockTotalSec = sec;
    state.ui.roomLockEndsAt = Date.now() + sec * 1000;
  }

  function unlockRoomWithPass(rawPass) {
    const pass = String(rawPass || '').trim().toUpperCase();
    if (!pass) {
      toast(t('roomEmptyToast'), 'warn');
      return false;
    }
    if (pass === D.GAME.demoPass) {
      const g = GROUPS.includes(state.ui.roomGroup) ? state.ui.roomGroup : 'A';
      state.ui.roomUnlocked = true;
      state.ui.roomPassUsed = D.GAME.demoPass;
      state.ui.roomPassSlot = null;
      resetRoomTimer(g);
      saveState();
      if (currentRoute !== 'tournaments') navigate('tournaments', 'room-access');
      renderRoomGroupTabs();
      renderRoomVault();
      toast(t('roomUnlockedToast'), 'success');
      return true;
    }
    const squad = state.squads.find(s => s.passId.toUpperCase() === pass);
    if (squad) {
      const switched = state.ui.roomGroup !== squad.group;
      state.ui.roomGroup = squad.group;
      state.ui.roomUnlocked = true;
      state.ui.roomPassUsed = squad.passId;
      state.ui.roomPassSlot = squad.slot;
      resetRoomTimer(squad.group);
      saveState();
      if (currentRoute !== 'tournaments') {
        navigate('tournaments', 'room-access');
        toast(t('roomPassSwitchToast'), 'success');
        toast(t('roomUnlockedToast'), 'success');
      } else {
        toast(switched ? t('roomPassSwitchToast') : t('roomUnlockedToast'), 'success');
        setTimeout(() => scrollToAnchor('room-access'), 40);
      }
      renderRoomGroupTabs();
      renderRoomVault();
      return true;
    }
    toast(t('roomInvalidToast'), 'error');
    return false;
  }

  function lockRoomVault() {
    state.ui.roomUnlocked = false;
    state.ui.roomPassUsed = '';
    state.ui.roomPassSlot = null;
    saveState();
    renderRoomVault();
  }

  function renderRoomVault() {
    const box = $('#room-vault');
    if (!box) return;
    const g = GROUPS.includes(state.ui.roomGroup) ? state.ui.roomGroup : 'A';

    if (!state.ui.roomUnlocked) {
      box.innerHTML =
        '<div class="vault-box is-locked" data-state="locked">' +
          '<div class="vault-lock-icon">' + icon('lock') + '</div>' +
          '<h3 class="vault-title">' + esc(t('roomLockedTitle')) + '</h3>' +
          '<p class="vault-desc">' + esc(t('roomLockedDesc')) + '</p>' +
          '<div class="vault-mask-preview" aria-hidden="true">' +
            '<div class="masked-line"><span>ROOM ID</span><span>••••••</span></div>' +
            '<div class="masked-line"><span>PASSWORD</span><span>••••••••</span></div>' +
          '</div>' +
        '</div>';
      return;
    }

    const room = D.GAME.rooms[g];
    const pwdShown = !state.ui.roomPassHide;
    box.innerHTML =
      '<div class="vault-box is-unlocked" data-state="unlocked" data-group="' + g + '">' +
        '<div class="vault-head">' +
          '<span class="vault-status-pill is-open" id="vault-status-pill">' + icon('unlock') + '<span id="vault-status-text">' + esc(t('lobbyStatusOpen')) + '</span></span>' +
          '<div class="vault-head-right">' +
            '<span class="refund-chip" title="' + esc(t('unlockedVia')) + '">' + esc(state.ui.roomPassUsed) + '</span>' +
            '<button type="button" class="icon-btn-sm" id="vault-lock-again" title="' + esc(t('lockAgainBtn')) + '" aria-label="' + esc(t('lockAgainBtn')) + '">' + icon('lock') + '</button>' +
          '</div>' +
        '</div>' +

        '<div class="vault-timer-box">' +
          '<div class="vault-timer-top">' +
            '<div><div class="vault-timer-label">' + esc(t('roomLockCountdown')) + '</div><div class="hint-text" style="margin-top:2px">' + esc(t('roomLockedHintLine')) + '</div></div>' +
            '<div style="text-align:right"><div class="vault-timer-value" id="vault-timer-val">--:--</div><button type="button" class="link-btn" id="vault-reset-timer" style="font-size:11.5px">' + esc(t('restartLockDemo')) + '</button></div>' +
          '</div>' +
          '<div class="vault-timer-bar"><div class="vault-timer-fill" id="vault-timer-fill" style="width:100%"></div></div>' +
        '</div>' +

        '<div class="vault-cred-grid">' +
          '<div class="vault-cred">' +
            '<span class="vc-label">' + esc(t('roomIdLabel')) + '</span>' +
            '<div class="vc-value-row"><span class="vc-value" id="vault-room-id">' + esc(room.roomId) + '</span>' +
              '<div class="vc-actions"><button type="button" class="icon-btn-sm" data-copy-text="' + esc(room.roomId) + '" aria-label="' + esc(t('copy') + ' ' + t('roomIdLabel')) + '">' + icon('copy') + '</button></div>' +
            '</div>' +
          '</div>' +
          '<div class="vault-cred">' +
            '<span class="vc-label">' + esc(t('roomPasswordLabel')) + '</span>' +
            '<div class="vc-value-row"><span class="vc-value" id="vault-password-val">' + esc(pwdShown ? room.password : '••••••••') + '</span>' +
              '<div class="vc-actions">' +
                '<button type="button" class="icon-btn-sm" id="vault-toggle-pwd" aria-label="' + esc(pwdShown ? t('hidePass') : t('showPass')) + '" title="' + esc(pwdShown ? t('hidePass') : t('showPass')) + '">' + icon(pwdShown ? 'eye-off' : 'eye') + '</button>' +
                '<button type="button" class="icon-btn-sm" data-copy-text="' + esc(room.password) + '" aria-label="' + esc(t('copy') + ' ' + t('roomPasswordLabel')) + '">' + icon('copy') + '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="vault-meta-grid">' +
          '<div class="vm-item"><span class="vm-label">' + esc(t('roomMapLabel')) + '</span><div class="vm-value">' + esc(room.map) + ' • ' + esc(room.mode) + '</div></div>' +
          '<div class="vm-item"><span class="vm-label">' + esc(t('roomGroupLabel')) + '</span><div class="vm-value">' + esc(groupLabelText(g)) + ' • ' + esc(D.GAME.groupMeta[g].start) + '</div></div>' +
          '<div class="vm-item"><span class="vm-label">' + esc(t('roomSlotLabel')) + '</span><div class="vm-value" id="vault-slot-val">' + (state.ui.roomPassSlot != null ? '#' + esc(state.ui.roomPassSlot) + ' / 12' : esc(t('roomSlotAny'))) + '</div></div>' +
          '<div class="vm-item"><span class="vm-label">' + esc(t('unlockedVia')) + '</span><div class="vm-value mono-text">' + esc(state.ui.roomPassUsed) + '</div></div>' +
        '</div>' +
        '<p class="hint-text" style="margin-top:14px">' + esc(t('roomShareNote')) + '</p>' +
      '</div>';
    updateLockTicker();
  }

  function updateLockTicker() {
    const valEl = $('#vault-timer-val');
    if (!valEl || !state.ui.roomUnlocked) return;
    const total = Math.max(1, state.ui.roomLockTotalSec || 900);
    const rem = Math.max(0, Math.round((state.ui.roomLockEndsAt - Date.now()) / 1000));
    const mm = Math.floor(rem / 60);
    const ss = rem % 60;
    valEl.textContent = pad2(mm) + ':' + pad2(ss);
    valEl.classList.toggle('is-urgent', rem <= 180);
    const fill = $('#vault-timer-fill');
    if (fill) fill.style.width = Math.max(0, Math.min(100, (rem / total) * 100)) + '%';
    const pill = $('#vault-status-pill');
    const txt = $('#vault-status-text');
    if (pill && txt) {
      const open = rem > 0;
      pill.classList.toggle('is-open', open);
      pill.classList.toggle('is-closed', !open);
      txt.textContent = open ? t('lobbyStatusOpen') : t('lobbyStatusLocked');
    }
  }

  /* -------------------- Knockout Bracket Engine -------------------- */
  function sameTeam(a, b) {
    if (!a || !b) return !a && !b;
    return a.name === b.name && a.tag === b.tag;
  }

  function winnerOfMatch(m) {
    if (!m || m.status !== 'completed') return null;
    if (!m.a || !m.b) return null;
    if (m.scoreA === m.scoreB) return null;
    return m.scoreA > m.scoreB ? cloneJSON(m.a) : cloneJSON(m.b);
  }

  function reconcileBracketList(list) {
    // list layout: 0..3 QF, 4..5 SF, 6 GF
    const pairs = [
      [4, 0, 1],
      [5, 2, 3],
      [6, 4, 5]
    ];
    pairs.forEach(([idx, c1, c2]) => {
      const m = list[idx];
      if (!m) return;
      const newA = winnerOfMatch(list[c1]);
      const newB = winnerOfMatch(list[c2]);
      const changedA = !sameTeam(m.a, newA);
      const changedB = !sameTeam(m.b, newB);
      m.a = newA;
      m.b = newB;
      if (changedA || changedB) {
        // Downstream match invalidated -> cascade reset its score and completion state
        m.scoreA = 0;
        m.scoreB = 0;
        m.status = 'upcoming';
      } else if ((!m.a || !m.b) && m.status === 'completed') {
        m.scoreA = 0;
        m.scoreB = 0;
        m.status = 'upcoming';
      }
    });
    return list;
  }

  function bracketLabelFor(m) {
    if (m.round === 0) return t('qfRound');
    if (m.round === 1) return t('sfRound');
    return t('gfRound');
  }

  function renderBracket() {
    const wrap = $('#bracket-columns');
    if (!wrap) return;
    renderAdminSwitches();
    const b = state.bracket;
    const clickable = !!state.adminMode;
    const cols = [
      { round: 0, title: t('qfRound'), sub: '8 → 4 • Booyah Playoffs', matches: [b[0], b[1], b[2], b[3]] },
      { round: 1, title: t('sfRound'), sub: '4 → 2 • Knockout Series', matches: [b[4], b[5]] },
      { round: 2, title: t('gfRound'), sub: '2 Squads • Grand Final', matches: [b[6]] }
    ];

    wrap.innerHTML = cols.map(col => {
      return '<div class="bracket-col" data-round="' + col.round + '">' +
        '<div class="bracket-col-head"><div class="bcol-title">' + esc(col.title) + '</div><div class="bcol-sub">' + esc(col.sub) + '</div></div>' +
        '<div class="bracket-matches">' +
          col.matches.map(m => {
            const win = winnerOfMatch(m);
            const wA = !!win && !!m.a && sameTeam(win, m.a);
            const wB = !!win && !!m.b && sameTeam(win, m.b);
            const slotA = m.a
              ? '<div class="bm-team' + (wA ? ' is-winner' : (wB ? ' is-loser' : '')) + '"><span class="bm-tag">' + esc(m.a.tag) + '</span><span class="bm-name">' + esc(m.a.name) + '</span><span class="bm-score">' + m.scoreA + '</span></div>'
              : '<div class="bm-team is-tbd"><span class="bm-tag">?</span><span class="bm-name">' + esc(t('tbd')) + '</span><span class="bm-score">-</span></div>';
            const slotB = m.b
              ? '<div class="bm-team' + (wB ? ' is-winner' : (wA ? ' is-loser' : '')) + '"><span class="bm-tag">' + esc(m.b.tag) + '</span><span class="bm-name">' + esc(m.b.name) + '</span><span class="bm-score">' + m.scoreB + '</span></div>'
              : '<div class="bm-team is-tbd"><span class="bm-tag">?</span><span class="bm-name">' + esc(t('tbd')) + '</span><span class="bm-score">-</span></div>';

            const inner =
              '<div class="bm-top"><span>' + esc(m.id.toUpperCase()) + ' • ' + esc(m.map.split(' ')[0]) + '</span><span class="status-badge status-' + esc(m.status) + '">' + esc(statusLabel(m.status)) + '</span></div>' +
              '<div class="bm-teams">' + slotA + slotB + '</div>' +
              '<div class="bm-foot"><span>' + esc(m.a && m.b ? m.time : t('awaitingTeams')) + '</span>' + (clickable ? icon('crosshair') : '') + '</div>';

            if (clickable) {
              return '<div class="bracket-match-slot" data-match-slot="' + esc(m.id) + '">' +
                '<button type="button" class="bracket-match is-clickable is-' + esc(m.status) + '" data-edit-bracket="' + esc(m.id) + '" aria-label="' + esc((m.a ? m.a.name : t('tbdShort')) + ' vs ' + (m.b ? m.b.name : t('tbdShort')) + ' — ' + t('editHint')) + '">' + inner + '</button></div>';
            }
            return '<div class="bracket-match-slot" data-match-slot="' + esc(m.id) + '">' +
              '<div class="bracket-match is-' + esc(m.status) + '">' + inner + '</div></div>';
          }).join('') +
        '</div>' +
      '</div>';
    }).join('') + renderChampionColumn();

    scheduleBracketLines();
  }

  function renderChampionColumn() {
    const champ = winnerOfMatch(state.bracket[6]);
    let inner;
    if (champ) {
      inner =
        '<div class="ch-cup">' + goldCupSvg() + '</div>' +
        '<span class="ch-label">' + esc(t('officialChampion')) + '</span>' +
        '<div class="ch-name" id="champion-name">' + esc(champ.name) + '</div>' +
        '<span class="ch-tag">' + esc(champ.tag) + ' • BOOYAH</span>' +
        '<div class="ch-prize"><span>' + esc(t('prizeMoney')) + '</span><strong>' + fmtINR(D.GAME.prizes.first) + '</strong></div>' +
        '<p class="ch-sub">LAN Grand Finals • 16 Jan 2027</p>';
    } else {
      const gf = state.bracket[6];
      const finalists = [gf.a, gf.b].filter(Boolean).map(tm => esc(tm.name)).join(' vs ');
      inner =
        '<div class="ch-cup" style="opacity:.55">' + goldCupSvg() + '</div>' +
        '<span class="ch-label">' + esc(t('chRound')) + '</span>' +
        '<div class="ch-name" style="font-size:23px;color:var(--muted)" id="champion-name">' + esc(t('awaitingChampion')) + '</div>' +
        '<p class="ch-sub">' + (finalists ? finalists : esc(t('awaitingTeams'))) + '</p>';
    }
    return '<div class="bracket-col" data-round="3">' +
      '<div class="bracket-col-head"><div class="bcol-title" style="color:var(--gold-text)">' + esc(t('chRound')) + '</div><div class="bcol-sub">Booyah Trophy • ' + fmtINR(D.GAME.prizes.first) + '</div></div>' +
      '<div class="bracket-matches"><div class="champion-card' + (champ ? ' is-crowned' : '') + '" id="champion-card" data-champion="' + (champ ? esc(champ.name) : '') + '">' + inner + '</div></div>' +
    '</div>';
  }

  function goldCupSvg() {
    return '<svg viewBox="0 0 64 64" aria-hidden="true">' +
      '<path d="M18 6h28v8h10v8c0 10-6.5 17-15 19.5A15 15 0 0 1 35 50v5h10v5H19v-5h10v-5a15 15 0 0 1-6-8.5C14 40 8 33 8 22v-8h10V6zm-4 13v3c0 6 3.2 10.5 8 12.4A28 28 0 0 1 22 19h-8zm36 0h-8a28 28 0 0 1 0 15.4c4.8-1.9 8-6.4 8-12.4v-3z" fill="url(#goldGrad)"/>' +
      '<path d="M27 22h10l-2 9h4l-8 12 2-9h-4l-2-12z" fill="#3A2505"/>' +
    '</svg>';
  }

  let bracketLineRaf = null;
  function scheduleBracketLines() {
    if (bracketLineRaf) cancelAnimationFrame(bracketLineRaf);
    bracketLineRaf = requestAnimationFrame(() => {
      bracketLineRaf = null;
      drawBracketLines();
    });
  }

  function drawBracketLines() {
    const canvas = $('#bracket-canvas');
    const svg = $('#bracket-svg');
    if (!canvas || !svg || currentRoute !== 'bracket' || $('#view-bracket').hidden) return;
    const cRect = canvas.getBoundingClientRect();
    if (!cRect.width || !cRect.height) return;

    const cardEl = id => {
      const holder = canvas.querySelector('[data-match-slot="' + id + '"]');
      return holder ? (holder.querySelector('.bracket-match') || holder) : null;
    };
    const champEl = $('#champion-card');
    const edges = [
      ['qf-0', 'sf-0', 0], ['qf-1', 'sf-0', 0], ['qf-2', 'sf-1', 0], ['qf-3', 'sf-1', 0],
      ['sf-0', 'gf-0', 4], ['sf-1', 'gf-0', 4],
      ['gf-0', null, 6]
    ];
    let paths = '';
    edges.forEach(([fromId, toId, srcIdx]) => {
      const el1 = cardEl(fromId);
      const el2 = toId ? cardEl(toId) : champEl;
      if (!el1 || !el2) return;
      const r1 = el1.getBoundingClientRect();
      const r2 = el2.getBoundingClientRect();
      const x1 = r1.right - cRect.left;
      const y1 = r1.top - cRect.top + r1.height / 2;
      const x2 = r2.left - cRect.left;
      const y2 = r2.top - cRect.top + r2.height / 2;
      const midX = x1 + Math.max(10, (x2 - x1) / 2);
      const active = !!winnerOfMatch(state.bracket[srcIdx]);
      const color = active ? 'var(--accent)' : 'var(--border-strong)';
      const op = active ? '0.95' : '0.85';
      paths += '<path d="M ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' L ' + midX.toFixed(1) + ' ' + y1.toFixed(1) +
        ' L ' + midX.toFixed(1) + ' ' + y2.toFixed(1) + ' L ' + x2.toFixed(1) + ' ' + y2.toFixed(1) +
        '" fill="none" stroke="' + color + '" stroke-width="2" opacity="' + op + '"/>';
      paths += '<circle cx="' + x1.toFixed(1) + '" cy="' + y1.toFixed(1) + '" r="3" fill="' + color + '"/>';
    });
    svg.setAttribute('viewBox', '0 0 ' + cRect.width + ' ' + cRect.height);
    svg.innerHTML = paths;
  }

  /* -------------------- Unified Score Editor Modal -------------------- */
  let modalCtx = null;

  function openScoreModal(kind, id) {
    const list = kind === 'bracket' ? state.bracket : state.matches;
    const m = list.find(x => x.id === id);
    if (!m) return;
    modalCtx = {
      kind,
      id,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      status: m.status
    };
    renderScoreModalBody(m);
    const bd = $('#score-modal-backdrop');
    const opener = document.querySelector(kind === 'bracket' ? '[data-edit-bracket="' + id + '"]' : '[data-edit-custom="' + id + '"]');
    openLayer(bd, opener);
    setTimeout(() => { const c = $('#score-modal'); if (c) c.focus(); }, 25);
  }

  function closeScoreModal() {
    closeLayer($('#score-modal-backdrop'));
    modalCtx = null;
  }

  function renderScoreModalBody(m) {
    const body = $('#score-modal-body');
    const stage = $('#score-modal-stage');
    if (!body) return;
    if (stage) stage.textContent = modalCtx.kind === 'bracket' ? bracketLabelFor(m) : (t('stageGroup') + ' • ' + groupLabelText(m.group));

    const nameA = m.a ? m.a.name : t('tbd');
    const nameB = m.b ? m.b.name : t('tbd');
    const tagA = m.a ? m.a.tag : 'TBD';
    const tagB = m.b ? m.b.tag : 'TBD';

    body.innerHTML =
      '<div class="sm-matchup">' +
        '<div class="sm-team-box"><span class="sm-tag-big">' + esc(tagA) + '</span><span class="sm-name">' + esc(nameA) + '</span>' +
          '<div class="sm-stepper">' +
            '<button type="button" class="stepper-btn" data-sm-step="A:-1" aria-label="' + esc(t('scoreMinusAria')) + '">' + icon('minus') + '</button>' +
            '<span class="sm-val" id="sm-val-a">' + modalCtx.scoreA + '</span>' +
            '<button type="button" class="stepper-btn" data-sm-step="A:1" aria-label="' + esc(t('scorePlusAria')) + '">' + icon('plus') + '</button>' +
          '</div></div>' +
        '<div class="sm-vs">VS</div>' +
        '<div class="sm-team-box"><span class="sm-tag-big">' + esc(tagB) + '</span><span class="sm-name">' + esc(nameB) + '</span>' +
          '<div class="sm-stepper">' +
            '<button type="button" class="stepper-btn" data-sm-step="B:-1" aria-label="' + esc(t('scoreMinusAria')) + '">' + icon('minus') + '</button>' +
            '<span class="sm-val" id="sm-val-b">' + modalCtx.scoreB + '</span>' +
            '<button type="button" class="stepper-btn" data-sm-step="B:1" aria-label="' + esc(t('scorePlusAria')) + '">' + icon('plus') + '</button>' +
          '</div></div>' +
      '</div>' +

      '<div class="sm-status-label field-label" style="margin-top:18px">' + esc(t('modalStatusLabel')) + '</div>' +
      '<div class="sm-status-grid" role="group" aria-label="' + esc(t('modalStatusLabel')) + '">' +
        ['upcoming', 'live', 'completed'].map(st =>
          '<button type="button" class="status-opt' + (modalCtx.status === st ? ' is-active' : '') + '" data-sm-status="' + st + '" aria-pressed="' + String(modalCtx.status === st) + '">' + esc(statusLabel(st)) + '</button>'
        ).join('') +
      '</div>' +

      (modalCtx.kind === 'bracket' ? '<p class="sm-note">' + esc(t('modalCompletedNote')) + '</p>' : '') +
      (!m.a || !m.b ? '<div class="sm-warn" id="sm-tbd-warn">' + icon('info') + ' ' + esc(t('modalTbdWarn')) + '</div>' : '') +
      '<div class="sm-error" id="sm-error" role="alert" hidden></div>' +
      '<div class="sm-winner-preview" id="sm-winner-preview"></div>' +
      '<div class="sm-actions">' +
        '<button type="button" class="btn btn-ghost" id="sm-cancel-btn">' + esc(t('modalCancelBtn')) + '</button>' +
        '<button type="button" class="btn btn-accent" id="sm-save-btn">' + icon('check') + esc(t('modalSaveBtn')) + '</button>' +
      '</div>';

    $('#sm-cancel-btn').addEventListener('click', closeScoreModal);
    $('#sm-save-btn').addEventListener('click', saveScoreModal);
    $$('[data-sm-step]', body).forEach(btn => {
      btn.addEventListener('click', () => {
        const parts = btn.getAttribute('data-sm-step').split(':');
        const side = parts[0];
        const delta = Number(parts[1]);
        if (side === 'A') modalCtx.scoreA = clampInt(modalCtx.scoreA + delta, 0, 999, 0);
        else modalCtx.scoreB = clampInt(modalCtx.scoreB + delta, 0, 999, 0);
        updateScoreModalDynamic();
      });
    });
    $$('[data-sm-status]', body).forEach(btn => {
      btn.addEventListener('click', () => {
        modalCtx.status = btn.getAttribute('data-sm-status');
        $$('[data-sm-status]', body).forEach(b2 => {
          const on = b2 === btn;
          b2.classList.toggle('is-active', on);
          b2.setAttribute('aria-pressed', String(on));
        });
        updateScoreModalDynamic();
      });
    });
    updateScoreModalDynamic();
  }

  function updateScoreModalDynamic() {
    if (!modalCtx) return;
    const aEl = $('#sm-val-a'), bEl = $('#sm-val-b');
    if (aEl) aEl.textContent = modalCtx.scoreA;
    if (bEl) bEl.textContent = modalCtx.scoreB;
    const pv = $('#sm-winner-preview');
    if (pv) {
      const list = modalCtx.kind === 'bracket' ? state.bracket : state.matches;
      const m = list.find(x => x.id === modalCtx.id);
      if (modalCtx.status === 'completed' && m) {
        if (modalCtx.scoreA === modalCtx.scoreB) pv.textContent = '';
        else {
          const winner = modalCtx.scoreA > modalCtx.scoreB ? m.a : m.b;
          pv.textContent = winner ? ('🏆 ' + (lang === 'hi' ? 'विजेता' : 'Winner') + ': ' + winner.name) : '';
        }
      } else {
        pv.textContent = '';
      }
    }
  }

  function saveScoreModal() {
    if (!modalCtx) return;
    const ctx = modalCtx;
    const list = ctx.kind === 'bracket' ? state.bracket : state.matches;
    const m = list.find(x => x.id === ctx.id);
    if (!m) { closeScoreModal(); return; }

    const errBox = $('#sm-error');
    const showErr = msg => {
      if (errBox) { errBox.textContent = msg; errBox.hidden = false; }
      toast(msg, 'error');
    };

    if (ctx.kind === 'bracket' && (ctx.status === 'live' || ctx.status === 'completed') && (!m.a || !m.b)) {
      showErr(t('modalTbdErr'));
      return;
    }
    if (ctx.status === 'completed' && ctx.scoreA === ctx.scoreB) {
      showErr(t('modalTieErr'));
      return;
    }

    m.scoreA = ctx.scoreA;
    m.scoreB = ctx.scoreB;
    m.status = ctx.status;
    if (ctx.kind === 'bracket') {
      m.time = ctx.status === 'live' ? (lang === 'hi' ? 'लाइव' : 'LIVE') : (ctx.status === 'completed' ? (lang === 'hi' ? 'पूर्ण' : 'Completed') : (m.round === 0 ? '16:00 IST' : m.round === 1 ? '18:00 IST' : '20:30 IST'));
      reconcileBracketList(state.bracket);
    } else {
      m.time = ctx.status === 'live' ? 'LIVE' : (ctx.status === 'completed' ? 'FT' : (m.time === 'FT' || m.time === 'LIVE' ? '15:45 IST' : m.time));
      if (ctx.status === 'live' && !m.viewers) m.viewers = 15420;
      if (ctx.status === 'upcoming') m.viewers = 0;
    }

    saveState(true);
    closeScoreModal();
    if (currentRoute === 'tournaments') renderBroadcast();
    if (currentRoute === 'bracket') {
      renderBracket();
      renderGroupTabs($('#st-group-tabs'), state.ui.group, 'st-group');
    }

    if (ctx.status === 'completed') {
      const winner = winnerOfMatch(m);
      if (ctx.kind === 'bracket' && m.round === 2 && winner) {
        toast(t('championToast') + ' ' + winner.name, 'success');
      } else if (ctx.kind === 'bracket' && winner) {
        toast(winner.name + ' — ' + t('advancedToast'), 'success');
      } else {
        toast(t('scoreSavedToast'), 'success');
      }
    } else {
      toast(t('scoreSavedToast'), 'success');
    }
  }

  function resetBracket() {
    state.bracket = initialBracket();
    saveState(true);
    $('#bracket-reset-confirm').hidden = true;
    renderBracket();
    renderBroadcast();
    toast(t('resetDoneToast'), 'success');
  }

  /* -------------------- Standings, MVP & Calculator -------------------- */
  function renderStandingsTabsAndTable() {
    const tab = state.ui.stTab === 'mvp' ? 'mvp' : 'standings';
    const bSt = $('#tab-btn-standings'), bMv = $('#tab-btn-mvp');
    if (bSt) { bSt.classList.toggle('is-active', tab === 'standings'); bSt.setAttribute('aria-selected', String(tab === 'standings')); }
    if (bMv) { bMv.classList.toggle('is-active', tab === 'mvp'); bMv.setAttribute('aria-selected', String(tab === 'mvp')); }
    const inp = $('#standings-search');
    if (inp) {
      inp.placeholder = tab === 'mvp' ? t('searchMvpPh') : t('searchStPh');
      if (document.activeElement !== inp) inp.value = state.ui.stSearch || '';
    }
    renderStandingsTableOnly();
  }

  function sortTh(label, key, sortObj, numeric) {
    const sorted = sortObj.key === key;
    const arrow = sorted ? (sortObj.dir === 'asc' ? ' ↑' : ' ↓') : '';
    return '<th class="' + (numeric ? 'num' : '') + '" aria-sort="' + (sorted ? (sortObj.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '">' +
      '<button type="button" class="th-sort' + (sorted ? ' is-sorted' : '') + '" data-st-sort="' + esc(key) + '" aria-label="' + esc(label + ' — ' + t('sortAria')) + '">' +
        esc(label) + esc(arrow) +
      '</button></th>';
  }

  function renderStandingsTableOnly() {
    const table = $('#standings-table');
    const foot = $('#standings-footnote');
    if (!table) return;
    const q = String(state.ui.stSearch || '').trim().toLowerCase();
    const tab = state.ui.stTab === 'mvp' ? 'mvp' : 'standings';

    if (tab === 'standings') {
      const sort = state.ui.stSort || { key: 'total', dir: 'desc' };
      const rows = D.STANDINGS.filter(r =>
        (state.ui.group === 'ALL' || r.group === state.ui.group) &&
        (!q || r.squad.toLowerCase().includes(q) || r.tag.toLowerCase().includes(q) || r.group.toLowerCase().includes(q))
      ).map(r => Object.assign({}, r, { total: r.placePts + r.finishPts }));

      rows.sort((a, b) => {
        const dir = sort.dir === 'asc' ? 1 : -1;
        if (sort.key === 'squad') return a.squad.localeCompare(b.squad) * dir;
        const av = a[sort.key] != null ? a[sort.key] : a.total;
        const bv = b[sort.key] != null ? b[sort.key] : b.total;
        if (av !== bv) return (av - bv) * dir;
        return (b.wwcd - a.wwcd) || (b.finishPts - a.finishPts);
      });

      const head = '<thead><tr>' +
        '<th>' + esc(t('colRank')) + '</th>' +
        sortTh(t('colSquad'), 'squad', sort, false) +
        '<th>' + esc(t('colGroup')) + '</th>' +
        sortTh(t('colPlayed'), 'played', sort, true) +
        sortTh(t('colWwcd'), 'wwcd', sort, true) +
        sortTh(t('colPlacePts'), 'placePts', sort, true) +
        sortTh(t('colFinishPts'), 'finishPts', sort, true) +
        sortTh(t('colTotalPts'), 'total', sort, true) +
        '</tr></thead>';

      const body = rows.length
        ? rows.map((r, i) => {
            const rankCls = i === 0 ? ' top-1' : (i === 1 || i === 2) ? ' top-' + (i + 1) : '';
            return '<tr>' +
              '<td><span class="rank-num' + rankCls + '">#' + (i + 1) + '</span></td>' +
              '<td><div class="squad-cell"><span class="squad-tag-badge">' + esc(r.tag) + '</span><div class="squad-name-wrap"><span class="squad-name">' + esc(r.squad) + '</span><span class="squad-ign">4v4 • FF MAX</span></div></div></td>' +
              '<td><span class="grp-badge">' + esc(r.group) + '</span></td>' +
              '<td class="num">' + r.played + '</td>' +
              '<td class="num">' + r.wwcd + '</td>' +
              '<td class="num">' + r.placePts + '</td>' +
              '<td class="num">' + r.finishPts + '</td>' +
              '<td class="num"><span class="pts-total">' + r.total + '</span></td>' +
            '</tr>';
          }).join('')
        : '<tr><td colspan="8" class="empty-cell">' + esc(t('noSearchResults')) + '</td></tr>';

      table.innerHTML = head + '<tbody>' + body + '</tbody>';
      if (foot) { foot.textContent = t('brFootnote'); foot.hidden = false; }
    } else {
      const sort = state.ui.mvpSort || { key: 'finishes', dir: 'desc' };
      const rows = D.MVP.filter(r =>
        (state.ui.group === 'ALL' || r.group === state.ui.group) &&
        (!q || r.ign.toLowerCase().includes(q) || r.squad.toLowerCase().includes(q) || r.tag.toLowerCase().includes(q))
      ).slice();

      rows.sort((a, b) => {
        const dir = sort.dir === 'asc' ? 1 : -1;
        if (sort.key === 'ign') return a.ign.localeCompare(b.ign) * dir;
        return ((a[sort.key] || 0) - (b[sort.key] || 0)) * dir;
      });

      const head = '<thead><tr>' +
        '<th>' + esc(t('colRank')) + '</th>' +
        sortTh(t('colIgn'), 'ign', sort, false) +
        '<th>' + esc(t('colGroup')) + '</th>' +
        sortTh(t('colFinishes'), 'finishes', sort, true) +
        sortTh(t('colKD'), 'kd', sort, true) +
        sortTh(t('colAvgDmg'), 'avg', sort, true) +
        '</tr></thead>';

      const body = rows.length
        ? rows.map((r, i) => {
            const rankCls = i === 0 ? ' top-1' : (i === 1 || i === 2) ? ' top-' + (i + 1) : '';
            return '<tr' + (i === 0 ? ' class="mvp-row-top"' : '') + '>' +
              '<td><span class="rank-num' + rankCls + '">#' + (i + 1) + '</span></td>' +
              '<td><div class="squad-cell"><span class="squad-tag-badge">' + (i === 0 ? '👑 ' : '') + esc(r.tag) + '</span><div class="squad-name-wrap"><span class="squad-name">' + esc(r.ign) + '</span><span class="squad-ign">' + esc(r.squad) + '</span></div></div></td>' +
              '<td><span class="grp-badge">' + esc(r.group) + '</span></td>' +
              '<td class="num" style="color:var(--accent-text);font-weight:700">' + r.finishes + '</td>' +
              '<td class="num">' + r.kd.toFixed(2) + '</td>' +
              '<td class="num">' + r.avg.toLocaleString('en-IN') + '</td>' +
            '</tr>';
          }).join('')
        : '<tr><td colspan="6" class="empty-cell">' + esc(t('noSearchResults')) + '</td></tr>';

      table.innerHTML = head + '<tbody>' + body + '</tbody>';
      if (foot) foot.hidden = true;
    }
  }

  function renderCalculator() {
    const card = $('#calc-card');
    if (!card) return;
    const rank = clampInt(state.ui.calcRank, 1, 16, 1);
    const finishes = clampInt(state.ui.calcFinishes, 0, 48, 0);
    state.ui.calcRank = rank;
    state.ui.calcFinishes = finishes;
    const placePts = D.GAME.pointsTable[rank] || 0;

    card.innerHTML =
      '<div class="calc-head"><div class="calc-icon">' + icon('trophy') + '</div><div><div class="calc-title-text">' + esc(t('calcTitle')) + '</div><p class="muted-text" style="font-size:12px">' + esc(t('calcSub')) + '</p></div></div>' +
      '<div class="field-group" style="margin-top:16px;margin-bottom:14px"><span class="field-label">' + esc(t('calcRankLabel')) + '</span>' +
        '<div class="rank-pills">' +
          Array.from({ length: 16 }, (_, i) => i + 1).map(r =>
            '<button type="button" class="rank-pill' + (r === rank ? ' is-active' : '') + '" data-calc-rank="' + r + '" aria-pressed="' + String(r === rank) + '">#' + r + '</button>'
          ).join('') +
        '</div>' +
      '</div>' +
      '<div class="field-group" style="margin-bottom:6px"><span class="field-label">' + esc(t('calcFinishesLabel')) + '</span>' +
        '<div class="calc-stepper">' +
          '<button type="button" class="stepper-btn" data-calc-fin="-1" aria-label="Decrease finishes" ' + (finishes <= 0 ? 'disabled' : '') + '>' + icon('minus') + '</button>' +
          '<span class="stepper-val" id="calc-fin-val">' + finishes + '</span>' +
          '<button type="button" class="stepper-btn" data-calc-fin="1" aria-label="Increase finishes" ' + (finishes >= 48 ? 'disabled' : '') + '>' + icon('plus') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="calc-breakdown">' +
        '<div class="cb-row"><span>' + esc(t('calcPlacePts')) + '</span><strong id="calc-place-out">' + placePts + '</strong></div>' +
        '<div class="cb-row"><span>' + esc(t('calcFinishPts')) + '</span><strong id="calc-fin-out">' + (finishes * 1) + '</strong></div>' +
        '<div class="cb-row cb-total"><span>' + esc(t('calcTotalPts')) + '</span><strong id="calc-total-out">' + (placePts + finishes) + '</strong></div>' +
      '</div>' +
      '<div class="field-group" style="margin-top:18px;margin-bottom:0"><span class="field-label" style="font-size:11.5px">' + esc(t('calcSystem')) + '</span>' +
        '<div class="points-table-grid">' +
          Array.from({ length: 16 }, (_, i) => i + 1).map(r =>
            '<div class="pt-cell' + (r === rank ? ' is-hi' : '') + '" data-pt-cell="' + r + '">#' + r + '<strong>' + (D.GAME.pointsTable[r] || 0) + '</strong></div>'
          ).join('') +
        '</div>' +
      '</div>' +
      '<p class="hint-text" style="margin-top:12px">' + esc(t('calcFormulaNote')) + '</p>';
  }

  function updateCalculator() {
    const rank = clampInt(state.ui.calcRank, 1, 16, 1);
    const finishes = clampInt(state.ui.calcFinishes, 0, 48, 0);
    state.ui.calcRank = rank;
    state.ui.calcFinishes = finishes;
    const placePts = D.GAME.pointsTable[rank] || 0;
    const pv = $('#calc-fin-val'), po = $('#calc-place-out'), fo = $('#calc-fin-out'), to = $('#calc-total-out');
    if (!pv) { renderCalculator(); return; }
    pv.textContent = finishes;
    po.textContent = placePts;
    fo.textContent = finishes;
    to.textContent = placePts + finishes;
    $$('#calc-card [data-calc-rank]').forEach(btn => {
      const on = Number(btn.getAttribute('data-calc-rank')) === rank;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    $$('#calc-card [data-pt-cell]').forEach(cell => {
      cell.classList.toggle('is-hi', Number(cell.getAttribute('data-pt-cell')) === rank);
    });
    const minus = $('#calc-card [data-calc-fin="-1"]'), plus = $('#calc-card [data-calc-fin="1"]');
    if (minus) minus.disabled = finishes <= 0;
    if (plus) plus.disabled = finishes >= 48;
    saveState();
  }

  /* -------------------- Registration & Wallet Checkout -------------------- */
  const REG_FIELD_MAP = {
    squadName: '#reg-squad',
    tag: '#reg-tag',
    igl: '#reg-igl',
    uid: '#reg-uid',
    p2: '#reg-p2',
    p3: '#reg-p3',
    p4: '#reg-p4',
    sub: '#reg-sub',
    contact: '#reg-contact'
  };

  function restoreRegDraftInputs() {
    Object.keys(REG_FIELD_MAP).forEach(k => {
      const el = $(REG_FIELD_MAP[k]);
      if (el) el.value = state.ui.regDraft[k] || '';
    });
  }

  function readRegFormIntoDraft() {
    Object.keys(REG_FIELD_MAP).forEach(k => {
      const el = $(REG_FIELD_MAP[k]);
      if (el) state.ui.regDraft[k] = el.value;
    });
    state.ui.regGroup = ($('#reg-group-select') && $('#reg-group-select').value) || 'auto';
    saveState();
  }

  function renderRegGroupOptions() {
    const sel = $('#reg-group-select');
    if (!sel) return;
    let opts = '<option value="auto">' + esc(t('autoGroupOption')) + '</option>';
    GROUPS.forEach(g => {
      const left = freeSlots(g);
      opts += '<option value="' + g + '">' + esc(groupLabelText(g)) + ' — ' + left + '/12 ' + esc(t('slotsLeft')) + (left === 0 ? ' (' + esc(lang === 'hi' ? 'भर गया' : 'Full') + ')' : '') + '</option>';
    });
    sel.innerHTML = opts;
    sel.value = state.ui.regGroup || 'auto';
  }

  function resolveTargetGroup(choice) {
    if (choice && choice !== 'auto' && GROUPS.includes(choice)) {
      return freeSlots(choice) > 0 ? choice : null;
    }
    let best = null, bestFree = -1;
    GROUPS.forEach(g => {
      const f = freeSlots(g);
      if (f > bestFree) { bestFree = f; best = g; }
    });
    return bestFree > 0 ? best : null;
  }

  function checkoutCalc() {
    const bonusApplied = Math.min(state.wallet.bonus, BONUS_CAP, FEE);
    const depositDeduct = FEE - bonusApplied;
    const sufficient = state.wallet.deposit >= depositDeduct;
    const shortfall = sufficient ? 0 : (depositDeduct - state.wallet.deposit);
    return {
      fee: FEE,
      bonusApplied,
      depositDeduct,
      usable: state.wallet.deposit + Math.min(state.wallet.bonus, BONUS_CAP, FEE),
      depositAfter: Math.max(0, state.wallet.deposit - depositDeduct),
      bonusAfter: Math.max(0, state.wallet.bonus - bonusApplied),
      sufficient,
      shortfall
    };
  }

  function renderCheckoutSummary() {
    const box = $('#checkout-summary');
    if (!box) return;
    const c = checkoutCalc();
    box.innerHTML =
      '<div class="co-head">' + esc(t('checkoutTitle')) + '</div>' +
      '<div class="co-game-row"><strong>Free Fire MAX</strong><span class="ff-pill">FF MAX • 4v4</span></div>' +
      '<div class="co-line"><span>' + esc(t('checkoutGame')) + '</span><span class="co-val">Free Fire MAX</span></div>' +
      '<div class="co-line co-line-strong"><span>' + esc(t('checkoutFee')) + '</span><span class="co-val">' + fmtINR(c.fee) + '</span></div>' +
      '<div class="co-divider"></div>' +
      '<div class="co-line"><span>' + esc(t('checkoutDeposit')) + '</span><span class="co-val">' + fmtINR(state.wallet.deposit) + '</span></div>' +
      '<div class="co-line"><span>' + esc(t('checkoutBonus')) + '</span><span class="co-val">' + fmtINR(state.wallet.bonus) + '</span></div>' +
      '<div class="co-line"><span>' + esc(t('checkoutUsable')) + '</span><span class="co-val">' + fmtINR(c.usable) + '</span></div>' +
      '<div class="co-divider"></div>' +
      '<div class="co-line co-deduct"><span>' + esc(t('checkoutBonusApplied')) + '</span><span class="co-val">-' + fmtINR(c.bonusApplied) + '</span></div>' +
      '<div class="co-line co-deduct"><span>' + esc(t('checkoutDepositDeduct')) + '</span><span class="co-val">-' + fmtINR(c.depositDeduct) + '</span></div>' +
      '<div class="co-line"><span>' + esc(t('checkoutAfter')) + '</span><span class="co-val">' + (c.sufficient ? fmtINR(c.depositAfter + c.bonusAfter) : '—') + '</span></div>' +
      (c.sufficient
        ? '<div class="co-status ok"><strong>✓ ' + esc(t('sufficientMsg')) + '</strong></div>'
        : '<div class="co-status warn" id="checkout-insufficient"><strong>' + esc(t('insufficientTitle')) + '</strong>' + esc(t('insufficientDesc')) +
          '<span class="co-shortfall">' + esc(t('shortfallLabel')) + ': ' + fmtINR(c.shortfall) + '</span></div>') +
      '<p class="co-rule-note">' + esc(t('bonusCapNote')) + '</p>' +
      (c.sufficient ? '' : '<div class="co-actions"><button type="button" class="btn btn-outline btn-sm" data-go-wallet-deposit="1">' + icon('wallet') + esc(t('ctaWallet')) + '</button></div>');
  }

  function generatePassId() {
    let num = Math.max(501, state.nextPassNum || 501);
    let candidate = 'CZ-FF-' + num;
    while (state.squads.some(s => s.passId === candidate) || candidate === D.GAME.demoPass) {
      num++;
      candidate = 'CZ-FF-' + num;
    }
    state.nextPassNum = num + 1;
    return candidate;
  }

  function makeRef(prefix) {
    let ref;
    do {
      ref = prefix + '-' + (1000 + Math.floor(Math.random() * 9000));
    } while (state.transactions.some(tx => tx.refId === ref));
    return ref;
  }

  function validateRegForm(draft) {
    const errors = [];
    const invalidIds = [];
    const add = (msg, sel) => { errors.push(msg); invalidIds.push(sel); };

    if (!draft.squadName || draft.squadName.trim().length < 3) add(t('errSquadName'), '#reg-squad');
    const tag = (draft.tag || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2,4}$/.test(tag)) {
      add(t('errClanTag'), '#reg-tag');
    } else if (state.squads.some(s => s.tag.toUpperCase() === tag)) {
      add(t('errDuplicate'), '#reg-tag');
    }
    if (!draft.igl || draft.igl.trim().length < 2) add(t('errIgl'), '#reg-igl');
    if (!/^\d{6,12}$/.test((draft.uid || '').trim())) add(t('errUid'), '#reg-uid');
    if (!draft.p2 || !draft.p2.trim() || !draft.p3 || !draft.p3.trim() || !draft.p4 || !draft.p4.trim()) add(t('errPlayer'), '#reg-p2');
    if (!draft.contact || draft.contact.trim().length < 5) add(t('errContact'), '#reg-contact');

    Object.values(REG_FIELD_MAP).forEach(sel => {
      const el = $(sel);
      if (el) el.classList.remove('is-invalid');
    });
    invalidIds.forEach(sel => { const el = $(sel); if (el) el.classList.add('is-invalid'); });

    const errBox = $('#reg-errors');
    if (errors.length) {
      if (errBox) {
        errBox.innerHTML = '<ul>' + errors.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul>';
        errBox.hidden = false;
      }
      const first = $(invalidIds[0]);
      if (first) first.focus();
      return false;
    }
    if (errBox) { errBox.hidden = true; errBox.innerHTML = ''; }
    return true;
  }

  function handleRegSubmit(e) {
    if (e) e.preventDefault();
    readRegFormIntoDraft();
    const draft = state.ui.regDraft;

    if (!validateRegForm(draft)) return;

    const choice = state.ui.regGroup || 'auto';
    const group = resolveTargetGroup(choice);
    if (!group) {
      const errBox = $('#reg-errors');
      if (errBox) { errBox.innerHTML = '<ul><li>' + esc(t('errFull')) + '</li></ul>'; errBox.hidden = false; }
      toast(t('errFull'), 'error');
      return;
    }

    const c = checkoutCalc();
    if (!c.sufficient) {
      state.ui.pendingShortfall = c.shortfall;
      saveState(true);
      toast(t('depositRedirectToast'), 'warn');
      navigate('wallet');
      setTimeout(() => {
        const dep = $('#deposit-panel');
        if (dep) dep.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const amt = $('#dep-amount');
        if (amt) amt.focus({ preventScroll: true });
      }, 120);
      return;
    }

    // Deduct exact bonus then deposit
    state.wallet.bonus -= c.bonusApplied;
    state.wallet.deposit -= c.depositDeduct;

    const occupied = state.squads.filter(s => s.group === group).map(s => s.slot);
    let slot = 1;
    while (occupied.includes(slot) && slot <= SLOTS_PER_GROUP) slot++;
    if (slot > SLOTS_PER_GROUP) slot = freeSlots(group) > 0 ? slot : 1;

    const tag = draft.tag.trim().toUpperCase();
    const igl = draft.igl.trim();
    const passId = generatePassId();
    const squad = {
      id: 'usr-' + Date.now() + '-' + Math.floor(Math.random() * 999),
      squadName: draft.squadName.trim(),
      tag,
      gameId: 'freefire',
      igl,
      uid: draft.uid.trim(),
      players: [igl, draft.p2.trim(), draft.p3.trim(), draft.p4.trim()],
      sub: (draft.sub || '').trim(),
      contact: draft.contact.trim(),
      group,
      slot,
      passId,
      paidDeposit: c.depositDeduct,
      paidBonus: c.bonusApplied,
      paidByUser: true,
      createdAt: Date.now()
    };
    state.squads.push(squad);

    const feeTx = {
      refId: makeRef('ENT'),
      type: 'entry',
      bucket: 'deposit',
      descKey: 'descEntryPrefix',
      customDesc: squad.squadName + ' [' + group + ']',
      amount: -FEE,
      split: { deposit: c.depositDeduct, bonus: c.bonusApplied },
      status: 'success',
      ts: Date.now()
    };
    state.transactions.unshift(feeTx);

    state.ui.regDraft = { squadName: '', tag: '', igl: '', uid: '', p2: '', p3: '', p4: '', sub: '', contact: '' };
    state.ui.pendingShortfall = 0;
    state.ui.lastIssuedPass = passId;

    restoreRegDraftInputs();
    const errBox = $('#reg-errors');
    if (errBox) { errBox.hidden = true; errBox.innerHTML = ''; }

    saveState(true);
    renderHeaderWallet();
    renderRegGroupOptions();
    renderCheckoutSummary();
    renderIssuedPass();
    renderGroupTabs($('#hub-group-tabs'), state.ui.group, 'hub-group', true);
    renderGroupTabs($('#st-group-tabs'), state.ui.group, 'st-group');
    $('#reg-squads-count').textContent = state.squads.length + ' / ' + D.GAME.totalSlots;

    toast(t('checkoutSuccessToast'), 'success');
    setTimeout(() => {
      const wrap = $('#issued-pass-wrap');
      if (wrap && !wrap.hidden) wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function barcodeSvg(code) {
    let bars = '';
    let x = 0;
    for (let i = 0; i < code.length; i++) {
      const n = code.charCodeAt(i);
      for (let b = 0; b < 3; b++) {
        const w = ((n >> b) & 1) ? 4 : 2;
        bars += '<rect x="' + x + '" y="0" width="' + w + '" height="38" fill="currentColor"/>';
        x += w + 2;
      }
    }
    return '<svg class="pt-barcode" viewBox="0 0 ' + x + ' 38" preserveAspectRatio="none" aria-hidden="true">' + bars + '</svg>';
  }

  function renderIssuedPass() {
    const wrap = $('#issued-pass-wrap');
    if (!wrap) return;
    const passId = state.ui.lastIssuedPass;
    const s = passId ? state.squads.find(x => x.passId === passId) : null;
    if (!s) {
      wrap.hidden = true;
      wrap.innerHTML = '';
      return;
    }
    wrap.hidden = false;
    wrap.innerHTML =
      '<div class="pass-ticket" data-pass-id="' + esc(s.passId) + '">' +
        '<div class="pt-left">' +
          '<div class="pt-badge">' + icon('trophy') + ' ' + esc(t('passTicketBadge')) + '</div>' +
          '<div class="pt-squad-name">' + esc(s.squadName) + '</div>' +
          '<span class="pt-tag">[' + esc(s.tag) + ']</span>' +
          '<div class="pt-igl">' + esc(t('iglShort')) + ': ' + esc(s.igl) + ' • Free Fire MAX</div>' +
        '</div>' +
        '<div class="pt-mid">' +
          '<div><span class="pt-label">' + esc(t('groupLabel')) + '</span><span class="pt-val">' + esc(groupLabelText(s.group)) + '</span></div>' +
          '<div><span class="pt-label">' + esc(t('slotLabel')) + '</span><span class="pt-val">#' + esc(s.slot) + ' / 12</span></div>' +
          '<div style="grid-column:1/-1"><span class="pt-label">' + esc(t('passIdLabel')) + '</span><span class="pt-val pt-pass-code" id="issued-pass-code">' + esc(s.passId) + '</span></div>' +
        '</div>' +
        '<div class="pt-right">' +
          barcodeSvg(s.passId) +
          '<div class="pt-actions">' +
            '<button type="button" class="btn btn-accent btn-sm" data-unlock-pass="' + esc(s.passId) + '">' + icon('unlock') + esc(t('unlockRoomDirect')) + '</button>' +
            '<button type="button" class="btn btn-outline btn-xs" data-copy-text="' + esc(s.passId) + '">' + icon('copy') + esc(t('copy')) + '</button>' +
            '<button type="button" class="btn btn-ghost btn-xs" id="reg-another-btn">' + esc(t('regAnotherBtn')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* -------------------- Registered Squads Drawer -------------------- */
  let pendingRemoveSquadId = null;

  function openSquadsDrawer() {
    closeDrawer('mobile');
    pendingRemoveSquadId = null;
    renderSquadsDrawer();
    const inp = $('#squads-search');
    if (inp) inp.value = state.ui.squadsDrawerSearch || '';
    openLayer($('#squads-drawer'), document.activeElement);
  }

  function closeDrawer(which) {
    closeLayer($('#' + which + '-drawer'));
  }

  function renderSquadsDrawer() {
    const listBox = $('#squads-list');
    if (!listBox) return;
    const tabBox = $('#squads-group-tabs');
    if (tabBox) {
      tabBox.innerHTML = ALL_GROUPS.map(g =>
        '<button type="button" class="group-tab' + (state.ui.squadsDrawerGroup === g ? ' is-active' : '') + '" data-sq-group="' + g + '">' + esc(g === 'ALL' ? t('allGroups') : groupLabelText(g)) + '</button>'
      ).join('');
    }

    const q = String(state.ui.squadsDrawerSearch || '').trim().toLowerCase();
    const rows = state.squads.filter(s =>
      (state.ui.squadsDrawerGroup === 'ALL' || s.group === state.ui.squadsDrawerGroup) &&
      (!q || s.squadName.toLowerCase().includes(q) || s.tag.toLowerCase().includes(q) || s.passId.toLowerCase().includes(q) || s.igl.toLowerCase().includes(q))
    ).slice().sort((a, b) => a.group.localeCompare(b.group) || a.slot - b.slot);

    if (!rows.length) {
      listBox.innerHTML = '<div class="empty-state">' + esc(t('emptySquads')) + '</div>';
      return;
    }

    listBox.innerHTML = rows.map(s => {
      const confirming = pendingRemoveSquadId === s.id;
      const actionsHtml = confirming
        ? '<div class="confirm-inline"><span style="font-size:12px;font-weight:700;color:var(--crimson-text)">' + esc(t('confirmRemove')) + '</span>' +
            '<button type="button" class="btn btn-danger btn-xs" data-confirm-remove="' + esc(s.id) + '">OK</button>' +
            '<button type="button" class="btn btn-ghost btn-xs" data-cancel-remove="' + esc(s.id) + '">' + esc(t('cancelBtn')) + '</button></div>'
        : '<button type="button" class="btn btn-outline btn-xs danger-text" data-remove-squad="' + esc(s.id) + '">' + icon('trash') + esc(t('removeBtn')) + '</button>';

      return '<div class="squad-row-card" data-squad-card="' + esc(s.id) + '">' +
        '<div class="src-head"><div class="src-name"><span class="src-tag">' + esc(s.tag) + '</span><span>' + esc(s.squadName) + '</span></div><span class="grp-badge">' + esc(s.group) + '</span></div>' +
        '<div class="src-pass"><span>' + esc(s.passId) + '</span><button type="button" class="icon-btn-sm" data-copy-text="' + esc(s.passId) + '" aria-label="' + esc(t('copy') + ' ' + s.passId) + '">' + icon('copy') + '</button></div>' +
        '<div class="src-meta">' +
          '<span>' + esc(t('slotLabel')) + ': <strong>#' + s.slot + '/12</strong></span>' +
          '<span>' + esc(t('iglShort')) + ': <strong>' + esc(s.igl) + '</strong></span>' +
          '<span>UID: ' + esc(s.uid) + '</span>' +
        '</div>' +
        '<div class="src-players">' + s.players.map(p => esc(p)).join(' • ') + (s.sub ? ' (Sub: ' + esc(s.sub) + ')' : '') + '</div>' +
        '<div class="src-actions">' +
          (s.paidByUser
            ? '<span class="refund-chip">' + icon('check') + ' ' + esc(t('refundBadge')) + ' ' + fmtINR((s.paidDeposit || 0) + (s.paidBonus || 0)) + '</span>'
            : '<span class="refund-chip no-refund">Seed • ' + esc(groupLabelText(s.group)) + '</span>') +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
            '<button type="button" class="btn btn-ghost btn-xs" data-unlock-pass="' + esc(s.passId) + '">' + icon('unlock') + esc(t('roomIdLabel')) + '</button>' +
            actionsHtml +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function removeSquadById(id) {
    const idx = state.squads.findIndex(s => s.id === id);
    if (idx < 0) return;
    const s = state.squads[idx];
    if (s.paidByUser) {
      const dAmt = Number(s.paidDeposit) || 0;
      const bAmt = Number(s.paidBonus) || 0;
      state.wallet.deposit += dAmt;
      state.wallet.bonus += bAmt;
      state.transactions.unshift({
        refId: makeRef('REF'),
        type: 'entry',
        bucket: 'deposit',
        descKey: 'descRefundPrefix',
        customDesc: s.squadName,
        amount: dAmt + bAmt,
        status: 'success',
        ts: Date.now()
      });
      toast(t('squadRefundToast'), 'success');
    } else {
      toast(t('squadRemovedToast'), 'info');
    }
    state.squads.splice(idx, 1);
    if (state.ui.lastIssuedPass === s.passId) state.ui.lastIssuedPass = null;
    pendingRemoveSquadId = null;

    saveState(true);
    renderHeaderWallet();
    renderSquadsDrawer();
    renderIssuedPass();
    renderCheckoutSummary();
    renderGroupTabs($('#hub-group-tabs'), state.ui.group, 'hub-group', true);
    renderGroupTabs($('#st-group-tabs'), state.ui.group, 'st-group');
    if (currentRoute === 'register') {
      renderRegGroupOptions();
      $('#reg-squads-count').textContent = state.squads.length + ' / ' + D.GAME.totalSlots;
    }
    if (currentRoute === 'tournaments') renderHub();
    if (currentRoute === 'wallet') renderWallet();
  }

  function exportSquadsJson() {
    try {
      const payload = {
        tournament: 'ClutchZone 2026 — Free Fire MAX Masters',
        game: 'Free Fire MAX',
        exportedAt: new Date().toISOString(),
        totalSlots: D.GAME.totalSlots,
        squads: state.squads
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'clutchzone-ffmax-squads.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* noop */ } }, 1000);
      toast('Manifest JSON downloaded.', 'success');
    } catch (e) {
      toast(t('copyFallbackToast'), 'warn');
    }
  }

  /* -------------------- Wallet -------------------- */
  const TX_TYPES = [
    { id: 'all', key: 'txFilterAll' },
    { id: 'deposit', key: 'txFilterDeposit' },
    { id: 'entry', key: 'txFilterEntry' },
    { id: 'winning', key: 'txFilterWinning' },
    { id: 'withdrawal', key: 'txFilterWithdrawal' }
  ];
  let prefillDepositAmount = null;

  function decorativeQrSvg() {
    let rects = '';
    // deterministic pseudo-QR matrix (decorative art only)
    const size = 21;
    const finder = (x, y, ox, oy) => x >= ox && x < ox + 7 && y >= oy && y < oy + 7 &&
      (x === ox || x === ox + 6 || y === oy || y === oy + 6 || (x >= ox + 2 && x <= ox + 4 && y >= oy + 2 && y <= oy + 4));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const inFinder = finder(x, y, 0, 0) || finder(x, y, 14, 0) || finder(x, y, 0, 14);
        const inFinderWhite = (x < 8 && y < 8) || (x >= 13 && y < 8) || (x < 8 && y >= 13);
        let on = false;
        if (inFinder) on = true;
        else if (!inFinderWhite) on = ((x * 7 + y * 13 + x * y * 3) % 5) < 2;
        if (on) rects += '<rect x="' + (x * 10) + '" y="' + (y * 10) + '" width="10" height="10" fill="#11151C"/>';
      }
    }
    return '<svg class="qr-svg" viewBox="-10 -10 230 230" aria-hidden="true"><rect x="-10" y="-10" width="230" height="230" fill="#FFFFFF"/>' + rects + '</svg>';
  }

  function renderWallet() {
    if (prefillDepositAmount != null) {
      const inp = $('#dep-amount');
      if (inp) inp.value = String(prefillDepositAmount);
      prefillDepositAmount = null;
    } else if (state.ui.pendingShortfall > 0) {
      const inp = $('#dep-amount');
      if (inp && !inp.dataset.touched) inp.value = String(Math.max(10, state.ui.pendingShortfall));
    }
    renderWalletBalancesAndTx();
    renderDepositMethodUI();
    syncPresetHighlight();
    renderWalletWarning();
    updatePromoBadge();
    updateWdDestUi();
  }

  function renderWalletBalancesAndTx() {
    const grid = $('#balance-grid');
    if (grid) {
      const w = state.wallet;
      const total = w.deposit + w.winning + w.bonus;
      grid.innerHTML =
        '<div class="balance-card bal-total"><div class="bc-top"><span class="bc-label">' + esc(t('balTotal')) + '</span><span class="bc-icon">' + icon('wallet') + '</span></div><div class="bc-value" id="bal-total-val">' + fmtINR(total) + '</div><p class="bc-sub">' + esc(t('balTotalSub')) + '</p></div>' +
        '<div class="balance-card bal-deposit"><div class="bc-top"><span class="bc-label">' + esc(t('balDeposit')) + '</span><span class="bc-icon">' + icon('wallet') + '</span></div><div class="bc-value" id="bal-deposit-val">' + fmtINR(w.deposit) + '</div><p class="bc-sub">' + esc(t('balDepositSub')) + '</p></div>' +
        '<div class="balance-card bal-winning"><div class="bc-top"><span class="bc-label">' + esc(t('balWinning')) + '</span><span class="bc-icon">' + icon('trophy') + '</span></div><div class="bc-value" id="bal-winning-val">' + fmtINR(w.winning) + '</div><p class="bc-sub">' + esc(t('balWinningSub')) + '</p></div>' +
        '<div class="balance-card bal-bonus"><div class="bc-top"><span class="bc-label">' + esc(t('balBonus')) + '</span><span class="bc-icon">' + icon('medal') + '</span></div><div class="bc-value" id="bal-bonus-val">' + fmtINR(w.bonus) + '</div><p class="bc-sub">' + esc(t('balBonusSub')) + '</p></div>';
    }
    const wdAvail = $('#wd-available-amt');
    if (wdAvail) wdAvail.textContent = fmtINR(state.wallet.winning);
    renderHeaderWallet();
    renderWalletWarning();
    renderTxFiltersAndTable();
    if (currentRoute === 'register') renderCheckoutSummary();
  }

  function renderWalletWarning() {
    const banner = $('#wallet-checkout-warning');
    if (!banner) return;
    if (!(state.ui.pendingShortfall > 0)) {
      banner.hidden = true;
      banner.innerHTML = '';
      return;
    }
    const c = checkoutCalc();
    banner.hidden = false;
    const resolved = c.sufficient;
    banner.style.borderColor = resolved ? 'var(--emerald-border)' : '';
    banner.style.background = resolved ? 'var(--emerald-soft)' : '';

    banner.innerHTML =
      '<div class="wcw-inner">' +
        '<div class="wcw-left">' +
          '<div class="wcw-icon">' + icon(resolved ? 'check' : 'alert') + '</div>' +
          '<div>' +
            '<div class="wcw-title" id="wcw-title" style="' + (resolved ? 'color:var(--emerald-text)' : '') + '">' + esc(resolved ? t('regDraftBannerTitle') : t('insufficientTitle')) + '</div>' +
            '<p class="wcw-text">' + esc(resolved ? t('sufficientMsg') + ' ' + t('regDraftBannerDesc') : t('insufficientDesc')) + '</p>' +
            (resolved ? '' : '<span class="wcw-short">' + esc(t('shortfallLabel')) + ': ' + fmtINR(c.shortfall) + ' • ' + esc(t('regSavedDraftNote')) + '</span>') +
          '</div>' +
        '</div>' +
        '<div class="wcw-actions">' +
          (!resolved ? '<button type="button" class="btn btn-accent btn-sm" id="wcw-open-dep" data-fill-shortfall="' + c.shortfall + '">₹' + Math.max(10, c.shortfall) + ' ' + esc(t('depTitle')) + '</button>' : '') +
          '<button type="button" class="btn btn-outline btn-sm" id="wcw-back-reg" data-back-to-reg="1">' + icon('arrow-right') + esc(t('backToRegBtn')) + '</button>' +
          '<button type="button" class="icon-btn-sm" data-dismiss-wc-warning="1" aria-label="' + esc(t('closeBtn')) + '">' + icon('x') + '</button>' +
        '</div>' +
      '</div>';
  }

  function renderDepositMethodUI() {
    const method = state.ui.depMethod || 'upi';
    $$('.method-btn').forEach(btn => {
      const on = btn.getAttribute('data-method') === method;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    const detail = $('#dep-method-detail');
    if (!detail) return;
    if (method === 'qr') {
      detail.innerHTML = '<div class="method-info-box"><div class="qr-demo-wrap">' +
        '<div style="display:flex;flex-direction:column;align-items:center;gap:8px">' +
          '<img src="assets/img/upi-qr.svg" alt="UPI QR - pallugamer@naviaxis" class="qr-svg" width="210" height="210" style="background:#fff;padding:8px;border-radius:10px">' +
          '<button type="button" class="code-chip" data-copy-text="pallugamer@naviaxis">pallugamer@naviaxis</button>' +
        '</div>' +
        '<div style="flex:1;min-width:180px"><p>' + esc(t('depQrInfo')) + '</p><p style="margin-top:8px;font-size:12px;opacity:.85"><strong>UPI:</strong> pallugamer@naviaxis</p></div>' +
      '</div></div>';
    } else if (method === 'card') {
      detail.innerHTML = '<div class="method-info-box">' +
        '<div style="max-width:280px;border-radius:10px;padding:14px 16px;background:linear-gradient(135deg,#1E2531,#12161E);color:#F3F5F8;border:1px solid #343D4E;margin-bottom:10px">' +
          '<div style="display:flex;justify-content:space-between;font-family:var(--font-tech);font-size:11px;color:#E5A93C"><span>CLUTCHZONE DEMO</span><span>FF MAX</span></div>' +
          '<div style="font-family:var(--font-tech);font-size:17px;letter-spacing:0.14em;margin:12px 0 6px">•••• •••• •••• 2026</div>' +
          '<div style="font-size:10px;color:#98A3B3">SIMULATION ONLY • NO CVV / PIN</div>' +
        '</div>' +
        '<p>' + esc(t('depCardInfo')) + '</p></div>';
    } else {
      detail.innerHTML = '<div class="method-info-box" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><span>' + esc(t('depUpiInfo')) + '</span><button type="button" class="code-chip" data-copy-text="pallugamer@naviaxis">pallugamer@naviaxis</button></div>';
    }
  }

  function syncPresetHighlight() {
    const inp = $('#dep-amount');
    const val = inp ? String(Number(inp.value)) : '';
    $$('#dep-presets .preset-chip').forEach(chip => {
      chip.classList.toggle('is-active', chip.getAttribute('data-amount') === val);
    });
  }

  function updatePromoBadge() {
    const row = $('.promo-hint-row');
    if (!row) return;
    let chip = $('#promo-applied-chip');
    if (state.promoUsed) {
      if (!chip) {
        chip = document.createElement('span');
        chip.id = 'promo-applied-chip';
        chip.className = 'refund-chip';
        row.appendChild(chip);
      }
      chip.textContent = '✓ CLUTCH50 ' + t('promoAppliedChip');
    } else if (chip) {
      chip.parentNode.removeChild(chip);
    }
  }

  function showReceipt(sel, refId, amountText, isPending) {
    const box = $(sel);
    if (!box) return;
    box.hidden = false;
    box.innerHTML =
      '<div><strong>Ref ID:</strong> <span class="ref-code">' + esc(refId) + '</span></div>' +
      '<div><strong>' + esc(t('txColAmount')) + ':</strong> ' + esc(amountText) + ' • <strong>' + esc(t('txColStatus')) + ':</strong> ' + (isPending ? esc(t('stPending')) : esc(t('stSuccess'))) + '</div>';
  }

  function handleDepositSubmit(e) {
    if (e) e.preventDefault();
    const inp = $('#dep-amount');
    const raw = inp ? inp.value.trim() : '';
    const amount = Number(raw);
    const errBox = $('#dep-error');
    if (raw === '' || !Number.isInteger(amount) || amount < 10 || amount > 10000000) {
      if (errBox) { errBox.textContent = t('depAmountErr'); errBox.hidden = false; }
      if (inp) inp.focus();
      return;
    }
    if (errBox) errBox.hidden = true;
    state.wallet.deposit += amount;
    const refId = makeRef('DEP');
    const method = state.ui.depMethod || 'upi';
    state.transactions.unshift({
      refId,
      type: 'deposit',
      bucket: 'deposit',
      descKey: 'descDepositTopup',
      customDesc: method.toUpperCase(),
      amount,
      status: 'success',
      ts: Date.now()
    });
    saveState(true);
    renderWalletBalancesAndTx();
    showReceipt('#dep-receipt', refId, fmtINR(amount), false);
    toast(t('depSuccessToast') + ' ' + refId, 'success');
  }

  function applyPromoCode() {
    const inp = $('#promo-input');
    const code = String(inp ? inp.value : '').trim().toUpperCase();
    if (code !== D.GAME.promoCode) {
      toast(t('promoInvalidToast'), 'error');
      return false;
    }
    if (state.promoUsed) {
      toast(t('promoUsedToast'), 'warn');
      return false;
    }
    state.promoUsed = true;
    state.wallet.bonus += 50;
    const refId = makeRef('PRM');
    state.transactions.unshift({
      refId,
      type: 'deposit',
      bucket: 'bonus',
      descKey: 'descPromo',
      customDesc: null,
      amount: 50,
      status: 'success',
      ts: Date.now()
    });
    saveState(true);
    renderWalletBalancesAndTx();
    updatePromoBadge();
    showReceipt('#dep-receipt', refId, '+₹50 (Bonus)', false);
    toast(t('promoSuccessToast'), 'success');
    return true;
  }

  function handleWithdrawSubmit(e) {
    if (e) e.preventDefault();
    const amtEl = $('#wd-amount'), destTypeEl = $('#wd-dest-type'), destEl = $('#wd-dest'), errBox = $('#wd-error');
    const raw = amtEl ? amtEl.value.trim() : '';
    const amount = Number(raw);
    const showErr = msg => {
      if (errBox) { errBox.textContent = msg; errBox.hidden = false; }
      toast(msg, 'error');
    };

    if (raw === '' || !Number.isInteger(amount) || amount < 100) {
      showErr(t('wdMinErr'));
      return;
    }
    if (amount > state.wallet.winning) {
      showErr(t('wdMaxErr'));
      return;
    }
    const destType = destTypeEl ? destTypeEl.value : 'upi';
    const destVal = destEl ? destEl.value.trim() : '';
    if (destType === 'upi' && !/^[^\s@]+@[^\s@]+$/.test(destVal)) {
      showErr(t('wdDestErr'));
      return;
    }
    if (destType === 'bank' && destVal.length < 4) {
      showErr(t('wdDestErr'));
      return;
    }

    if (errBox) errBox.hidden = true;
    // Strictly debit Winning Balance only, immediately
    state.wallet.winning -= amount;
    const refId = makeRef('WD');
    state.transactions.unshift({
      refId,
      type: 'withdrawal',
      bucket: 'winning',
      descKey: 'descWithdrawPrefix',
      customDesc: (destType === 'upi' ? 'UPI: ' : 'Bank: ') + destVal,
      amount: -amount,
      status: 'pending',
      ts: Date.now()
    });
    if (amtEl) { amtEl.value = ''; amtEl.dataset.touched = ''; }
    saveState(true);
    renderWalletBalancesAndTx();
    showReceipt('#wd-receipt', refId, '-' + fmtINR(amount), true);
    toast(t('wdSuccessToast') + ' ' + refId, 'success');
  }

  function renderTxFiltersAndTable() {
    const bar = $('#tx-filters'), table = $('#tx-table');
    if (!bar || !table) return;
    const active = state.ui.txFilter || 'all';
    const countFor = id => id === 'all' ? state.transactions.length : state.transactions.filter(tx => tx.type === id).length;

    bar.innerHTML = TX_TYPES.map(f =>
      '<button type="button" class="filter-pill' + (active === f.id ? ' is-active' : '') + '" data-tx-filter="' + f.id + '" aria-pressed="' + String(active === f.id) + '">' +
        '<span>' + esc(t(f.key)) + '</span><span class="pill-count">' + countFor(f.id) + '</span>' +
      '</button>'
    ).join('');

    const list = state.transactions
      .filter(tx => active === 'all' || tx.type === active)
      .slice()
      .sort((a, b) => (b.ts || 0) - (a.ts || 0));

    const fmtTs = ts => {
      try {
        return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts)) + ' IST';
      } catch (e) {
        return new Date(ts).toLocaleString();
      }
    };

    const head = '<thead><tr><th>' + esc(t('txColRef')) + '</th><th>' + esc(t('txColDesc')) + '</th><th>' + esc(t('txColTime')) + '</th><th>' + esc(t('txColStatus')) + '</th><th class="num">' + esc(t('txColAmount')) + '</th></tr></thead>';
    const body = list.length
      ? list.map(tx => {
          const positive = Number(tx.amount) >= 0;
          const desc = (tx.descKey ? t(tx.descKey) : '') + (tx.customDesc ? (tx.descKey ? ' ' : '') + tx.customDesc : '');
          const amtCls = positive ? 'amt-pos' : 'amt-neg';
          const amtTxt = (positive ? '+' : '-') + fmtINR(Math.abs(Number(tx.amount) || 0));
          return '<tr>' +
            '<td><span class="ref-code">' + esc(tx.refId) + '</span></td>' +
            '<td style="color:var(--text)">' + esc(desc) + '</td>' +
            '<td style="white-space:nowrap;font-size:12px">' + esc(fmtTs(tx.ts)) + '</td>' +
            '<td>' + (tx.status === 'pending' ? '<span class="status-pill-pending">' + esc(t('stPending')) + '</span>' : '<span class="status-pill-success">' + esc(t('stSuccess')) + '</span>') + '</td>' +
            '<td class="num"><span class="' + amtCls + '">' + esc(amtTxt) + '</span></td>' +
          '</tr>';
        }).join('')
      : '<tr><td colspan="5" class="empty-cell">' + esc(t('txEmpty')) + '</td></tr>';

    table.innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  function updateWdDestUi() {
    const typeEl = $('#wd-dest-type'), dest = $('#wd-dest'), label = $('#wd-dest-label');
    if (!typeEl || !dest || !label) return;
    const isUpi = typeEl.value === 'upi';
    label.textContent = isUpi ? t('wdDestUpi') : t('wdDestBank');
    dest.placeholder = isUpi ? t('wdDestPhUpi') : t('wdDestPhBank');
    const err = $('#wd-error');
    if (err) err.hidden = true;
  }

  /* -------------------- Schedule, Prizes, Rules, Venue -------------------- */
  function renderSchedule() {
    const table = $('#schedule-table');
    if (!table) return;
    const head = '<thead><tr>' +
      '<th>' + esc(t('colDate')) + '</th>' +
      '<th>' + esc(t('colTime')) + '</th>' +
      '<th>' + esc(t('colMatch')) + '</th>' +
      '<th>' + esc(t('colGroup')) + '</th>' +
      '<th>' + esc(t('colMap')) + '</th>' +
      '<th>' + esc(t('colStatus')) + '</th>' +
      '<th>' + esc(t('colReminder')) + '</th>' +
      '</tr></thead>';

    const body = D.SCHEDULE.map(s => {
      const isSet = state.reminders.includes(s.id);
      return '<tr>' +
        '<td style="white-space:nowrap">' + esc(lang === 'hi' ? s.dateHi : s.date) + '</td>' +
        '<td class="mono-text" style="white-space:nowrap;color:var(--accent-text);font-weight:600">' + esc(s.time) + '</td>' +
        '<td style="color:var(--text);font-weight:600;min-width:210px">' + esc(lang === 'hi' ? s.labelHi : s.label) + '</td>' +
        '<td><span class="grp-badge' + (s.group === 'ALL' ? ' grp-ALL' : '') + '">' + esc(s.group === 'ALL' ? (lang === 'hi' ? 'सभी' : 'ALL') : s.group) + '</span></td>' +
        '<td style="white-space:nowrap">' + esc(s.map) + '</td>' +
        '<td><span class="status-badge status-' + esc(s.status) + '">' + esc(statusLabel(s.status)) + '</span></td>' +
        '<td><button type="button" class="remind-btn' + (isSet ? ' is-set' : '') + '" data-remind="' + esc(s.id) + '" aria-pressed="' + String(isSet) + '">' + icon('bell') + '<span>' + esc(isSet ? t('reminderSet') : t('reminderOff')) + '</span></button></td>' +
      '</tr>';
    }).join('');

    table.innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  function toggleReminder(id) {
    const idx = state.reminders.indexOf(id);
    if (idx >= 0) {
      state.reminders.splice(idx, 1);
      toast(t('reminderOffToast'), 'info');
    } else {
      state.reminders.push(id);
      toast(t('reminderOnToast'), 'success');
    }
    saveState(true);
    renderSchedule();
  }

  function renderPrizes() {
    const grid = $('#prize-grid');
    if (!grid) return;
    const p = D.GAME.prizes;
    const cards = [
      { cls: 'prize-1', amount: p.first, label: t('prizeFirst'), icon: goldCupSvg() },
      { cls: 'prize-2', amount: p.second, label: t('prizeSecond'), icon: goldCupSvg() },
      { cls: 'prize-3', amount: p.third, label: t('prizeThird'), icon: goldCupSvg() },
      { cls: 'prize-mvp', amount: p.mvp, label: t('prizeMvp'), icon: goldCupSvg() }
    ];
    grid.innerHTML = cards.map((c, i) =>
      '<div class="prize-card ' + c.cls + '">' +
        '<div class="pc-cup"' + (i > 0 ? ' style="opacity:.85"' : '') + '>' + c.icon + '</div>' +
        '<div class="pc-place">' + esc(c.label) + '</div>' +
        '<div class="pc-amount">' + fmtINR(c.amount) + '</div>' +
        '<div class="pc-label">Free Fire MAX • INR</div>' +
      '</div>'
    ).join('');
  }

  function renderRules() {
    const box = $('#rules-accordion');
    if (!box) return;
    const items = D.RULES[lang] || D.RULES.hi;
    box.innerHTML = items.map((r, i) => {
      const open = state.ui.openRules.includes(i);
      const title = r.title.replace(/^\d+\.\s*/, '');
      return '<div class="acc-item' + (open ? ' is-open' : '') + '" data-acc-item="' + i + '">' +
        '<h4><button type="button" class="acc-trigger" id="rule-btn-' + i + '" aria-expanded="' + String(open) + '" aria-controls="rule-panel-' + i + '" data-rule-idx="' + i + '">' +
          '<span class="acc-left"><span class="acc-num">0' + (i + 1) + '</span><span>' + esc(title) + '</span></span>' +
          '<span class="acc-chev">' + icon('chevron-down') + '</span>' +
        '</button></h4>' +
        '<div class="acc-panel" id="rule-panel-' + i + '" role="region" aria-labelledby="rule-btn-' + i + '"' + (open ? '' : ' hidden') + '>' +
          r.body.map(p => '<p>' + esc(p) + '</p>').join('') +
        '</div>' +
      '</div>';
    }).join('');
  }

  function toggleRulePanel(idx, forceOpen) {
    const item = $('.acc-item[data-acc-item="' + idx + '"]');
    if (!item) return;
    const btn = $('.acc-trigger', item);
    const panel = $('.acc-panel', item);
    const isOpen = item.classList.contains('is-open');
    const next = typeof forceOpen === 'boolean' ? forceOpen : !isOpen;
    item.classList.toggle('is-open', next);
    if (btn) btn.setAttribute('aria-expanded', String(next));
    if (panel) panel.hidden = !next;
    state.ui.openRules = state.ui.openRules.filter(n => n !== idx);
    if (next) state.ui.openRules.push(idx);
    saveState();
  }

  function renderVenue() {
    const dict = D.I18N[lang] || D.I18N.hi;
    const nameEl = $('#venue-name-text'), addrEl = $('#venue-address-text'), hoursEl = $('#venue-hours-text'), specsEl = $('#venue-specs');
    if (nameEl) nameEl.textContent = dict.venueName;
    if (addrEl) addrEl.textContent = dict.venueAddress;
    if (hoursEl) hoursEl.textContent = dict.supportHoursValue;
    if (specsEl && Array.isArray(dict.venueSpecs)) {
      specsEl.innerHTML = dict.venueSpecs.map(sp =>
        '<div class="vs-item"><div class="vs-label">' + esc(sp.label) + '</div><div class="vs-val">' + esc(sp.value) + '</div></div>'
      ).join('');
    }
  }

  function openSpecificRule(idx, scroll) {
    state.ui.openRules = [idx];
    saveState();
    navigate('schedule');
    setTimeout(() => {
      renderRules();
      if (scroll !== false) {
        const el = $('#rules-accordion');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  }

  /* -------------------- Demo Reset -------------------- */
  function resetDemoData() {
    const fresh = defaultState();
    fresh.ui.roomGroup = state.ui.roomGroup;
    resetRoomTimerOn(fresh);
    state = fresh;
    state.ui.roomLockEndsAt = fresh.ui.roomLockEndsAt;
    pendingRemoveSquadId = null;
    writeStorage(STORAGE_KEY, JSON.stringify(state));
    restoreRegDraftInputs();
    renderAllDynamic();
    const fr = $('#footer-reset-confirm');
    if (fr) fr.hidden = true;
    toast(t('footerResetDone'), 'success');
  }

  function resetRoomTimerOn(st) {
    const sec = D.GAME.groupMeta[st.ui.roomGroup].lockSec;
    st.ui.roomLockTotalSec = sec;
    st.ui.roomLockEndsAt = Date.now() + sec * 1000;
  }

  /* -------------------- Global Event Wiring -------------------- */
  function bindEvents() {
    document.addEventListener('click', onDocumentClick);

    window.addEventListener('hashchange', handleRoute);

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (closeTopLayer()) e.preventDefault();
        return;
      }
      if (e.key === 'Tab' && dialogStack.length) {
        const top = dialogStack[dialogStack.length - 1];
        const items = focusables(top);
        if (!items.length) { e.preventDefault(); top.focus(); return; }
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === top)) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault(); first.focus();
        }
      }
    });

    // Form submissions
    const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
    on('#reg-form', 'submit', handleRegSubmit);
    on('#deposit-form', 'submit', handleDepositSubmit);
    on('#withdraw-form', 'submit', handleWithdrawSubmit);
    on('#room-unlock-form', 'submit', e => {
      e.preventDefault();
      const inp = $('#room-pass-input');
      unlockRoomWithPass(inp ? inp.value : '');
    });

    on('#reg-form', 'input', e => {
      const tEl = e.target;
      if (!tEl || !tEl.id) return;
      if (tEl.id === 'reg-tag') {
        const up = tEl.value.toUpperCase();
        if (tEl.value !== up) tEl.value = up;
      }
      Object.keys(REG_FIELD_MAP).forEach(k => {
        const el = $(REG_FIELD_MAP[k]);
        if (el === tEl) state.ui.regDraft[k] = tEl.value;
      });
      tEl.classList.remove('is-invalid');
      saveState();
    });
    on('#reg-group-select', 'change', e => {
      state.ui.regGroup = e.target.value;
      saveState();
      renderCheckoutSummary();
    });

    on('#standings-search', 'input', e => {
      state.ui.stSearch = e.target.value;
      saveState();
      renderStandingsTableOnly();
    });
    on('#squads-search', 'input', e => {
      state.ui.squadsDrawerSearch = e.target.value;
      saveState();
      renderSquadsDrawer();
    });
    on('#dep-amount', 'input', e => {
      e.target.dataset.touched = '1';
      syncPresetHighlight();
      const err = $('#dep-error');
      if (err) err.hidden = true;
    });
    on('#wd-amount', 'input', e => {
      e.target.dataset.touched = '1';
      const err = $('#wd-error');
      if (err) err.hidden = true;
    });
    on('#wd-dest-type', 'change', updateWdDestUi);
    on('#wd-dest', 'input', () => { const err = $('#wd-error'); if (err) err.hidden = true; });

    on('#menu-toggle', 'click', () => {
      openLayer($('#mobile-drawer'), $('#menu-toggle'));
      $('#menu-toggle').setAttribute('aria-expanded', 'true');
    });

    on('#theme-toggle', 'click', toggleTheme);
    on('#mobile-theme-toggle', 'click', toggleTheme);
    on('#admin-mode-toggle', 'click', toggleAdminMode);
    on('#br-admin-toggle', 'click', toggleAdminMode);

    on('#reset-bracket-btn', 'click', () => { $('#bracket-reset-confirm').hidden = false; });
    on('#confirm-reset-bracket', 'click', resetBracket);
    on('#cancel-reset-bracket', 'click', () => { $('#bracket-reset-confirm').hidden = true; });

    on('#watch-stream-btn', 'click', () => toast(t('streamPlaceholderToast'), 'info'));
    on('#discord-btn', 'click', () => toast(t('discordToast'), 'info'));
    on('#copy-support-email', 'click', () => copyText(t('supportEmail')));
    on('#open-squads-btn', 'click', openSquadsDrawer);
    on('#mobile-squads-btn', 'click', openSquadsDrawer);
    on('#export-squads-btn', 'click', exportSquadsJson);
    on('#promo-apply-btn', 'click', applyPromoCode);
    on('#promo-quick-chip', 'click', () => {
      const inp = $('#promo-input');
      if (inp) { inp.value = D.GAME.promoCode; inp.focus(); }
    });
    on('#wd-fill-max', 'click', () => {
      const inp = $('#wd-amount');
      if (inp) { inp.value = String(state.wallet.winning); inp.dataset.touched = '1'; inp.focus(); }
    });

    on('#footer-reset-demo', 'click', () => { $('#footer-reset-confirm').hidden = false; });
    on('#cancel-footer-reset', 'click', () => { $('#footer-reset-confirm').hidden = true; });
    on('#confirm-footer-reset', 'click', resetDemoData);
    on('#score-modal-close', 'click', closeScoreModal);

    on('#mobile-backdrop', 'click', () => { closeDrawer('mobile'); $('#menu-toggle').setAttribute('aria-expanded', 'false'); });
    on('#squads-backdrop', 'click', () => closeDrawer('squads'));
    on('#score-modal-backdrop', 'click', e => { if (e.target && e.target.id === 'score-modal-backdrop') closeScoreModal(); });

    // Keep aria-expanded of menu toggle synced on Escape / backdrop close
    const origCloseLayer = closeLayer;
    closeLayer = function (el) {
      origCloseLayer(el);
      if (el && el.id === 'mobile-drawer') {
        const mt = $('#menu-toggle');
        if (mt) mt.setAttribute('aria-expanded', 'false');
      }
    };

    // Debounced resize for bracket connectors
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth > 1180) closeDrawer('mobile');
        scheduleBracketLines();
      }, 120);
    });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => scheduleBracketLines());
      const canvas = $('#bracket-canvas');
      if (canvas) ro.observe(canvas);
    }

    // Tab keyboard arrow support for standings tabs
    $$('.tab-btn[data-stab]').forEach(btn => {
      btn.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const other = btn.getAttribute('data-stab') === 'standings' ? $('#tab-btn-mvp') : $('#tab-btn-standings');
          if (other) { other.click(); other.focus(); }
        }
      });
    });

    // Ticking timers
    tickHeroCountdown();
    updateLockTicker();
    setInterval(() => {
      tickHeroCountdown();
      updateLockTicker();
    }, 1000);
  }

  function onDocumentClick(e) {
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;

    // Generic route links
    const routeEl = target.closest('[data-route]');
    if (routeEl) {
      e.preventDefault();
      navigate(routeEl.getAttribute('data-route'));
      return;
    }
    const roomAction = target.closest('[data-action="room-access"]');
    if (roomAction) {
      e.preventDefault();
      navigate('tournaments', 'room-access');
      return;
    }

    const langBtn = target.closest('.lang-btn[data-lang]');
    if (langBtn) { setLang(langBtn.getAttribute('data-lang')); return; }

    const hubGroup = target.closest('[data-hub-group]');
    if (hubGroup) { selectGroup(hubGroup.getAttribute('data-hub-group')); return; }

    const stGroup = target.closest('[data-st-group]');
    if (stGroup) { selectGroup(stGroup.getAttribute('data-st-group')); return; }

    const hubRoom = target.closest('[data-hub-room]');
    if (hubRoom) {
      const g = hubRoom.getAttribute('data-hub-room');
      if (GROUPS.includes(g)) {
        state.ui.roomGroup = g;
        state.ui.roomUnlocked = false;
        resetRoomTimer(g);
        saveState();
        renderRoomGroupTabs();
        renderRoomVault();
      }
      scrollToAnchor('room-access');
      const inp = $('#room-pass-input');
      if (inp) setTimeout(() => inp.focus({ preventScroll: true }), 350);
      return;
    }

    const mapBtn = target.closest('[data-select-map]');
    if (mapBtn) { selectMap(mapBtn.getAttribute('data-select-map')); return; }

    const bcFilter = target.closest('[data-bc-filter]');
    if (bcFilter) {
      state.ui.bcFilter = bcFilter.getAttribute('data-bc-filter');
      saveState();
      renderBroadcast();
      return;
    }

    const editCustom = target.closest('[data-edit-custom]');
    if (editCustom) { openScoreModal('custom', editCustom.getAttribute('data-edit-custom')); return; }
    const editBracket = target.closest('[data-edit-bracket]');
    if (editBracket) { openScoreModal('bracket', editBracket.getAttribute('data-edit-bracket')); return; }

    const roomGroupBtn = target.closest('[data-room-group]');
    if (roomGroupBtn) {
      const g = roomGroupBtn.getAttribute('data-room-group');
      if (GROUPS.includes(g)) {
        state.ui.roomGroup = g;
        state.ui.roomUnlocked = false;
        state.ui.roomPassUsed = '';
        state.ui.roomPassSlot = null;
        resetRoomTimer(g);
        saveState();
        renderRoomGroupTabs();
        renderRoomVault();
      }
      return;
    }

    if (target.closest('#vault-lock-again')) { lockRoomVault(); return; }
    if (target.closest('#vault-reset-timer')) {
      resetRoomTimer(state.ui.roomGroup);
      saveState();
      updateLockTicker();
      toast(t('restartLockDemo'), 'info');
      return;
    }
    if (target.closest('#vault-toggle-pwd')) {
      state.ui.roomPassHide = !state.ui.roomPassHide;
      saveState();
      const room = D.GAME.rooms[state.ui.roomGroup];
      const val = $('#vault-password-val');
      const btn = $('#vault-toggle-pwd');
      if (val) val.textContent = state.ui.roomPassHide ? '••••••••' : room.password;
      if (btn) {
        btn.innerHTML = icon(state.ui.roomPassHide ? 'eye' : 'eye-off');
        btn.setAttribute('aria-label', state.ui.roomPassHide ? t('showPass') : t('hidePass'));
        btn.setAttribute('title', state.ui.roomPassHide ? t('showPass') : t('hidePass'));
      }
      return;
    }

    const copyBtn = target.closest('[data-copy-text]');
    if (copyBtn) { copyText(copyBtn.getAttribute('data-copy-text')); return; }

    const fillPass = target.closest('[data-fill-pass]');
    if (fillPass) {
      const code = fillPass.getAttribute('data-fill-pass');
      const inp = $('#room-pass-input');
      if (inp) { inp.value = code; inp.focus(); }
      return;
    }

    const jumpRound = target.closest('[data-jump-round]');
    if (jumpRound) {
      const r = Number(jumpRound.getAttribute('data-jump-round'));
      const col = $('#bracket-columns .bracket-col[data-round="' + r + '"]');
      const scroller = $('#bracket-scroll');
      if (col && scroller) {
        scroller.scrollTo({ left: Math.max(0, col.offsetLeft - 32), behavior: 'smooth' });
      }
      return;
    }

    const calcRank = target.closest('[data-calc-rank]');
    if (calcRank) {
      state.ui.calcRank = Number(calcRank.getAttribute('data-calc-rank'));
      updateCalculator();
      return;
    }
    const calcFin = target.closest('[data-calc-fin]');
    if (calcFin) {
      state.ui.calcFinishes = clampInt(state.ui.calcFinishes + Number(calcFin.getAttribute('data-calc-fin')), 0, 48, 0);
      updateCalculator();
      return;
    }

    const stSort = target.closest('[data-st-sort]');
    if (stSort) {
      const key = stSort.getAttribute('data-st-sort');
      const sortObj = state.ui.stTab === 'mvp' ? state.ui.mvpSort : state.ui.stSort;
      if (sortObj.key === key) sortObj.dir = sortObj.dir === 'asc' ? 'desc' : 'asc';
      else { sortObj.key = key; sortObj.dir = key === 'squad' || key === 'ign' ? 'asc' : 'desc'; }
      saveState();
      renderStandingsTableOnly();
      return;
    }

    const stab = target.closest('[data-stab]');
    if (stab) {
      state.ui.stTab = stab.getAttribute('data-stab');
      state.ui.stSearch = '';
      saveState();
      renderStandingsTabsAndTable();
      return;
    }

    const unlockPassBtn = target.closest('[data-unlock-pass]');
    if (unlockPassBtn) {
      closeDrawer('squads');
      unlockRoomWithPass(unlockPassBtn.getAttribute('data-unlock-pass'));
      return;
    }

    const openRule = target.closest('[data-open-rule]');
    if (openRule) { openSpecificRule(Number(openRule.getAttribute('data-open-rule'))); return; }

    if (target.closest('[data-scroll-venue]')) {
      navigate('schedule');
      setTimeout(() => scrollToAnchor('venue-card'), 60);
      return;
    }
    if (target.closest('[data-demo-disclaimer]')) {
      navigate('wallet');
      setTimeout(() => scrollToAnchor('demo-banner'), 60);
      return;
    }

    const closeBtn = target.closest('[data-close-drawer]');
    if (closeBtn) { closeDrawer(closeBtn.getAttribute('data-close-drawer')); return; }

    const sqGroup = target.closest('[data-sq-group]');
    if (sqGroup) {
      state.ui.squadsDrawerGroup = sqGroup.getAttribute('data-sq-group');
      saveState();
      renderSquadsDrawer();
      return;
    }
    const remSq = target.closest('[data-remove-squad]');
    if (remSq) { pendingRemoveSquadId = remSq.getAttribute('data-remove-squad'); renderSquadsDrawer(); return; }
    const cancelRemSq = target.closest('[data-cancel-remove]');
    if (cancelRemSq) { pendingRemoveSquadId = null; renderSquadsDrawer(); return; }
    const confRemSq = target.closest('[data-confirm-remove]');
    if (confRemSq) { removeSquadById(confRemSq.getAttribute('data-confirm-remove')); return; }

    if (target.closest('#reg-another-btn')) {
      state.ui.lastIssuedPass = null;
      saveState();
      renderIssuedPass();
      const sq = $('#reg-squad');
      if (sq) sq.focus();
      return;
    }

    const preset = target.closest('.preset-chip[data-amount]');
    if (preset) {
      const inp = $('#dep-amount');
      if (inp) { inp.value = preset.getAttribute('data-amount'); inp.dataset.touched = '1'; }
      syncPresetHighlight();
      return;
    }
    const methodBtn = target.closest('.method-btn[data-method]');
    if (methodBtn) {
      state.ui.depMethod = methodBtn.getAttribute('data-method');
      saveState();
      renderDepositMethodUI();
      return;
    }
    const txFilter = target.closest('[data-tx-filter]');
    if (txFilter) {
      state.ui.txFilter = txFilter.getAttribute('data-tx-filter');
      saveState();
      renderTxFiltersAndTable();
      return;
    }

    const fillShort = target.closest('[data-fill-shortfall]');
    if (fillShort) {
      const shortfall = Number(fillShort.getAttribute('data-fill-shortfall')) || 50;
      const inp = $('#dep-amount');
      if (inp) {
        inp.value = String(Math.max(10, shortfall));
        inp.dataset.touched = '1';
        syncPresetHighlight();
        inp.focus();
      }
      return;
    }
    if (target.closest('[data-back-to-reg]')) {
      navigate('register');
      return;
    }
    if (target.closest('[data-dismiss-wc-warning]')) {
      state.ui.pendingShortfall = 0;
      saveState();
      renderWalletWarning();
      return;
    }
    if (target.closest('[data-go-wallet-deposit]')) {
      const c = checkoutCalc();
      state.ui.pendingShortfall = c.shortfall;
      saveState(true);
      navigate('wallet');
      return;
    }

    const remind = target.closest('[data-remind]');
    if (remind) { toggleReminder(remind.getAttribute('data-remind')); return; }

    const ruleIdx = target.closest('[data-rule-idx]');
    if (ruleIdx) { toggleRulePanel(Number(ruleIdx.getAttribute('data-rule-idx'))); return; }
  }

  /* -------------------- Bootstrap -------------------- */
  function init() {
    // Align JS state with anti-FOUC attributes on <html>
    const htmlTheme = document.documentElement.getAttribute('data-theme');
    const htmlLang = document.documentElement.getAttribute('lang');
    if (htmlTheme === 'light' || htmlTheme === 'dark') theme = htmlTheme;
    if (htmlLang === 'hi' || htmlLang === 'en') lang = htmlLang;
    document.documentElement.setAttribute('lang', lang);

    $$('.lang-btn[data-lang]').forEach(btn => {
      const on = btn.getAttribute('data-lang') === lang;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });

    if (!state.ui.roomLockEndsAt || state.ui.roomLockEndsAt < Date.now() - 3600000) {
      resetRoomTimer(state.ui.roomGroup);
    }

    applyTheme(theme, false);
    applyStaticI18n();
    updateWdDestUi();
    bindEvents();
    renderAllDynamic();
    handleRoute();

    // Keep language of wd destination placeholder synced on language change
    const origApplyStaticI18n = applyStaticI18n;

    window.CZ_APP = {
      getState: function () { return cloneJSON(state); },
      resetDemo: resetDemoData,
      setLang: setLang,
      unlockPass: unlockRoomWithPass
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
