/*!
 * Usercentrics Consent or Pay x Supertab connector (test implementation)
 *
 * Load this file synchronously (no async/defer) BEFORE the Usercentrics CMP script:
 *
 *   <script src="uc-supertab.js"
 *           data-client-id="test_client.xxxx"      Supertab Website client ID (test_ or live)
 *           data-offering-id="offering.xxxx"       Supertab offering sold from the banner
 *           data-mode="overlay"></script>          overlay | redirect
 *
 * What it does:
 *  1. Before the CMP loads: if this browser holds an active Supertab entitlement,
 *     sets UC_UI_SUPPRESS_CMP_DISPLAY = true so the Consent or Pay banner stays hidden.
 *  2. overlay mode: catches clicks on "Reject and Subscribe" and "Log in" in the banner and
 *     opens Supertab checkout / login on top of the page, without leaving it.
 *     redirect mode: the CMP's own redirect links do the work (Reject and Subscribe points to
 *     the Supertab hosted purchase URL), this script handles the return.
 *  3. After a completed purchase or a login with access: records "deny all" in the CMP
 *     (the reader rejected consent and paid instead), closes the banner, caches the entitlement.
 *  4. On later page loads: re-checks the entitlement with Supertab in the background and
 *     shows the banner again when access has ended.
 *
 * Supertab.js is only loaded when the reader clicks Subscribe or Log in, or when this browser
 * already holds a Supertab entitlement. Readers who accept consent never load it.
 *
 * Events: window dispatches "ucSupertab" (CustomEvent) with detail.type =
 *   "access" | "revoked" | "abandoned" | "no-access" | "error"
 * API: window.ucSupertab.subscribe(), .login(), .reset(), .getEntitlement(), .hostedPurchaseUrl()
 */
(function () {
  'use strict';

  var SUPERTAB_JS = 'https://js.supertab.co/v3/supertab.global.js';
  var HOSTED_PURCHASE = 'https://purchase.supertab.co/';
  var STORAGE_KEY = 'ucSupertabEntitlement';

  var tag = document.currentScript;
  var data = (tag && tag.dataset) || {};
  var cfg = Object.assign({
    clientId: data.clientId,
    offeringId: data.offeringId,
    contentKey: data.contentKey || null,
    mode: data.mode || 'overlay',
    merchantName: data.merchantName || undefined,
    recheckMinutes: Number(data.recheckMinutes || 60),
    provisionalHours: Number(data.provisionalHours || 24),
    debug: data.debug === 'true'
  }, window.UC_SUPERTAB_CONFIG || {});

  function log() {
    if (cfg.debug && window.console) console.log.apply(console, ['[uc-supertab]'].concat([].slice.call(arguments)));
  }
  function emit(type, detail) {
    log('event', type, detail || '');
    window.dispatchEvent(new CustomEvent('ucSupertab', { detail: Object.assign({ type: type }, detail || {}) }));
  }

  /* ---------- entitlement cache (decides banner display before the CMP loads) ---------- */

  function readEntitlement() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { return null; }
  }
  function writeEntitlement(ent) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ent)); } catch (e) { /* storage blocked */ }
  }
  function clearEntitlement() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* storage blocked */ }
  }
  function isActive(ent) {
    return !!(ent && ent.expires && Date.parse(ent.expires) > Date.now());
  }

  // Supertab returns entitlementStatus as an object or an array, pick the active one.
  function pickEntitlement(value) {
    var list = Array.isArray(value) ? value : (value ? [value] : []);
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e && e.hasEntitlement && (!cfg.contentKey || e.contentKey === cfg.contentKey)) return e;
    }
    return null;
  }
  function toCache(e, extra) {
    return Object.assign({
      contentKey: e.contentKey,
      expires: e.expires,
      recursAt: e.recursAt || null,
      verified: true,
      checkedAt: new Date().toISOString()
    }, extra || {});
  }

  /* ---------- return from the Supertab hosted purchase page (redirect mode) ---------- */

  (function handleHostedReturn() {
    var qs = new URLSearchParams(location.search);
    var purchaseId = qs.get('purchase_id');
    var status = qs.get('status');
    if (!purchaseId || !status) return;
    if (status === 'completed' && (!cfg.offeringId || qs.get('offering_id') === cfg.offeringId)) {
      // Not verifiable in the browser until the reader has a Supertab session on this site,
      // so it is stored as provisional and re-checked once the reader logs in.
      writeEntitlement({
        contentKey: cfg.contentKey,
        expires: new Date(Date.now() + cfg.provisionalHours * 3600 * 1000).toISOString(),
        purchaseId: purchaseId,
        verified: false,
        checkedAt: new Date().toISOString()
      });
      window.__ucSupertabJustPurchased = true;
    } else {
      window.__ucSupertabAbandoned = true;
    }
    ['purchase_id', 'status', 'offering_id', 'metadata'].forEach(function (k) { qs.delete(k); });
    var clean = location.pathname + (qs.toString() ? '?' + qs.toString() : '') + location.hash;
    history.replaceState(null, '', clean);
  })();

  /* ---------- 1. the synchronous decision, before the CMP script runs ---------- */

  var cached = readEntitlement();
  if (isActive(cached)) {
    window.UC_UI_SUPPRESS_CMP_DISPLAY = true;
    log('active entitlement in cache, banner suppressed until', cached.expires);
  } else if (cached) {
    log('cached entitlement expired', cached.expires);
  }

  /* ---------- CMP helpers ---------- */

  function cmpReady() {
    return new Promise(function (resolve) {
      if (window.__ucCmp && window.__ucCmp.isInitialized && window.__ucCmp.isInitialized()) return resolve(window.__ucCmp);
      window.addEventListener('UC_UI_INITIALIZED', function () { resolve(window.__ucCmp); }, { once: true });
    });
  }
  function closeCmp() { if (window.__ucCmp) try { window.__ucCmp.closeCmp(); } catch (e) { log(e); } }
  function showCmp() { cmpReady().then(function (c) { c.showFirstLayer(); }); }

  function grantAccess(ent, source) {
    writeEntitlement(ent);
    window.UC_UI_SUPPRESS_CMP_DISPLAY = true;
    return cmpReady().then(function (c) {
      c.closeCmp();
      return c.denyAllConsents();
    }).then(function () {
      closeCmp();
      emit('access', { source: source, entitlement: ent });
    });
  }
  function revokeAccess() {
    clearEntitlement();
    window.UC_UI_SUPPRESS_CMP_DISPLAY = false;
    emit('revoked');
    showCmp();
  }

  /* ---------- Supertab.js, loaded on demand ---------- */

  // Supertab.js retries failed requests without rejecting, so setup steps get a time limit.
  function withTimeout(promise, ms, label) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error(label + ' timed out after ' + ms + ' ms')); }, ms);
      promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  var clientPromise = null;
  function getClient() {
    if (clientPromise) return clientPromise;
    clientPromise = withTimeout(new Promise(function (resolve, reject) {
      if (!cfg.clientId) return reject(new Error('data-client-id missing'));
      if (window.loadSupertab) return resolve();
      var s = document.createElement('script');
      s.src = SUPERTAB_JS;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Supertab.js failed to load')); };
      document.head.appendChild(s);
    }), 10000, 'Supertab.js load').then(function () {
      return window.loadSupertab();
    }).then(function (mod) {
      return new mod.Supertab({ clientId: cfg.clientId });
    });
    clientPromise.catch(function () { clientPromise = null; });
    return clientPromise;
  }

  // The content key(s) that grant access: configured, cached, or read from the offering.
  function contentKeys(client) {
    if (cfg.contentKey) return Promise.resolve([cfg.contentKey]);
    var c = readEntitlement();
    if (c && c.contentKey) return Promise.resolve([c.contentKey]);
    return client.api.retrieveSite().then(function (site) {
      var offering = (site.offerings || []).filter(function (o) { return o.id === cfg.offeringId; })[0];
      var details = offering && offering.entitlementDetails;
      var keys = (Array.isArray(details) ? details : [details]).filter(Boolean).map(function (d) { return d.contentKey; });
      return keys.length ? keys : (site.contentKeys || []);
    });
  }
  function checkAccess(client) {
    return contentKeys(client).then(function (keys) {
      return Promise.all(keys.map(function (k) { return client.api.checkEntitlement({ contentKey: k }); }));
    }).then(pickEntitlement);
  }

  /* ---------- 2. Subscribe and Log in ---------- */

  function hostedPurchaseUrl(metadata) {
    var u = HOSTED_PURCHASE + '?client_id=' + encodeURIComponent(cfg.clientId) + '&offering_id=' + encodeURIComponent(cfg.offeringId);
    if (metadata) u += '&metadata=' + encodeURIComponent(new URLSearchParams(metadata).toString());
    return u;
  }

  function subscribe() {
    closeCmp();
    var widget = null;
    return getClient().then(function (client) {
      return withTimeout(client.createPurchase({ offeringId: cfg.offeringId, merchantName: cfg.merchantName }), 10000, 'createPurchase');
    }).then(function (w) {
      log('purchase widget ready');
      widget = w;
      return w.startPurchase();
    }).then(function (result) {
      log('purchase result', result);
      if (widget && widget.destroy) widget.destroy();
      var completed = result && result.purchase && result.purchase.status === 'completed';
      var ent = pickEntitlement(completed ? result.purchase.entitlementStatus : null) || pickEntitlement(result && result.priorEntitlement);
      if (ent) return grantAccess(toCache(ent, { purchaseId: completed ? result.purchase.id : null }), completed ? 'purchase' : 'prior-entitlement');
      if (completed) {
        // Purchase done but no entitlement in the result: ask Supertab directly.
        return getClient().then(checkAccess).then(function (e) {
          if (e) return grantAccess(toCache(e, { purchaseId: result.purchase.id }), 'purchase');
          emit('no-access', { purchaseId: result.purchase.id });
          showCmp();
        });
      }
      emit('abandoned');
      showCmp();
    }).catch(function (err) {
      emit('error', { step: 'subscribe', message: String(err && err.message || err) });
      // Last resort: leave the page for Supertab's hosted checkout.
      if (cfg.clientId && cfg.offeringId) location.href = hostedPurchaseUrl();
      else showCmp();
    });
  }

  function login() {
    closeCmp();
    var client;
    return getClient().then(function (c) {
      client = c;
      return client.auth.start({ screenHint: 'login' });
    }).then(function (session) {
      if (!session) { emit('abandoned', { step: 'login' }); showCmp(); return; }
      return checkAccess(client).then(function (ent) {
        if (ent) return grantAccess(toCache(ent), 'login');
        emit('no-access', { step: 'login' });
        showCmp();
      });
    }).catch(function (err) {
      emit('error', { step: 'login', message: String(err && err.message || err) });
      showCmp();
    });
  }

  /* ---------- catch the banner's own buttons (overlay mode) ---------- */

  document.addEventListener('click', function (e) {
    if (cfg.mode !== 'overlay') return;
    var path = e.composedPath ? e.composedPath() : [];
    for (var i = 0; i < path.length; i++) {
      var n = path[i];
      if (!n || n.nodeType !== 1) continue;
      var isSubscribe = n.id === 'uc-cop-subscribe-button';
      var isLogin = n.classList && n.classList.contains('cop-login-link');
      if (!isSubscribe && !isLogin) continue;
      // Stop the CMP's own handler (deny all + redirect). The connector records the
      // rejection itself once the reader has paid.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (isSubscribe) subscribe(); else login();
      return;
    }
  }, true);

  /* ---------- 4. background re-check on later page loads ---------- */

  function backgroundCheck() {
    var c = readEntitlement();
    if (!c) return;
    var recentlyExpired = c.expires && Date.now() - Date.parse(c.expires) < 7 * 24 * 3600 * 1000;
    var due = !c.verified || !c.checkedAt || Date.now() - Date.parse(c.checkedAt) > cfg.recheckMinutes * 60 * 1000;
    if (!(isActive(c) && due) && !(!isActive(c) && recentlyExpired)) return;
    getClient().then(function (client) {
      return client.auth.start({ silently: true }).then(function (session) {
        if (!session) { log('no Supertab session on this site, cannot re-check'); return; }
        return checkAccess(client).then(function (ent) {
          if (ent) {
            var wasActive = isActive(c);
            writeEntitlement(toCache(ent, { purchaseId: c.purchaseId || null }));
            log('entitlement confirmed until', ent.expires);
            if (!wasActive) grantAccess(toCache(ent), 'renewal');
          } else if (isActive(c) && c.verified) {
            revokeAccess();
          } else if (!isActive(c)) {
            clearEntitlement();
          }
        });
      });
    }).catch(function (err) { log('background check failed', err); });
  }

  if (window.__ucSupertabJustPurchased) {
    cmpReady().then(function (c) { return c.denyAllConsents(); }).then(function () {
      closeCmp();
      emit('access', { source: 'hosted-checkout', entitlement: readEntitlement() });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', backgroundCheck);
  else backgroundCheck();

  window.ucSupertab = {
    config: cfg,
    subscribe: subscribe,
    login: login,
    getEntitlement: readEntitlement,
    hostedPurchaseUrl: hostedPurchaseUrl,
    reset: function () {
      clearEntitlement();
      return getClient().then(function (c) { return c.auth.reset(); }).catch(function () {});
    }
  };
})();
