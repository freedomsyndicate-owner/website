/* FS Stats Beacon — catat kunjungan website sekali per hari per browser.
   Menulis SATU angka timestamp ke:
     stats/webVisits/<yyyy-MM-dd>/<visitorId>
   di RTDB freedomsyndicatecloud-default-rtdb. Tidak ada cookie pelacak,
   tidak ada lokasi, tidak ada user-agent/referrer yang dikirim.
   visitorId acak disimpan di localStorage (fs-stats-visitor-id) dan
   tanggal kirim terakhir di fs-stats-visit-date; hari yang sama tidak
   dikirim dua kali. Gagal apa pun = diam (fail-silent), halaman tidak
   terganggu. Pasang: <script src="fs-stats-beacon.js" defer></script>
   sebelum </body> di setiap halaman website. Beacon baru benar-benar
   mencatat setelah file ini terpasang di website DAN rules node stats
   (firebase-rules-stats.json) dipublish Owner di Firebase Console. */
(function () {
  'use strict';

  var DB_BASE = 'https://freedomsyndicatecloud-default-rtdb.firebaseio.com';
  var ALLOWED_HOSTS = ['freedomsyndicate.my.id', 'www.freedomsyndicate.my.id'];
  var ID_KEY = 'fs-stats-visitor-id';
  var DATE_KEY = 'fs-stats-visit-date';

  try {
    if (ALLOWED_HOSTS.indexOf(location.hostname) === -1) return;
    if (!window.localStorage || !window.fetch) return;

    var now = new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    var today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());

    if (localStorage.getItem(DATE_KEY) === today) return;

    var visitorId = localStorage.getItem(ID_KEY);
    if (!visitorId || !/^[A-Za-z0-9_-]{16,64}$/.test(visitorId)) {
      var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
      visitorId = '';
      if (window.crypto && crypto.getRandomValues) {
        var bytes = new Uint8Array(22);
        crypto.getRandomValues(bytes);
        for (var i = 0; i < bytes.length; i++) visitorId += chars[bytes[i] % chars.length];
      } else {
        for (var j = 0; j < 22; j++) visitorId += chars[Math.floor(Math.random() * chars.length)];
      }
      localStorage.setItem(ID_KEY, visitorId);
    }

    var url = DB_BASE + '/stats/webVisits/' + today + '/' +
      encodeURIComponent(visitorId) + '.json';

    fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Date.now()),
      credentials: 'omit',
      cache: 'no-store',
      keepalive: true
    }).then(function (res) {
      /* Tandai terkirim hanya bila server menerima; bila rules belum
         dipublish (401/403) kunjungan dicoba lagi di halaman berikutnya. */
      if (res && res.ok) {
        try { localStorage.setItem(DATE_KEY, today); } catch (e) { /* diam */ }
      }
    }).catch(function () { /* fail-silent */ });
  } catch (e) { /* fail-silent: statistik tidak boleh mengganggu halaman */ }
})();
