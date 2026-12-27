/* FS APK install popup v54.72 navigasi tetap bisa diklik (backdrop pointer-events:none, z di bawah topbar/sidebar/bottomnav; hanya kartu popup menerima klik); v54.41 versi iPhone (iOS tanpa tombol APK, standalone diam); v54.36 FS CLOUD tampil; v54.29 dua jalan — muncul sesuai halaman website.
   Versi/tautan HANYA dari config resmi per aplikasi; tidak ada fallback basi.
   Config gagal/kosong -> popup tidak menawarkan unduhan.
   Pasang: <script src="fs-apk-popup.js?v=5" defer></script> sebelum </body>. */
(function () {
  'use strict';
  var CONFIG_BASE = 'https://freedomsyndicatecloud-default-rtdb.firebaseio.com/config/panel/';
  var APPS = {
    tradeview: { name: 'FS TradeView', desc: 'Pantau chart dan sinyal trading langsung dari HP.' },
    music:     { name: 'FS MUSIC',     desc: 'Dengarkan musik favorit, playlist, dan unduhan offline dari HP.' },
    tv:        { name: 'FS TV',        desc: 'Nonton TV Indonesia dan dunia langsung dari HP, ringan dan cepat.' },
    agent:     { name: 'FS AGENT',     desc: 'Agen AI Freedom Syndicate dalam satu aplikasi Android.' },
    game:      { name: 'FS GAME',      desc: 'Game Freedom Syndicate langsung dari HP.' },
    cloud:     { name: 'FS CLOUD',     desc: 'Foto, video, dan dokumen tersimpan di Telegram kamu sendiri. Brankas terenkripsi, kunci PIN.' }
  };

  function appForPage(pathname, hash) {
    var path = String(pathname == null ? location.pathname : pathname).toLowerCase();
    var h = String(hash == null ? location.hash : hash).toLowerCase();
    if (path.indexOf('hiburan') !== -1) {
      if (h.indexOf('musik') !== -1 || h.indexOf('music') !== -1) return 'music';
      if (h.indexOf('tv') !== -1) return 'tv';
      return null;
    }
    if (path.indexOf('trading') !== -1 || path.indexOf('chart') !== -1) return 'tradeview';
    if (path.indexOf('ai.html') !== -1) return 'agent';
    if (path.indexOf('game.html') !== -1) return 'game';
    if (path.indexOf('tools') !== -1 && h.indexOf('cloud') !== -1) return 'cloud';
    return null;
  }

  /* Keputusan murni dari config, supaya bisa diuji tanpa browser. */
  function decide(cfg, key) {
    if (!cfg || typeof cfg !== 'object' ||
        typeof cfg.latestVersion !== 'string' || !cfg.latestVersion ||
        typeof cfg.apkUrl !== 'string' || cfg.apkUrl.indexOf('https://') !== 0) {
      return { state: 'unannounced' };
    }
    if (cfg.maintenance === true) {
      return { state: 'maintenance', version: cfg.latestVersion,
               message: (typeof cfg.maintenanceMessage === 'string' && cfg.maintenanceMessage) ||
                        'Unduhan ditutup sementara, silakan coba lagi nanti.' };
    }
    var gated = cfg.updateDonationRequired === true;
    return { state: 'ready', version: cfg.latestVersion,
             url: cfg.apkUrl,
             updateUrl: key ? 'update.html?app=' + key : null,
             donationGate: gated };
  }

  var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  var isIOS = /iPhone|iPad|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isStandalone = typeof window !== 'undefined' &&
    (window.navigator.standalone === true ||
     (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
  if (typeof window !== 'undefined') window.__fsApkPopup = { appForPage: appForPage, decide: decide, APPS: APPS, isIOS: isIOS, isStandalone: isStandalone };
  if (typeof document === 'undefined') return;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function snoozed(key) {
    try { return Date.now() < parseInt(localStorage.getItem('fs-apk-popup3-' + key) || '0', 10); }
    catch (e) { return false; }
  }
  function snooze(key, days) {
    try { localStorage.setItem('fs-apk-popup3-' + key, String(Date.now() + days * 24 * 60 * 60 * 1000)); } catch (e) {}
  }
  var shownFor = null;
  function close() { var el = document.getElementById('fs-apk-popup'); if (el) el.remove(); shownFor = null; }

  function show(key, d) {
    var app = APPS[key];
    if (!app || shownFor === key || snoozed(key)) return;
    close(); shownFor = key;
    var wrap = document.createElement('div');
    wrap.id = 'fs-apk-popup';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Install ' + app.name);
    wrap.style.cssText = 'position:fixed;inset:0;z-index:850;pointer-events:none;touch-action:pan-y;display:flex;' +
      'align-items:center;justify-content:center;padding:20px;box-sizing:border-box;' +
      'background:rgba(5,2,3,.45);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);' +
      'font-family:inherit;animation:fsPopFade .35s ease both';
    if (!document.getElementById('fs-pop-anim')) {
      var st = document.createElement('style'); st.id = 'fs-pop-anim';
      st.textContent = '@keyframes fsPopFade{from{opacity:0}to{opacity:1}}' +
        '@keyframes fsPopNaik{from{opacity:0;transform:translateY(22px) scale(.96)}to{opacity:1;transform:none}}';
      document.head.appendChild(st);
    }
    var maintenance = d.state === 'maintenance';
    var gateNote = (!maintenance && d.donationGate)
      ? '<div style="font-size:12px;color:rgba(255,255,255,.72);margin-top:8px;line-height:1.55">Pengguna baru unduh gratis. Sudah punya versi lama? Update lewat gerbang donasi di halaman update.</div>' : '';
    var btnMain = 'display:block;text-align:center;background:linear-gradient(90deg,#E11D2E,#c40f22);color:#fff;font-weight:800;text-decoration:none;' +
      'padding:13px;border-radius:13px;font-size:15px;box-shadow:0 10px 26px rgba(225,29,46,.42),inset 0 1px 0 rgba(255,255,255,.28)';
    var btnAlt = 'display:block;text-align:center;background:rgba(255,255,255,.06);color:#fff;font-weight:700;text-decoration:none;' +
      'padding:13px;border-radius:13px;font-size:14px;border:1px solid rgba(255,255,255,.22)';
    var btnLater = '<button id="fs-apk-later" style="width:100%;background:transparent;color:rgba(255,255,255,.75);' +
      'border:0;padding:6px;border-radius:13px;font-size:14px;cursor:pointer;font-family:inherit">Nanti</button>';
    var iphone = isIOS && !maintenance;
    var actions = iphone
      ? '<div style="flex:1;display:flex;flex-direction:column;gap:10px;min-width:0">' +
        '<button id="fs-apk-iphone" style="' + btnMain + ';border:0;cursor:pointer;font-family:inherit;width:100%">Buka versi iPhone</button>' +
        btnLater + '</div>'
      : maintenance
      ? '<button id="fs-apk-later" style="flex:1;text-align:center;background:rgba(255,255,255,.08);color:#fff;font-weight:800;' +
        'padding:13px;border-radius:13px;font-size:15px;border:1px solid rgba(255,255,255,.2);cursor:pointer;font-family:inherit">Mengerti</button>'
      : '<div style="flex:1;display:flex;flex-direction:column;gap:10px;min-width:0">' +
        '<a id="fs-apk-install" href="' + esc(d.url) + '" rel="noopener" style="' + btnMain + '">' +
          (d.donationGate ? 'Unduh gratis \u2014 pengguna baru' : 'Install Sekarang') + '</a>' +
        (d.updateUrl ? '<a id="fs-apk-update" href="' + esc(d.updateUrl) + '" style="' + btnAlt + '">' +
          (d.donationGate ? 'Update dari versi lama \u2014 gerbang donasi' : 'Info update') + '</a>' : '') +
        btnLater + '</div>';
    wrap.innerHTML =
      '<div style="position:relative;pointer-events:auto;touch-action:manipulation;width:100%;max-width:420px;box-sizing:border-box;border-radius:24px;padding:22px 20px 20px;' +
        'background:linear-gradient(165deg,rgba(255,255,255,.10),rgba(16,10,11,.72) 45%,rgba(225,29,46,.10));' +
        'border:1px solid rgba(255,255,255,.16);color:#fff;' +
        'backdrop-filter:blur(22px) saturate(1.6);-webkit-backdrop-filter:blur(22px) saturate(1.6);' +
        'box-shadow:0 28px 70px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.18);' +
        'animation:fsPopNaik .45s cubic-bezier(.22,1,.36,1) both">' +
      '<div style="display:flex;gap:13px;align-items:flex-start">' +
        '<img src="icon-512.png?v=54.11" alt="" style="flex:0 0 auto;width:50px;height:50px;border-radius:14px;' +
          'box-shadow:0 0 0 1.5px rgba(225,29,46,.65),0 10px 24px rgba(225,29,46,.35)">' +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-weight:800;font-size:16.5px;line-height:1.3;overflow-wrap:anywhere">' +
            (maintenance ? esc(app.name) + ' sedang perawatan' : iphone ? esc(app.name) + ' versi iPhone' : 'Install ' + esc(app.name)) +
            ' <span style="color:#ff4657">v' + esc(d.version) + '</span></div>' +
          '<div style="font-size:13px;line-height:1.5;color:rgba(255,255,255,.82);margin-top:4px;overflow-wrap:anywhere">' +
            (maintenance ? esc(d.message) : iphone
              ? 'iPhone tidak bisa memasang file APK. Pakai versi iPhone dari website ini: isi sama, akun dan status Pro sama. Ini versi web untuk iPhone, bukan aplikasi App Store.'
              : esc(app.desc)) + '</div>' +
          '<div style="font-size:12px;color:rgba(255,255,255,.55);margin-top:6px">' +
            (iphone ? 'Safari &middot; Tambah ke Layar Utama' : 'Android &middot; update langsung dari dalam aplikasi') + '</div>' +
          gateNote +
        '</div>' +
        '<button id="fs-apk-x" aria-label="Tutup" style="flex:0 0 auto;width:32px;height:32px;border-radius:11px;' +
          'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);color:#fff;' +
          'font-size:17px;line-height:1;cursor:pointer">&times;</button>' +
      '</div>' +
      '<div style="display:flex;gap:10px;margin-top:18px">' + actions + '</div></div>';
    wrap.addEventListener('click', function (e) { if (e.target === wrap) { snooze(key, 0.25); close(); } });
    document.body.appendChild(wrap);
    document.getElementById('fs-apk-x').onclick = function () { snooze(key, 0.25); close(); };
    var later = document.getElementById('fs-apk-later');
    if (later) later.onclick = function () { snooze(key, 0.25); close(); };
    var ipBtn = document.getElementById('fs-apk-iphone');
    if (ipBtn) ipBtn.onclick = function () {
      snooze(key, 30); close();
      if (window.FS_IOS && window.FS_IOS.guide) window.FS_IOS.guide();
      else location.href = 'tools.html#download-iphone';
    };
    var install = document.getElementById('fs-apk-install');
    if (install) install.onclick = function () { snooze(key, 30); };
    var upd = document.getElementById('fs-apk-update');
    if (upd) upd.onclick = function () { snooze(key, 30); };
  }

  function fetchConfig(key) {
    var opts = { cache: 'no-store' }; var timer = null;
    if (window.AbortController) { var c = new AbortController(); opts.signal = c.signal;
      timer = setTimeout(function () { c.abort(); }, 6000); }
    return fetch(CONFIG_BASE + key + '.json', opts).then(function (r) {
      if (!r.ok) throw new Error('config'); return r.json();
    }).then(function (cfg) { if (timer) clearTimeout(timer); return cfg; },
            function (e) { if (timer) clearTimeout(timer); throw e; });
  }

  function maybeShow() {
    if (isStandalone) { close(); return; } /* sudah terpasang: jangan tawari pasang lagi */
    var key = appForPage();
    if (!key) { close(); return; }
    fetchConfig(key).then(function (cfg) {
      var d = decide(cfg, key);
      if (d.state === 'unannounced') return; /* jangan tawarkan unduhan palsu */
      setTimeout(function () { show(key, d); }, 900);
    }).catch(function () { /* config gagal: diam, tanpa fallback basi */ });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', maybeShow);
  else maybeShow();
  window.addEventListener('hashchange', maybeShow);
})();
