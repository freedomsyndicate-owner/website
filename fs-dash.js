/* FS DASH v54.40 — pola dashboard referensi San, warna FS premium.
   Sapaan WIB, Status Overview data nyata, agenda hari ini, kalender.
   Data: jam WIB nyata, config resmi, DOM halaman, localStorage pengguna.
   Tidak ada angka karangan. */
(function(){
'use strict';
var page=(document.currentScript&&document.currentScript.dataset.page)||'';
var TITLES={index:'Beranda',trading:'Trading',journal:'Journal',fstradeview:'FS TradeView',
 hiburan:'Hiburan',garapan:'Garapan',ibadah:'Ibadah',game:'Game',tools:'Tools & Download'};
if(!TITLES[page])return;
var css='.fsdash{box-sizing:border-box;margin:14px 12px;max-width:1180px;width:auto;'
+'background:linear-gradient(145deg,rgba(20,16,17,.92),rgba(10,8,9,.94));border:1px solid rgba(255,255,255,.14);'
+'border-radius:20px;padding:16px;color:#fff;font-family:inherit;box-shadow:0 18px 44px rgba(0,0,0,.42)}'
+'.fsdash *{box-sizing:border-box}.fsdash-h{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;justify-content:space-between}'
+'.fsdash-h b{font-size:1.08rem;letter-spacing:.2px}.fsdash-h span{color:#cfc6c3;font-size:.78rem}'
+'.fsdash-k{color:#ff3347;font-weight:900;letter-spacing:2px;font-size:.66rem;text-transform:uppercase}'
+'.fsdash-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:12px}'
+'.fsdash-card{background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.12);border-radius:15px;padding:12px;min-width:0}'
+'.fsdash-card small{display:block;color:#b9aeab;font-size:.66rem;font-weight:800;letter-spacing:1px;text-transform:uppercase}'
+'.fsdash-card strong{display:block;font-size:1.12rem;margin-top:4px;overflow-wrap:anywhere}'
+'.fsdash-card em{font-style:normal;color:#cfc6c3;font-size:.72rem}'
+'.fsdash-cols{display:grid;grid-template-columns:1.25fr .75fr;gap:10px;margin-top:10px}'
+'.fsdash h3{margin:0 0 8px;font-size:.86rem}.fsdash ul{list-style:none;margin:0;padding:0}'
+'.fsdash li{display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.07);font-size:.82rem}'
+'.fsdash li span{flex:1;overflow-wrap:anywhere}.fsdash li.done span{text-decoration:line-through;color:#9c9290}'
+'.fsdash input[type=text]{flex:1;min-width:0;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.18);'
+'border-radius:10px;color:#fff;padding:9px 10px;font:inherit;font-size:.82rem}'
+'.fsdash button{background:#e11d2e;color:#fff;border:0;border-radius:10px;padding:9px 12px;font:inherit;'
+'font-size:.78rem;font-weight:800;cursor:pointer}.fsdash button.ghost{background:rgba(255,255,255,.08);padding:5px 9px}'
+'.fsdash-form{display:flex;gap:8px;margin-top:9px}.fsdash-empty{color:#b9aeab;font-size:.8rem}'
+'.fsdash-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;font-size:.72rem}'
+'.fsdash-cal i{font-style:normal;color:#9c9290;font-weight:800}.fsdash-cal b{font-weight:600;padding:5px 0;border-radius:8px}'
+'.fsdash-cal b.today{background:#e11d2e;color:#fff;font-weight:900}.fsdash-cal b.dim{color:#5f5756}'
+'@media(min-width:761px){.fsdash-journal{width:calc(100vw - 320px)}}@media(max-width:760px){.fsdash-grid{grid-template-columns:repeat(2,1fr)}.fsdash-cols{grid-template-columns:1fr}}';
var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function wib(){return new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Jakarta'}))}
function greet(h){return h<4?'Selamat malam':h<11?'Selamat pagi':h<15?'Selamat siang':h<19?'Selamat sore':'Selamat malam'}
function lsCount(re){var n=0;try{for(var i=0;i<localStorage.length;i++){if(re.test(localStorage.key(i)))n++}}catch(e){}return n}
function lsJSON(k,d){try{var v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}}
function domCount(sel){try{return document.querySelectorAll(sel).length}catch(e){return 0}}
function session(){var u=new Date().getUTCHours();
 var s=[];if(u>=0&&u<9)s.push('Asia');if(u>=8&&u<17)s.push('London');if(u>=13&&u<22)s.push('New York');
 return s.length?s.join(' + '):'Di luar sesi utama'}
var now=wib();
var cards={
 index:[['Aplikasi FS','6','dari config resmi'],['Agenda hari ini','—','belum selesai'],
   ['Favorit tersimpan',String(lsCount(/fav/i)),'di browser ini'],['Sesi pasar',session(),'berdasarkan jam UTC']],
 trading:[['Sesi pasar',session(),'Asia · London · New York'],['Watchlist lokal',String(lsCount(/watch|pantau/i)),'tersimpan di browser'],
   ['Peringatan',String((lsJSON('fs_alerts_v1',[])||[]).length),'alert aktif lokal'],['Agenda hari ini','—','belum selesai']],
 journal:[['Catatan lokal',String(lsCount(/journal|trade|fsj/i)),'kunci data di browser'],['Peringatan',String((lsJSON('fs_alerts_v1',[])||[]).length),'alert aktif lokal'],
   ['Sesi pasar',session(),'berdasarkan jam UTC'],['Agenda hari ini','—','belum selesai']],
 fstradeview:[['Sesi pasar',session(),'Asia · London · New York'],['Peringatan',String((lsJSON('fs_alerts_v1',[])||[]).length),'alert aktif lokal'],
   ['Gambar tersimpan',String(lsCount(/draw|gambar/i)),'di browser ini'],['Agenda hari ini','—','belum selesai']],
 hiburan:[['Favorit',String(lsCount(/fav/i)),'tersimpan di browser'],['Terakhir diputar',String(lsCount(/last|terakhir|history/i)),'jejak lokal'],
   ['Tab hiburan','5','TV · Movie · Musik · Komik · Game'],['Agenda hari ini','—','belum selesai']],
 garapan:[['Info tampil',String(domCount('a[href]')),'tautan di halaman ini'],['Tersimpan lokal',String(lsCount(/garapan|saved|simpan/i)),'di browser ini'],
   ['Agenda hari ini','—','belum selesai'],['Sesi pasar',session(),'berdasarkan jam UTC']],
 ibadah:[['Tanggal Hijriah','—','kalender Islam'],['Tersimpan lokal',String(lsCount(/quran|doa|dzikir|ibadah|bookmark/i)),'di browser ini'],
   ['Agenda hari ini','—','belum selesai'],['Zona waktu','WIB','Asia/Jakarta']],
 game:[['Progres lokal',String(lsCount(/game|skor|score|level/i)),'tersimpan di browser'],['Permainan tampil',String(domCount('a[href],button')),'tombol & tautan halaman'],
   ['Agenda hari ini','—','belum selesai'],['Zona waktu','WIB','Asia/Jakarta']],
 tools:[['Aplikasi FS','6','versi dari config resmi'],['Agenda hari ini','—','belum selesai'],
   ['Tersimpan lokal',String(lsCount(/fs/i)),'data FS di browser'],['Zona waktu','WIB','Asia/Jakarta']]
}[page];
try{if(page==='ibadah'){cards[0][1]=new Intl.DateTimeFormat('id-ID-u-ca-islamic',{day:'numeric',month:'long',year:'numeric'}).format(new Date())}}catch(e){}
var sec=document.createElement('section');sec.className='fsdash fsdash-'+page;sec.setAttribute('aria-label','Ringkasan '+TITLES[page]);
var days=['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
var first=new Date(now.getFullYear(),now.getMonth(),1);
var start=(first.getDay()+6)%7, dim=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
var cal=days.map(function(d){return '<i>'+d+'</i>'}).join('');
for(var i=0;i<start;i++)cal+='<b class="dim"></b>';
for(var d=1;d<=dim;d++)cal+='<b class="'+(d===now.getDate()?'today':'')+'">'+d+'</b>';
var dateStr=now.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
sec.innerHTML='<div class="fsdash-h"><div><div class="fsdash-k">Status Overview · '+esc(TITLES[page])+'</div>'
 +'<b>'+greet(now.getHours())+'</b></div><span>'+esc(dateStr)+' · <span data-fsdash-clock></span> WIB</span></div>'
 +'<div class="fsdash-grid">'+cards.map(function(c){
   return '<div class="fsdash-card"><small>'+esc(c[0])+'</small><strong data-card="'+esc(c[0])+'">'+esc(c[1])+'</strong><em>'+esc(c[2])+'</em></div>'}).join('')+'</div>'
 +'<div class="fsdash-cols"><div class="fsdash-card"><h3>Hari Ini</h3><ul data-fsdash-agenda></ul>'
 +'<div class="fsdash-form"><input type="text" data-fsdash-input placeholder="Tambah agenda hari ini..." maxlength="120">'
 +'<button type="button" data-fsdash-add>Tambah</button></div></div>'
 +'<div class="fsdash-card"><h3>'+esc(now.toLocaleDateString('id-ID',{month:'long',year:'numeric'}))+'</h3>'
 +'<div class="fsdash-cal">'+cal+'</div></div></div>';
var host=document.querySelector('.main-wrapper')||document.querySelector('main')||document.body;
if(host===document.body)document.body.insertBefore(sec,document.body.firstChild);
else{var anchor=null;
 for(var i=0;i<host.children.length;i++){var t=host.children[i].tagName;
  if(t!=='ASIDE'&&t!=='NAV'&&t!=='HEADER'&&t!=='SCRIPT'){anchor=host.children[i];break}}
 host.insertBefore(sec,anchor);}
function clock(){var n=wib(),el=sec.querySelector('[data-fsdash-clock]');
 if(el)el.textContent=String(n.getHours()).padStart(2,'0')+'.'+String(n.getMinutes()).padStart(2,'0')}
clock();setInterval(clock,30000);
var AKEY='fs_agenda_v1';
function agenda(){var all=lsJSON(AKEY,{}),k=now.getFullYear()+'-'+(now.getMonth()+1)+'-'+now.getDate();
 return {all:all,k:k,list:Array.isArray(all[k])?all[k]:[]}}
function renderAgenda(){var a=agenda(),ul=sec.querySelector('[data-fsdash-agenda]');
 var open=a.list.filter(function(x){return !x.done}).length;
 var card=sec.querySelector('[data-card="Agenda hari ini"]');if(card)card.textContent=String(open);
 ul.innerHTML=a.list.length?a.list.map(function(x,i){
  return '<li class="'+(x.done?'done':'')+'"><input type="checkbox" data-ag="'+i+'" '+(x.done?'checked':'')+'>'
   +'<span>'+esc(x.text)+'</span><button type="button" class="ghost" data-agdel="'+i+'" aria-label="Hapus agenda">Hapus</button></li>'}).join('')
  :'<li class="fsdash-empty">Belum ada agenda. Tambahkan di bawah.</li>';
 ul.querySelectorAll('[data-ag]').forEach(function(cb){cb.onchange=function(){var b=agenda();
   b.list[+cb.dataset.ag].done=cb.checked;b.all[b.k]=b.list;
   try{localStorage.setItem(AKEY,JSON.stringify(b.all))}catch(e){}renderAgenda()}});
 ul.querySelectorAll('[data-agdel]').forEach(function(btn){btn.onclick=function(){var b=agenda();
   b.list.splice(+btn.dataset.agdel,1);b.all[b.k]=b.list;
   try{localStorage.setItem(AKEY,JSON.stringify(b.all))}catch(e){}renderAgenda()}});}
function addAgenda(){var inp=sec.querySelector('[data-fsdash-input]'),v=inp.value.trim();if(!v)return;
 var a=agenda();a.list.push({text:v,done:false});a.all[a.k]=a.list;
 try{localStorage.setItem(AKEY,JSON.stringify(a.all))}catch(e){}inp.value='';renderAgenda()}
sec.querySelector('[data-fsdash-add]').onclick=addAgenda;
sec.querySelector('[data-fsdash-input]').addEventListener('keydown',function(e){if(e.key==='Enter')addAgenda()});
renderAgenda();
/* Versi aplikasi nyata dari config resmi untuk Beranda & Tools */
if(page==='index'||page==='tools'){
 var apps=['tradeview','music','tv','agent','game','cloud'];
 Promise.all(apps.map(function(a){
  return fetch('https://freedomsyndicatecloud-default-rtdb.firebaseio.com/config/panel/'+a+'.json')
   .then(function(r){return r.json()}).then(function(d){return a+' '+(d.latestVersion||'?')})
   .catch(function(){return a+' ?'})})).then(function(v){
  var card=sec.querySelector('[data-card="Aplikasi FS"]');
  if(card){card.textContent='6';card.nextElementSibling.textContent=v.join(' · ')}}).catch(function(){});
}
})();
