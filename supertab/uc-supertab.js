/*! Usercentrics Consent or Pay x Supertab connector (test version) */
(function () {
  'use strict';

  // ---- 1. Configuration
  var CLIENT_ID = 'test_client.xxxx';   // Supertab: Organization > Websites > "..."
  var OFFERING_ID = 'offering.xxxx';    // Supertab: Offerings, from the page URL
  var RECHECK_MINUTES = 60;             // how often access is re-checked with Supertab
  var SUBSCRIBE_HASH = '#supertab-subscribe';
  var LOGIN_HASH = '#supertab-login';
  var STORAGE_KEY = 'ucSupertabEntitlement';

  function emit(type, detail) {
    window.dispatchEvent(new CustomEvent('ucSupertab', { detail: { type: type, data: detail || null } }));
  }

  // ---- 2. Hide the banner for readers with active access
  function readAccess() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { return null; }
  }
  function isActive(access) {
    return !!(access && Date.parse(access.expires) > Date.now());
  }
  if (isActive(readAccess())) {
    window.UC_UI_SUPPRESS_CMP_DISPLAY = true;
  }

  // ---- 3. Wait for the CMP
  function cmp() {
    return new Promise(function (resolve) {
      window.addEventListener('UC_UI_INITIALIZED', function () { resolve(window.__ucCmp); }, { once: true });
      if (window.__ucCmp) {
        window.__ucCmp.isInitialized().then(function (ready) { if (ready) resolve(window.__ucCmp); });
      }
    });
  }

  // ---- 4. Load Supertab.js on demand
  var supertab = null;
  function getSupertab() {
    if (!supertab) {
      supertab = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'https://js.supertab.co/v3/supertab.global.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      }).then(function () {
        return window.loadSupertab();
      }).then(function (mod) {
        return new mod.Supertab({ clientId: CLIENT_ID });
      });
    }
    return supertab;
  }
  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error('Supertab did not respond')); }, ms);
    })]);
  }

  // ---- 5. Check, grant and revoke access
  function firstActive(entitlements) {
    return [].concat(entitlements || []).filter(function (e) { return e && e.hasEntitlement; })[0] || null;
  }
  function checkAccess(st) {
    return st.api.retrieveSite().then(function (site) {
      return Promise.all(site.contentKeys.map(function (key) {
        return st.api.checkEntitlement({ contentKey: key });
      }));
    }).then(firstActive);
  }
  function saveAccess(e) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ contentKey: e.contentKey, expires: e.expires, checkedAt: Date.now() }));
  }
  function grant(e) {
    saveAccess(e);
    return cmp().then(function (c) {
      return c.denyAllConsents()
        .then(function () { return c.saveConsents('EXPLICIT'); })
        .then(function () { return c.closeCmp(); });
    }).then(function () { emit('access', e); });
  }
  function revoke() {
    localStorage.removeItem(STORAGE_KEY);
    emit('revoked');
    return cmp().then(function (c) { return c.showFirstLayer(); });
  }
  function backToBanner(type, detail) {
    emit(type, detail);
    return cmp().then(function (c) { return c.showFirstLayer(); });
  }

  // ---- 6. Subscribe
  function subscribe() {
    cmp().then(function (c) { c.closeCmp(); });
    var widget;
    return getSupertab().then(function (st) {
      return withTimeout(st.createPurchase({ offeringId: OFFERING_ID }), 10000);
    }).then(function (w) {
      widget = w;
      return w.startPurchase();
    }).then(function (result) {
      widget.destroy();
      var completed = result.purchase && result.purchase.status === 'completed';
      var e = firstActive(completed ? result.purchase.entitlementStatus : null) || firstActive(result.priorEntitlement);
      if (e) return grant(e);
      if (completed) return getSupertab().then(checkAccess).then(function (e2) { return e2 ? grant(e2) : backToBanner('no-access'); });
      return backToBanner('abandoned');
    }).catch(function (err) { return backToBanner('error', String(err)); });
  }

  // ---- 7. Log in
  function login() {
    cmp().then(function (c) { c.closeCmp(); });
    var st;
    return getSupertab().then(function (s) {
      st = s;
      return st.auth.start({ screenHint: 'login' });
    }).then(function (session) {
      return session ? checkAccess(st) : null;
    }).then(function (e) {
      return e ? grant(e) : backToBanner('no-access');
    }).catch(function (err) { return backToBanner('error', String(err)); });
  }

  // ---- 8. Banner links
  function route(onLoad) {
    var hash = location.hash;
    if (hash !== SUBSCRIBE_HASH && hash !== LOGIN_HASH) return;
    history.replaceState(null, '', location.pathname + location.search);
    var flow = hash === SUBSCRIBE_HASH ? subscribe() : login();
    var from = onLoad && document.referrer ? new URL(document.referrer) : null;
    if (from && from.origin === location.origin && from.pathname !== location.pathname) {
      flow.then(function () { location.href = from.href; });
    }
  }
  window.addEventListener('hashchange', function () { route(false); });
  route(true);

  // ---- 9. Re-check access on later page loads
  var cached = readAccess();
  if (cached && (!isActive(cached) || Date.now() - cached.checkedAt > RECHECK_MINUTES * 60000)) {
    getSupertab().then(function (st) {
      return st.auth.start({ silently: true }).then(function (session) {
        if (!session) {
          if (!isActive(cached)) localStorage.removeItem(STORAGE_KEY);
          return;
        }
        return checkAccess(st).then(function (e) {
          if (e && isActive(cached)) return saveAccess(e);
          if (e) return grant(e);
          return revoke();
        });
      });
    }).catch(function () { /* keep the cached state */ });
  }

  // ---- 10. Page API
  window.ucSupertab = {
    subscribe: subscribe,
    login: login,
    getEntitlement: readAccess,
    reset: function () {
      localStorage.removeItem(STORAGE_KEY);
      return getSupertab().then(function (st) { return st.auth.reset(); }).catch(function () {});
    }
  };
})();
