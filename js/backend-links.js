/* Progressive backend link integration:
   - Existing static SPA stays 100% unchanged/working on GitHub Pages (no backend).
   - When Flask backend is reachable (same origin or window.CZ_BACKEND_URL), links to
     the real backend-backed Player Platform (/app) and Admin Center (/admin) are shown.
   - Links are only injected after /health responds ok:true, so no broken buttons ever appear. */
(function () {
  'use strict';
  var meta = document.querySelector('meta[name="cz-backend-url"]');
  var base = (window.CZ_BACKEND_URL || (meta && meta.getAttribute('content')) || '').replace(/\/+$/, '');

  function inject(baseUrl) {
    var sameOrigin = !baseUrl || baseUrl === window.location.origin;
    var hrefApp = (sameOrigin ? '' : baseUrl) + '/app';
    var hrefAdmin = (sameOrigin ? '' : baseUrl) + '/admin';

    var desktopNav = document.querySelector('.desktop-nav');
    if (desktopNav && !desktopNav.querySelector('.cz-live-platform-link')) {
      var a = document.createElement('a');
      a.href = hrefApp;
      a.className = 'nav-link cz-live-platform-link';
      a.textContent = 'लाइव प्लेटफ़ॉर्म';
      if (!sameOrigin) { a.target = '_blank'; a.rel = 'noopener'; }
      desktopNav.appendChild(a);
    }

    var mobileNav = document.querySelector('.mobile-nav-list');
    if (mobileNav && !mobileNav.querySelector('.cz-live-platform-link')) {
      var ma = document.createElement('a');
      ma.href = hrefApp;
      ma.className = 'cz-live-platform-link';
      ma.textContent = 'लाइव प्लेटफ़ॉर्म (Real Account)';
      if (!sameOrigin) { ma.target = '_blank'; ma.rel = 'noopener'; }
      mobileNav.appendChild(ma);

      var ad = document.createElement('a');
      ad.href = hrefAdmin;
      ad.className = 'cz-admin-center-link';
      ad.textContent = 'Admin Control Center';
      if (!sameOrigin) { ad.target = '_blank'; ad.rel = 'noopener'; }
      mobileNav.appendChild(ad);
    }

    var footer = document.querySelector('footer') || document.body;
    if (footer && !footer.querySelector('.cz-admin-center-link')) {
      var fa = document.createElement('a');
      fa.href = hrefAdmin;
      fa.className = 'cz-admin-center-link';
      fa.style.cssText = 'display:inline-block;margin:8px 12px;font-size:12px;opacity:0.75;text-decoration:underline;';
      fa.textContent = 'Admin Control Center';
      if (!sameOrigin) { fa.target = '_blank'; fa.rel = 'noopener'; }
      footer.appendChild(fa);
    }
  }

  try {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 1800);
    fetch((base || '') + '/health', { method: 'GET', signal: ctrl.signal, credentials: sameCredentials() })
      .then(function (r) { clearTimeout(timer); return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.ok) inject(base); })
      .catch(function () { clearTimeout(timer); /* static mode: do nothing */ });
  } catch (e) { /* ignore */ }

  function sameCredentials() {
    return 'same-origin';
  }
})();
