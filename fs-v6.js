/* FS v6 — gerak lapisan desain: ember halus, reveal koreografi,
   tab bar menyusut saat scroll turun. Tanpa mengubah fungsi halaman. */
(function () {
  'use strict';
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Ember: maks 26 titik, transform/opacity saja */
  if (!reduced && !document.getElementById('fsc-chartarea') && !document.getElementById('fs-v6-embers')) {
    var box = document.createElement('div');
    box.id = 'fs-v6-embers';
    box.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 26; i++) {
      var d = document.createElement('i');
      var s = 2 + Math.random() * 3;
      d.style.width = s + 'px';
      d.style.height = s + 'px';
      d.style.left = (Math.random() * 100) + 'vw';
      d.style.top = (55 + Math.random() * 55) + 'vh';
      d.style.animationDuration = (11 + Math.random() * 14) + 's';
      d.style.animationDelay = (-Math.random() * 18) + 's';
      box.appendChild(d);
    }
    document.body.appendChild(box);
  }

  /* Reveal: hanya elemen blok utama, sekali jalan, berurutan halus */
  if (!reduced && 'IntersectionObserver' in window) {
    var targets = document.querySelectorAll(
      '.intro-box, .content-box, .fsb-card, .menu-card, .social-btn, .journal-btn'
    );
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('fs-v6-in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -4% 0px' });
    var n = 0;
    targets.forEach(function (el) {
      if (n >= 60) return;
      n++;
      el.classList.add('fs-v6-reveal');
      el.style.transitionDelay = ((n % 6) * 55) + 'ms';
      io.observe(el);
    });
    /* Pengaman: apa pun yang belum muncul dalam 2,5 dtk ditampilkan */
    setTimeout(function () {
      document.querySelectorAll('.fs-v6-reveal:not(.fs-v6-in)').forEach(function (el) {
        el.classList.add('fs-v6-in');
      });
    }, 2500);
  }

  /* Tab bar bawah menyusut saat scroll turun, kembali saat naik */
  var nav = document.querySelector('.bottomnav');
  if (nav && !reduced) {
    var lastY = window.scrollY || 0, ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var y = window.scrollY || 0;
        if (y > 140 && y > lastY + 6) nav.classList.add('v6-shrink');
        else if (y < lastY - 6 || y < 60) nav.classList.remove('v6-shrink');
        lastY = y;
        ticking = false;
      });
    }, { passive: true });
  }
})();
