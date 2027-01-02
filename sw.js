// FS PWA — service worker: cache shell situs + data Qur'an, cache jawaban
// API Qur'an/jadwal sholat yang sudah pernah dimuat (offline). Jangan
// sentuh stream audio/video, APK, atau request non-GET.
// FS-TV-CLEAN 20 Nov 2026: fs-v41 -> fs-v49 supaya semua browser pengunjung
// langsung mengambil hiburan.html baru (daftar TV bersih); cache lama dihapus
// otomatis saat aktivasi. FS TV MODE 22 Nov 2026: fs-v49 -> fs-v49 (tv.js baru).
// FS TV MODE v2.1 23 Nov 2026: fs-v49 -> fs-v49 (perbaiki tv.js: kartu
// film/musik yang dibuat lewat `card.onclick = ...` kini bisa difokus remote;
// tanpa bump ini TV tetap pakai tv.js lama dari cache).
// REDESIGN v6 16 Des 2026: fs-v49 -> fs-v49 (lapisan desain merah-putih;
// tanpa bump ini pengunjung lama tetap memegang halaman Ember dari cache).
// FOOTER v54.2 16 Des 2026: fs-v49 -> fs-v49 (footer grid rapi semua halaman).
// IKON SVG v54.1 16 Des 2026: fs-v49 -> fs-v49 (ikon premium + warna
// menyeluruh; tanpa bump ini pengunjung lama tetap memegang ikon emoji).
// MUSIK #6 28 Nov 2026: fs-v49 -> fs-v49 (Media Session API: musik & film
// tetap jalan saat HP buka aplikasi lain + kontrol layar kunci; tanpa bump
// ini HP bisa tetap memegang hiburan.html lama dari cache).
// MUSIK v54.4 16 Des 2026: fs-v49 -> fs-v49 (tidak ada preview 30 dtk;
// bump supaya shell hiburan.html di HP langsung terganti versi baru).
// BERANDA v2 v54.5 16 Des 2026: fs-v49 -> fs-v49 (Beranda v2 + a11y).
// PWA v54.6 16 Des 2026: fs-v49 -> fs-v49 (manifest+ikon merah-putih-hitam).
// LOGO FINAL v54.7 16 Des 2026: fs-v49 -> fs-v49 (logo Cincin Enam Pilar pilihan Asep).
// MUSIK v4 v54.8 16 Des 2026: fs-v49 -> fs-v49 (tampilan Musik Apple/Spotify/YT Music pilihan Asep).
// LOGO v54.11 17 Des 2026: fs-v49 -> fs-v49 (semua referensi logo ?v=54.11; cache logo biru lama di laptop/HP gugur).
// SPLASH v54.12 17 Des 2026: fs-v49 -> fs-v49 (animasi logo puzzle 3D saat Beranda dibuka).
// SPLASH v54.13 17 Des 2026: fs-v49 -> fs-v49 (durasi opening dipersingkat 1,7 detik).
// SPLASH v54.14 17 Des 2026: fs-v49 -> fs-v49 (durasi opening dikembalikan 2,75 detik).
// SPLASH v54.15 17 Des 2026: fs-v49 -> fs-v49 (durasi opening 5 detik).
// SIDEBAR+SPLASH v54.16 17 Des 2026: fs-v49 -> fs-v49.
// POPUP v54.17 17 Des 2026: fs-v49 -> fs-v49 (popup tengah transparan FS).
// JOURNAL v54.18 20 Des 2026: fs-v49 -> fs-v49 (sidebar Journal tampil lagi di HP + teks aria-label bocor dibersihkan).
// JOURNAL v54.19 20 Des 2026: fs-v49 -> fs-v49 (footer sidebar Journal ringkas di HP, grup tab tidak tertutup).
// v54.22 20 Des 2026: fs-v49 -> fs-v49 (PANEL hilang total dari tampilan, verifikasi kode donasi updateProofs).
// TRADEVIEW v54.23 20 Des 2026: fs-v49 -> fs-v49 (Quant berisi, Watchlist 17, peringatan menyatu, chart hitam FS).
// TRADEVIEW v54.25 20 Des 2026: fs-v49 -> fs-v49 (drawing 26, indikator 45, alert tren/indikator/voice, paper, unduh journal).
// TRADEVIEW v54.30 20 Des 2026: fs-v49 -> fs-v49 (indikator 109, tab Pantau/Jelajahi/Komunitas/Journal/Pro/Menu sama APK, Monitor sama).
// TRADEVIEW v54.28 20 Des 2026: fs-v49 -> fs-v49 (indikator 88, kalender ekonomi, analisis lanjutan, backtest 7 strategi, PIN journal; dibangun sebagai 54.26, dinomori ulang karena live sudah 54.27).
// POPUP v54.31 20 Des 2026: fs-v49 -> fs-v49 (query fs-apk-popup.js seragam ?v=5 di ai/game/trading + shell, sama hiburan).
// TV+FILM v54.32 20 Des 2026: fs-v49 -> fs-v49 (TV Nasional rantai putar, kartu bersih, season FS CINEMA).
// BROKER+KALENDER v54.33 20 Des 2026: fs-v49 -> fs-v49 (broker API terenkripsi lokal, kalender proxy /cal).
// TV NASIONAL 1.0.21 v54.34 20 Des 2026: fs-v49 -> fs-v49 (25 channel sama APK FS TV 1.0.21, no-referrer, wrapper sindikasi iNews).
// BROKER ORDER LIVE v54.35 20 Des 2026: fs-v49 -> fs-v49 (order live uang asli + konfirmasi eksplisit).
// FS CLOUD v54.36 20 Des 2026: fs-v49 -> fs-v49 (FS CLOUD tampil di daftar APK, popup, update).
// IPHONE v54.41 21 Des 2026: fs-v50 -> fs-v51 (versi iPhone Safari Tambah ke Layar Utama, iOS tanpa tombol APK).
// BERANDA v54.42 21 Des 2026: fs-v51 -> fs-v52 (dashboard fs-dash dibuang dari Beranda saja, hero manifesto paling atas).
// TICKER v54.43 21 Des 2026: fs-v52 -> fs-v53 (tulisan berjalan pengumuman Beranda).
// DASHBOARD v54.45 21 Des 2026: fs-v54 -> fs-v55 (dashboard fs-dash dihapus dari semua tab, perintah Asep).
// UNDANGAN v54.46 21 Des 2026: fs-v55 -> fs-v56 (contoh undangan digital undangan.html masuk shell).
// CLOUD UNLIMITED v54.49 22 Des 2026: fs-v58 -> fs-v60 (Cloud Unlimited di atas, galeri foto APK, penjelasan perinci).
// FOTO APK+CLOUD v54.48 22 Des 2026: fs-v57 -> fs-v58 (foto isi APK, Aplikasi Mod dihapus, tab Cloud).
// UNDANGAN v54.47 21 Des 2026: fs-v56 -> fs-v57 (nama tamu bawaan sampul netral Bapak/Ibu/Saudara/i kecuali ?to=).
// BROKER LOCK v54.44 21 Des 2026: fs-v53 -> fs-v54 (eksekusi order live dikunci ulang menunggu San langsung).
var FS_CACHE = 'fs-v95' // v54.85 beranda tata letak. // v54.84 Journal sidebar terang menu Trading. // v54.83 kartu tools 939. // v54.82 katalog FS GAME 1.6.1 (1.621 game).; // v54.79 font Arab + chip Religion + judul Ibadah. // v54.78 1 Jan 2027: Al-Qur'an + Jawa pindah ke tab Religion. // v54.73 28 Des 2026: dua tombol unduh Android (HP) + Android TV per kartu.
var FS_SHELL = [
  '/', '/index.html', '/hiburan.html', '/tools.html', '/ibadah.html',
  '/ai.html', '/undangan.html', '/trading.html', '/game.html', '/update.html', '/fs-apk-popup.js?v=7', '/lainnya.html', '/garapan.html', '/journal.html',
  '/style.css', '/fs-v49.css', '/fs-v49.js', '/tv.js', '/manifest.webmanifest', '/manifest.json', '/icon-192.png?v=54.11', '/icon-512.png?v=54.11',
  '/icon-maskable-512.png?v=54.11', '/apple-touch-icon.png?v=54.11'
];
// Muat halaman juga pakai cache:'no-cache' supaya fetch service worker tidak
// memakai salinan HTTP lama (GitHub Pages max-age=600) — update halaman jadi
// langsung tampil, bukan 10 menit kemudian.
// Data Qur'an lokal (Arab + Latin + terjemahan ID, ~3,1 MB / ~0,8 MB gzip).
// Diunduh sekali saat install; kalau gagal (mis. koneksi putus), install
// tetap lanjut dan file dimuat malas oleh tab Qur'an lalu tersimpan di cache.
var FS_QURAN_DATA = '/data/quran.json';
// Host API yang jawabannya boleh disimpan untuk offline (GET saja).
var FS_API_HOSTS = [
  'api.alquran.cloud', 'api.myquran.com', 'api.aladhan.com',
  'fonts.googleapis.com', 'fonts.gstatic.com'
];
self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(FS_CACHE).then(function(c){ return c.addAll(FS_SHELL); })
      .then(function(){ return caches.open(FS_CACHE).then(function(c){ return c.add(FS_QURAN_DATA).catch(function(){}); }); })
      .then(function(){ return self.skipWaiting(); })
  );
});
self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k !== FS_CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // API Qur'an / jadwal sholat / font: cache dulu, perbarui di belakang
  // layar — yang pernah dimuat sekali tetap tampil saat offline.
  if (url.origin !== self.location.origin) {
    if (FS_API_HOSTS.indexOf(url.hostname) !== -1) {
      e.respondWith(caches.open(FS_CACHE).then(function(c){
        return c.match(req).then(function(cached){
          var net = fetch(req).then(function(res){
            if (res && res.ok) { var copy = res.clone(); c.put(req, copy); }
            return res;
          }).catch(function(){ return cached; });
          return cached || net;
        });
      }));
    }
    return;
  }
  if (url.pathname.endsWith('.apk')) return;
  if (req.headers.get('range')) return;
  var isPage = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/';
  if (isPage) {
    // Halaman: jaringan dulu, cache sebagai cadangan (supaya update langsung tampil).
    // cache:'no-cache' = selalu tanya server (304 kalau belum berubah), jangan
    // pakai salinan HTTP lama — kalau tidak, push halaman baru baru tampil
    // setelah cache browser kedaluwarsa.
    e.respondWith(fetch(req, {cache: 'no-cache'}).then(function(res){
      var copy = res.clone();
      caches.open(FS_CACHE).then(function(c){ c.put(req, copy); });
      return res;
    }).catch(function(){ return caches.match(req).then(function(r){ return r || caches.match('/index.html'); }); }));
  } else {
    // Aset statis (termasuk data/quran.json): cache dulu, perbarui di belakang layar.
    e.respondWith(caches.match(req).then(function(cached){
      var net = fetch(req).then(function(res){
        if (res && res.ok) { var copy = res.clone(); caches.open(FS_CACHE).then(function(c){ c.put(req, copy); }); }
        return res;
      }).catch(function(){ return cached; });
      return cached || net;
    }));
  }
});
