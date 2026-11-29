/* FS BENTO — auto-hide bottom tab bar (hide on scroll down, show on scroll up).
   Dipakai SEMUA halaman (Beranda, Journal, Hiburan, dll). Jangan ubah logika
   scroll halaman lain; script ini hanya menambah/menghapus class .nav-hidden
   pada bar bawah. Sengaja TIDAK memakai display:none — bar meluncur halus
   (transform), dan ruang bawah yang dicadangkan untuk bar TETAP dicadangkan
   supaya interval chart / konten bawah tidak ketutup saat bar muncul lagi. */
(function () {
  var SELECTOR = '.bottomnav, .fs-bottomnav, .fsx-bnav';
  var HIDE_AFTER = 60;    /* px dari atas sebelum boleh sembunyi */
  var DEADBAND = 8;       /* px gerak scroll minimal supaya tidak berkedip */
  var TAP_GRACE_MS = 1500;/* jangan sembunyikan sesaat setelah bar diketuk */
  var lastY = window.scrollY || 0;
  var lastTap = 0;
  var ticking = false;

  function bars() {
    return document.querySelectorAll(SELECTOR);
  }
  /* Journal (dan beberapa halaman lain): html overflow:hidden, scroll
     sebenarnya terjadi di dalam .tab-content aktif — window.scrollY
     selalu 0 di sana, jadi handler window-scroll saja tidak pernah
     menyembunyikan bar. Baca posisi scroll efektif dari keduanya. */
  function effY() {
    var y = window.scrollY || 0;
    var act = document.querySelector('.tab-content.active');
    if (act) y = Math.max(y, act.scrollTop || 0);
    return y;
  }
  document.addEventListener('pointerdown', function (e) {
    var nav = e.target && e.target.closest ? e.target.closest(SELECTOR) : null;
    if (nav) lastTap = Date.now();
  }, { passive: true });

  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var y = effY();
      var dy = y - lastY;
      if (Math.abs(dy) < DEADBAND) return; /* goyangan kecil: abaikan */
      lastY = y;
      var hide = y > HIDE_AFTER && dy > 0 && (Date.now() - lastTap) > TAP_GRACE_MS;
      var reshown = false;
      bars().forEach(function (nav) {
        var had = nav.classList.contains('nav-hidden');
        nav.classList.toggle('nav-hidden', hide);
        if (had && !hide) reshown = true;
      });
      /* Bar muncul lagi: ukur ulang ruang bawah chart (fitBottom) SETELAH
         transisi 0.25s selesai, supaya rect nav sudah di posisi akhir.
         Saat bar sembunyi, sengaja TIDAK mengukur ulang — ruang bawah
         tetap dicadangkan seperti semula. */
      if (reshown) setTimeout(function () {
        try { if (window.FSChart && FSChart.fitChart) FSChart.fitChart(); } catch (e) {}
      }, 320);
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  /* Tangkap scroll dari container dalam (tidak bubble, tapi listener di
     tiap .tab-content langsung menerimanya). */
  document.querySelectorAll('.tab-content').forEach(function (el) {
    el.addEventListener('scroll', onScroll, { passive: true });
  });
  /* Saat halaman dimuat di tengah (mis. kembali dari halaman lain), bar tampil. */
})();
