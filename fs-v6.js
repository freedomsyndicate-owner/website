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

/* FS ICONS v54.1 — iconizer runtime: emoji UI yang diset lewat JS
   (status, toast, label, tombol toggle) diganti ikon SVG yang sama
   dengan chrome statis. Bendera negara dan isi konten pengguna
   (jurnal/chat) tidak disentuh. */
(function () {
  'use strict';
  var MAP = {"🏠":"home","📈":"trending-up","📉":"trending-down","📊":"bar-chart","💰":"wallet","📺":"tv","🎬":"clapper","🎵":"music","🎶":"music","📖":"book","📚":"books","🎮":"gamepad","🕌":"mosque","🛠️":"tools","🛠":"tools","⬇️":"download","⬇":"download","⬆":"upload","⬆️":"upload","🗣️":"megaphone","🗣":"megaphone","📢":"megaphone","📱":"phone","📲":"phone","🤖":"robot","🔍":"search","🔎":"search","☰":"menu","✕":"x","✨":"sparkles","✦":"sparkles","🛡️":"shield","🛡":"shield","⚠️":"alert","⚠":"alert","⏳":"loader","▶":"play","▶️":"play","⏸":"pause","⏸️":"pause","❚":"pause","⏹":"stop","⏹️":"stop","⏭":"next","⏭️":"next","⏮":"prev","⏮️":"prev","🔄":"refresh","🔁":"repeat","🔂":"repeat-one","🔀":"shuffle","⭐":"star-fill","★":"star-fill","☆":"star","✅":"check-circle","✓":"check","⬜":"square","🔥":"flame","📡":"satellite","🛰️":"satellite","🛰":"satellite","⚽":"soccer","🌐":"globe","🌍":"globe","🌏":"globe","📰":"newspaper","🎭":"masks","🔒":"lock","👁":"eye","👁️":"eye","🕒":"clock","⏰":"clock","⏱":"timer","⏱️":"timer","🎤":"mic","🎙️":"mic","🎙":"mic","🎧":"headphones","🗑️":"trash","🗑":"trash","🧩":"puzzle","📁":"folder","📂":"folder","📅":"calendar","🗓️":"calendar","🗓":"calendar","📋":"clipboard","📌":"pushpin","📍":"pin","🔗":"link","🛒":"cart","🎁":"gift","🏦":"bank","🪂":"parachute","💬":"chat","ℹ️":"info","ℹ":"info","🎥":"video","📷":"image","🧒":"smile","🧸":"teddy","🍥":"sparkles","✏️":"edit","✏":"edit","✎":"edit","⚡":"zap","🎯":"target","🚀":"rocket","🏆":"trophy","🧱":"brick","🏎️":"car","🏎":"car","💣":"bomb","🐤":"bird","🦖":"dino","🕹️":"joystick","🕹":"joystick","🔢":"hash","👑":"crown","👾":"alien","🛸":"ufo","🏁":"flag","💜":"heart","♡":"heart","🌙":"moon","🎸":"guitar","🥁":"drum","🪘":"drum","🎷":"sax","🎞️":"film","🎞":"film","📝":"memo","📥":"inbox","📤":"send","🎨":"palette","✂️":"scissors","✂":"scissors","🖼️":"image","🖼":"image","📦":"package","💾":"save","💳":"card","🏢":"building","👤":"user","👥":"users","🏋️":"dumbbell","🏋":"dumbbell","💪":"muscle","🦵":"leg","😖":"frown","😕":"frown","😂":"laugh","💥":"burst","📴":"phone-off","🔊":"speaker","📿":"beads","🔖":"bookmark","●":"dot","🔴":"dot","🔵":"dot","🟢":"dot","🟣":"dot","🟡":"dot","🟠":"dot","🟥":"square-fill","🟦":"square-fill","🟨":"square-fill","▲":"tri-up","▼":"tri-down","◀":"tri-left","◆":"diamond","▾":"chev-down","▴":"chev-up","➖":"minus","＋":"plus","➤":"arrow-right","↔":"expand","↔️":"expand","↗":"trending-up","↘":"trending-down","⚑":"flag","⚙":"gear","⚙️":"gear","⠿":"grip","▦":"grid","⋯":"more","💸":"wallet","📄":"memo","🏴":"flag","🏳️":"flag"};
  var KEYS = Object.keys(MAP).sort(function (a, b) { return b.length - a.length; });
  var SKIP = 'script,style,textarea,input,select,option,[contenteditable],[data-no-icon],' +
    '.h-det,.h-header,.ai-msg,.chat-msg,.msg-bubble,canvas';
  function iconFor(text, i) {
    for (var k = 0; k < KEYS.length; k++) {
      if (text.startsWith(KEYS[k], i)) return KEYS[k];
    }
    return null;
  }
  function hasEmoji(text) {
    for (var k = 0; k < KEYS.length; k++) if (text.indexOf(KEYS[k]) !== -1) return true;
    return false;
  }
  function processTextNode(node) {
    var text = node.nodeValue;
    if (!text || !hasEmoji(text)) return;
    var parent = node.parentElement;
    if (!parent || parent.closest(SKIP)) return;
    var frag = document.createDocumentFragment();
    var i = 0, last = 0, changed = false;
    while (i < text.length) {
      var hit = iconFor(text, i);
      if (hit) {
        if (i > last) frag.appendChild(document.createTextNode(text.slice(last, i)));
        var el = document.createElement('i');
        el.className = 'fs-ico fs-ico-' + MAP[hit];
        el.setAttribute('aria-hidden', 'true');
        frag.appendChild(el);
        i += hit.length; last = i; changed = true;
      } else i++;
    }
    if (!changed) return;
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { processTextNode(root); return; }
    if (root.nodeType !== 1) return;
    if (root.matches && root.matches(SKIP)) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        return n.parentElement && !n.parentElement.closest(SKIP)
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(processTextNode);
  }
  function start() {
    walk(document.body);
    if (!('MutationObserver' in window)) return;
    var pending = [], scheduled = false;
    var mo = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        if (m.type === 'characterData') pending.push(m.target);
        m.addedNodes && m.addedNodes.forEach(function (n) { pending.push(n); });
      });
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(function () {
        scheduled = false;
        var batch = pending; pending = [];
        mo.disconnect();
        batch.forEach(walk);
        mo.observe(document.body, { childList: true, subtree: true, characterData: true });
      });
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* Sidebar TikTok v54.16: kepala profil+cari, ciutkan, permanen di desktop,
   bangun sidebar standar di halaman yang belum punya. */
(function(){
  var MENU=[['MENU',null],['Beranda','index.html','fs-ico-home'],['Trading','trading.html','fs-ico-trending-up'],
   ['Garapan','garapan.html','fs-ico-wallet'],['Hiburan','hiburan.html','fs-ico-clapper'],['Musik','hiburan.html#musik','fs-ico-music'],
   ['IBADAH',null],['Religion','religion.html','fs-ico-book'],['Agent Ai','ai.html','fs-ico-robot'],
   ['Journal VIP','journal.html','fs-ico-trending-up'],['Tools','tools.html','fs-ico-tools'],['Game','game.html','fs-ico-gamepad']];
  function bangun(){
    var nav=document.createElement('nav');nav.className='sidebar';nav.id='sidebar';
    var page=(location.pathname.split('/').pop()||'index.html');
    var ul=document.createElement('ul');ul.className='sidebar-menu';
    MENU.forEach(function(m){
      var li=document.createElement('li');
      if(!m[1]){li.className='side-label';li.textContent=m[0];}
      else{var b=document.createElement('button');
        b.innerHTML='<i class="fs-ico '+m[2]+'" aria-hidden="true"></i><span class="tx">'+m[0]+'</span>';
        if(m[1].split('#')[0]===page)b.className='active-tab';
        b.onclick=function(){location.href=m[1]};li.appendChild(b);}
      ul.appendChild(li);});
    nav.appendChild(ul);document.body.appendChild(nav);
    var ov=document.createElement('div');ov.className='page-overlay';ov.id='pageOverlay';
    ov.onclick=function(){nav.classList.remove('active');ov.classList.remove('active')};
    document.body.appendChild(ov);
    if(!document.querySelector('.menu-toggle')){
      var fab=document.createElement('button');fab.className='fs-side-fab';fab.setAttribute('aria-label','Buka menu');
      fab.innerHTML='<i class="fs-ico fs-ico-menu" aria-hidden="true"></i>';
      fab.onclick=function(){nav.classList.toggle('active');ov.classList.toggle('active')};
      document.body.appendChild(fab);}
    return nav;
  }
  function mulai(){
    var nav=document.querySelector('.sidebar')||bangun();
    /* v54.80: menu IBADAH hanya satu entri Religion di semua halaman.
       Hapus entri terpisah Al Qur'an/Jawa dan Religion ganda (hardcoded
       maupun hasil injeksi lama), sisakan tepat satu Religion. */
    (function(){
      var menu0=nav.querySelector('.sidebar-menu'); if(!menu0)return;
      var seenReligion=false;
      menu0.querySelectorAll('li').forEach(function(li){
        var t=(li.textContent||'').trim();
        if(/^(Al Qur'an|ꦗ?\s*Jawa)$/.test(t)||/ibadah\.html#jawa/.test(li.innerHTML)){li.remove();return;}
        if(t==='Religion'){if(seenReligion){li.remove();return;}seenReligion=true;
          li.querySelector('button')&&li.querySelector('button').setAttribute('data-fs-religion','1');}
      });
    })();
    if(!nav.querySelector('[data-fs-religion]')){
      var menu=nav.querySelector('.sidebar-menu');
      if(menu){var li=document.createElement('li');
        var rb=document.createElement('button');rb.setAttribute('data-fs-religion','1');
        rb.innerHTML='<i class="fs-ico fs-ico-book" aria-hidden="true"></i><span class="tx">Religion</span>';
        if((location.pathname.split('/').pop()||'')==='religion.html')rb.className='active-tab';
        rb.onclick=function(){location.href='religion.html'};
        li.appendChild(rb);
        var items=menu.querySelectorAll('li'),placed=false;
        for(var i=0;i<items.length;i++){if(/ibadah\.html/.test(items[i].innerHTML)||/^IBADAH$/.test((items[i].textContent||'').trim())){menu.insertBefore(li,items[i].nextSibling);placed=true;break;}}
        if(!placed)menu.appendChild(li);}}

    window.overlay=document.getElementById('pageOverlay');
    /* bungkus teks tombol menu dalam span.tx supaya bisa disembunyikan saat ciut */
    nav.querySelectorAll('.sidebar-menu button').forEach(function(b){
      Array.prototype.slice.call(b.childNodes).forEach(function(n){
        if(n.nodeType===3&&n.textContent.trim()){
          var s=document.createElement('span');s.className='tx';s.textContent=n.textContent.trim();
          b.replaceChild(s,n);}});});
    if(!nav.querySelector('.fs-side-top')){
      var head=document.createElement('div');
      head.innerHTML=
       '<div class="fs-side-top"><span class="fs-side-dots"><i></i><i></i><i></i></span>'+
       '<span class="fs-side-logoS">F<b>S</b></span><span class="fs-side-title">Freedom Syndicate</span>'+
       '<button class="fs-side-collapse" aria-label="Ciutkan sidebar">'+
       '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>'+
       '<span class="tx">Ciutkan</span></button></div>'+
       '<div class="fs-side-profile"><img src="icon-512.png?v=54.11" alt="Logo FS">'+
       '<div class="tx"><div class="nm">Freedom Syndicate</div><div class="sub">Beyond The Limits</div></div></div>'+
       '<button class="fs-side-search"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><span class="tx">CARI…</span></button>';
      nav.insertBefore(head,nav.firstChild);
      head.querySelector('.fs-side-search').onclick=function(){
        if(window.fsSearchOpen)fsSearchOpen();else location.href='index.html';};
      head.querySelector('.fs-side-collapse').onclick=function(){
        if(window.innerWidth>=1024&&document.body.classList.contains('fs-side-perm')){
          nav.classList.toggle('ciut');
          document.body.classList.toggle('fs-side-ciut',nav.classList.contains('ciut'));
          try{localStorage.setItem('fsSidebarCiut',nav.classList.contains('ciut')?'1':'0')}catch(e){}
        }else{nav.classList.remove('active');
          var ov=document.getElementById('pageOverlay');if(ov)ov.classList.remove('active');}};
    }
    /* permanen di desktop kecuali halaman chart layar penuh */
    var page=(location.pathname.split('/').pop()||'index.html');
    if(page!=='chart.html'&&page!=='fstradeview.html'){
      document.body.classList.add('fs-side-perm');
      try{if(localStorage.getItem('fsSidebarCiut')==='1'){
        nav.classList.add('ciut');document.body.classList.add('fs-side-ciut');}}catch(e){}
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mulai);
  else mulai();
})();


/* ============================================================
   VERSI IPHONE v54.41 — deteksi iOS/iPadOS + panduan pasang.
   iPhone tidak bisa APK: tombol unduh APK diganti versi iPhone
   (website dipasang lewat Safari > Tambah ke Layar Utama).
   Jujur: ini versi web untuk iPhone, bukan aplikasi App Store.
   Akun/login/Pro sama, tidak ada akun khusus iPhone.
   ============================================================ */
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); /* iPad Safari mode desktop */
  var isStandalone = window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  var isSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//i.test(ua);
  if (isIOS) document.documentElement.classList.add('fs-ios');
  if (isStandalone) document.documentElement.classList.add('fs-standalone');

  var SHARE_SVG = '<svg class="fs-ip-share" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="M7.5 8.5 12 4l4.5 4.5"/><path d="M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7"/></svg>';

  function stepsHtml() {
    var first = isSafari
      ? 'Kamu sudah di <b>Safari</b>. Tetap di halaman ini.'
      : 'Buka <b>freedomsyndicate.my.id</b> di <b>Safari</b> dulu. Tombol pasang hanya ada di Safari.';
    return '<ol class="fs-ip-steps">' +
      '<li><span class="fs-ip-no">1</span><span>' + first + '</span></li>' +
      '<li><span class="fs-ip-no">2</span><span>Ketuk tombol <b>Bagikan</b> ' + SHARE_SVG + ' di bawah layar Safari.</span></li>' +
      '<li><span class="fs-ip-no">3</span><span>Geser ke bawah, pilih <b>Tambah ke Layar Utama</b>.</span></li>' +
      '<li><span class="fs-ip-no">4</span><span>Ketuk <b>Tambah</b>. Ikon <b>FS</b> muncul di Layar Utama, buka seperti aplikasi layar penuh.</span></li>' +
      '</ol>';
  }

  function guide() {
    var old = document.getElementById('fsIphoneGuide');
    if (old) old.remove();
    var wrap = document.createElement('div');
    wrap.id = 'fsIphoneGuide';
    wrap.className = 'fs-ip-wrap';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Panduan pasang FS di iPhone');
    var body = isStandalone
      ? '<p class="fs-ip-sub">FS sudah terpasang di Layar Utama iPhone kamu. Buka dari ikon <b>FS</b>, tampil layar penuh seperti aplikasi. Akun dan status Pro sama seperti di website.</p>'
      : '<p class="fs-ip-sub">iPhone tidak bisa memasang file APK. Pakai versi iPhone dari website ini: isi sama dengan aplikasi, akun dan status Pro sama. Ini versi web untuk iPhone, bukan aplikasi App Store.</p>' +
        stepsHtml() +
        '<p class="fs-ip-note">Sesudah terpasang, FS terbuka layar penuh dari ikon FS di Layar Utama, tanpa bilah alamat Safari.</p>';
    wrap.innerHTML =
      '<div class="fs-ip-card">' +
        '<div class="fs-ip-head">' +
          '<img src="icon-512.png?v=54.11" alt="">' +
          '<div style="flex:1;min-width:0"><div class="fs-ip-title">' +
            (isStandalone ? 'FS sudah terpasang' : 'Pasang FS di iPhone') + '</div></div>' +
          '<button type="button" class="fs-ip-x" data-fs-ip-close aria-label="Tutup">&times;</button>' +
        '</div>' + body +
        '<div class="fs-ip-actions">' +
          (isStandalone || isSafari ? '' :
            '<button type="button" class="fs-ip-btn" data-fs-ip-copy>Salin tautan untuk Safari</button>') +
          '<button type="button" class="fs-ip-btn' + (isStandalone || isSafari ? '' : ' fs-ip-btn-alt') +
            '" data-fs-ip-close>Mengerti</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap || e.target.closest('[data-fs-ip-close]')) wrap.remove();
      var copy = e.target.closest('[data-fs-ip-copy]');
      if (copy) {
        var done = function () { copy.textContent = 'Tautan tersalin — tempel di Safari'; };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText('https://freedomsyndicate.my.id/').then(done, done);
        } else done();
      }
    });
    var x = wrap.querySelector('.fs-ip-x');
    if (x) x.focus();
  }

  window.FS_IOS = { isIOS: isIOS, isStandalone: isStandalone, isSafari: isSafari, guide: guide, stepsHtml: stepsHtml };

  /* Tombol versi iPhone di mana pun (kartu Download, halaman update) */
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-fs-iphone-guide]')) { e.preventDefault(); guide(); }
  });

  /* Tombol instal PWA lama (Chrome) -> panduan iPhone di iOS */
  function sesuaikanTombolInstal() {
    var b = document.getElementById('fsPwaInstallBtn');
    var hint = document.getElementById('fsPwaHint');
    if (!isIOS) return;
    if (isStandalone) {
      if (b) b.style.display = 'none';
      if (hint) hint.innerHTML = 'FS sudah terpasang di Layar Utama iPhone kamu. Buka dari ikon <b style="color:#fff;">FS</b>.';
      return;
    }
    if (hint) hint.innerHTML = 'Di iPhone tidak ada file APK. Buka situs ini di <b style="color:#fff;">Safari</b>, ketuk <b style="color:#fff;">Bagikan</b>, lalu <b style="color:#fff;">Tambah ke Layar Utama</b> — FS jadi seperti aplikasi layar penuh. Ini versi web untuk iPhone, bukan aplikasi App Store.';
    if (!b) return;
    var clone = b.cloneNode(true); /* lepas handler instal Chrome lama */
    b.parentNode.replaceChild(clone, b);
    var title = clone.querySelector('.mod-btn-title');
    var sub = clone.querySelector('.mod-btn-sub');
    if (title) title.textContent = 'PASANG DI IPHONE';
    if (sub) sub.textContent = 'Safari → Bagikan → Tambah ke Layar Utama';
    clone.addEventListener('click', guide);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sesuaikanTombolInstal);
  else sesuaikanTombolInstal();
})();
