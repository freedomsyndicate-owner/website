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
