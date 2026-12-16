/* FS APK install popup — muncul sesuai tab website.
   Link install memakai direct link website/GitHub (sekali klik langsung unduh),
   BUKAN sfile (halaman hitung mundur + iklan). sfile hanya cadangan manual.
   Pasang: <script src="fs-apk-popup.js" defer></script> sebelum </body>
   di hiburan.html dan trading.html. */
(function () {
  'use strict';

  var APPS = {
    tv: {
      name: 'FS TV',
      version: '1.0.11',
      size: '15,4 MB',
      desc: 'Nonton TV Indonesia & dunia langsung dari HP, ringan dan cepat.',
      url: 'https://github.com/freedomsyndicate-owner/website/releases/download/tv-v1.0.11/FS-TV-1.0.11.apk',
      enabled: true
    },
    film: {
      name: 'FS FILM',
      version: '3.0.11',
      size: '64,7 MB',
      desc: 'Tonton film, drama, dan anime langsung dari HP.',
      url: 'https://github.com/freedomsyndicate-owner/website/releases/download/film-v3.0.11/FS-FILM-3.0.11.apk',
      enabled: true
    },
    musik: {
      name: 'FS MUSIC',
      version: '6.1.6',
      size: '87,5 MB',
      desc: 'Dengarkan musik favorit, playlist, dan unduhan offline dari HP.',
      url: 'https://github.com/freedomsyndicate-owner/website/releases/download/music-v6.1.6/FS-MUSIC-6.1.6.apk',
      enabled: true
    },
    tradeview: {
      name: 'FS TradeView',
      version: '3.2.18',
      size: '117 MB',
      desc: 'Pantau chart & sinyal trading langsung dari HP.',
      url: 'https://github.com/freedomsyndicate-owner/website/releases/download/v3.2.18/FS-TradeView-3.2.18-rilis.apk',
      enabled: true
    }
  };

  function appForPage() {
    var path = location.pathname.toLowerCase();
    var hash = location.hash.toLowerCase();
    if (path.indexOf('hiburan') !== -1) {
      if (hash.indexOf('movie') !== -1 || hash.indexOf('film') !== -1) return 'film';
      if (hash.indexOf('musik') !== -1 || hash.indexOf('music') !== -1) return 'musik';
      if (hash.indexOf('tv') !== -1) return 'tv';
      return null;
    }
    if (path.indexOf('trading') !== -1 || path.indexOf('chart') !== -1) return 'tradeview';
    return null;
  }

  function snoozed(key) {
    try {
      var until = parseInt(localStorage.getItem('fs-apk-popup2-' + key) || '0', 10);
      return Date.now() < until;
    } catch (e) { return false; }
  }
/* Versi terbaru dibaca dari config panel saat halaman dibuka, jadi tombol
   Install otomatis mengikuti update. APPS di atas hanya fallback bila
   config gagal dibaca. */
var PANEL_CONFIG_URL = 'https://freedomsyndicatecloud-default-rtdb.firebaseio.com/config/panel.json';
function loadLatest() {
  if (!window.fetch) return Promise.resolve();
  var opts = { cache: 'no-store' };
  var timer = null;
  try {
    if (window.AbortController) {
      var ctrl = new AbortController();
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { ctrl.abort(); }, 4000);
    }
  } catch (e) {}
  return fetch(PANEL_CONFIG_URL, opts).then(function (r) {
    if (!r.ok) throw new Error('config');
    return r.json();
  }).then(function (panel) {
    var configKeys = { tv: 'tv', film: 'film', musik: 'music', tradeview: 'tradeview' };
    Object.keys(APPS).forEach(function (key) {
      var cfg = panel && panel[configKeys[key]];
      if (!cfg || typeof cfg.apkUrl !== 'string' || cfg.apkUrl.indexOf('https://') !== 0) return;
      if (typeof cfg.latestVersion === 'string' && cfg.latestVersion) {
        if (cfg.latestVersion !== APPS[key].version) APPS[key].size = '';
        APPS[key].version = cfg.latestVersion;
      }
      APPS[key].url = cfg.apkUrl;
    });
  }).catch(function () {
    /* Config gagal dibaca: tetap pakai versi & URL fallback di APPS. */
  }).then(function () { if (timer) clearTimeout(timer); });
}
var latestReady = loadLatest();


  function snooze(key, days) {
    try {
      localStorage.setItem('fs-apk-popup2-' + key,
        String(Date.now() + days * 24 * 60 * 60 * 1000));
    } catch (e) {}
  }

  var shownFor = null;

  function close() {
    var el = document.getElementById('fs-apk-popup');
    if (el) el.remove();
    shownFor = null;
  }

  function show(key) {
    var app = APPS[key];
    if (!app || !app.enabled || !app.url) return;
    if (shownFor === key || snoozed(key)) return;
    close();
    shownFor = key;

    var wrap = document.createElement('div');
    wrap.id = 'fs-apk-popup';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Install ' + app.name);
    wrap.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;' +
      'max-width:480px;margin:0 auto;background:#14100a;color:#f5ead2;' +
      'border:1px solid #8a6d2f;border-radius:18px;padding:16px 18px;' +
      'box-shadow:0 18px 50px rgba(0,0,0,.65);font-family:inherit;';

    wrap.innerHTML =
      '<div style="display:flex;gap:12px;align-items:flex-start">' +
        '<div style="flex:0 0 auto;width:46px;height:46px;border-radius:12px;' +
          'background:#f5b921;color:#14100a;font-weight:800;display:flex;' +
          'align-items:center;justify-content:center;font-size:17px">FS</div>' +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-weight:800;font-size:16px">Install ' + app.name +
            ' <span style="color:#f5b921">v' + app.version + '</span></div>' +
          '<div style="font-size:13px;line-height:1.45;opacity:.88;margin-top:3px">' +
            app.desc + '</div>' +
          '<div style="font-size:12px;opacity:.65;margin-top:5px">Android &middot; ' +
            (app.size ? app.size + ' &middot; ' : '') + 'update langsung dari dalam aplikasi</div>' +
        '</div>' +
        '<button id="fs-apk-x" aria-label="Tutup" style="flex:0 0 auto;background:none;' +
          'border:none;color:#f5ead2;font-size:20px;line-height:1;cursor:pointer;padding:2px 4px">&times;</button>' +
      '</div>' +
      '<div style="display:flex;gap:10px;margin-top:14px">' +
        '<a id="fs-apk-install" href="' + app.url + '" style="flex:1;text-align:center;' +
          'background:#f5b921;color:#14100a;font-weight:800;text-decoration:none;' +
          'padding:12px;border-radius:12px;font-size:15px">Install Sekarang</a>' +
        '<button id="fs-apk-later" style="flex:0 0 auto;background:transparent;' +
          'color:#f5ead2;border:1px solid #8a6d2f;padding:12px 16px;border-radius:12px;' +
          'font-size:14px;cursor:pointer">Nanti</button>' +
      '</div>';

    document.body.appendChild(wrap);

    document.getElementById('fs-apk-x').onclick = function () { snooze(key, 0.25); close(); };
    document.getElementById('fs-apk-later').onclick = function () { snooze(key, 0.25); close(); };
    document.getElementById('fs-apk-install').onclick = function () { snooze(key, 30); };
  }

  function maybeShow() {
    var key = appForPage();
    if (key) latestReady.then(function () { setTimeout(function () { show(key); }, 1200); });
    else close();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', maybeShow);
  } else {
    maybeShow();
  }
  window.addEventListener('hashchange', maybeShow);
})();
