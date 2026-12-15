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
      version: '1.0.5',
      size: '16 MB',
      desc: 'Nonton TV Indonesia & dunia langsung dari HP: panduan acara, favorit, mini preview, dan fullscreen. Lebih ringan dan cepat daripada versi web.',
      url: 'https://freedomsyndicate.my.id/apk/FS-TV-1.0.5.apk',
      enabled: true
    },
    film: {
      name: 'FS FILM',
      version: '',
      size: '',
      desc: 'Film penuh, Drama Cina Sub Indo, dan anime dari sumber resmi, dengan label jujur FILM PENUH / TRAILER / KATALOG.',
      url: '',
      enabled: false /* AKTIFKAN setelah versi perbaikan crash terbit + direct link siap */
    },
    musik: {
      name: 'FS MUSIC',
      version: '6.1.3',
      size: '92 MB',
      desc: 'Katalog lagu dunia, playlist pribadi, unduhan offline, equalizer, dan kualitas audio tertinggi. Musik tetap jalan saat pindah aplikasi.',
      url: 'https://github.com/freedomsyndicate-owner/website/releases/download/fs-music-v6.1.3/FS-MUSIC-6.1.3.apk',
      enabled: true
    },
    tradeview: {
      name: 'FS TradeView',
      version: '3.2.10',
      size: '117 MB',
      desc: 'Chart crypto, forex, indeks & logam berbahasa Indonesia, drawing tools lengkap, Journal & Monitor trading, dan kalender ekonomi WIB.',
      url: 'https://github.com/freedomsyndicate-owner/website/releases/download/v3.2.10/FS-TradeView-3.2.10.apk',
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
            app.size + ' &middot; update langsung dari dalam aplikasi</div>' +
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
    if (key) setTimeout(function () { show(key); }, 1200);
    else close();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', maybeShow);
  } else {
    maybeShow();
  }
  window.addEventListener('hashchange', maybeShow);
})();
