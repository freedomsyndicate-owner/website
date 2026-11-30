    /* =====================================================================
       FREEDOM SYNDICATE, CHART PRIBADI (gambar/mapping tersimpan per akun)
       Garis, kotak, fib disimpan di Firebase: users/{uid}/chartDrawings/{PAIR}
       + cadangan localStorage. Tidak hilang saat logout/login atau ganti perangkat.
       ===================================================================== */
    (function () {
        'use strict';
        const $ = (s, r) => (r || document).querySelector(s);
        const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
        const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
        const LWC_URLS = ['https://cdn.jsdelivr.net/npm/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js', 'https://unpkg.com/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js', 'https://cdnjs.cloudflare.com/ajax/libs/lightweight-charts/4.1.3/lightweight-charts.standalone.production.js'];
        const TF = [['1', '1m', '1m', 60], ['3', '3m', '3m', 180], ['5', '5m', '5m', 300], ['15', '15m', '15m', 900], ['30', '30m', '30m', 1800], ['60', '1h', '1H', 3600], ['240', '4h', '4H', 14400], ['D', '1d', '1D', 86400]];
        const MAIN_TF = ['1', '5', '15', '60', '240', 'D']; // v48: tab utama interval (tersegmentasi, muat 390px)
        const TF_OTHER = ['3', '30']; // v48: interval sisanya, dipilih lewat tab "Lainnya" -> sheet interval
        const tfOf = k => TF.find(t => t[0] === k) || TF[2];
        // ---- v4.5: hitung mundur close candle (UTC) ----
        // Sisa waktu sampai candle berjalan menutup, dihitung dari batas
        // timeframe UTC (bukan jam lokal): intraday = durasi - (epoch % durasi),
        // 1D = detik sampai tengah malam UTC berikutnya. Tidak pernah 0 atau
        // negatif — tepat di batas, candle baru dimulai dan sisa = penuh.
        function cdRemaining() {
            const T = tfOf(prefs.tf);
            const now = Math.floor(Date.now() / 1000);
            if (T[0] === 'D') {
                const d = new Date(now * 1000);
                return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) / 1000) - now;
            }
            const dur = T[3] || 60;
            const r = dur - (now % dur);
            return r > 0 ? r : dur;
        }
        function cdFmt(sec) {
            sec = Math.max(0, Math.floor(sec || 0));
            const p = n => String(n).padStart(2, '0');
            if (tfOf(prefs.tf)[0] === 'D') return p(Math.floor(sec / 3600)) + ':' + p(Math.floor(sec % 3600 / 60)) + ':' + p(sec % 60);
            return p(Math.floor(sec / 60)) + ':' + p(sec % 60);
        }
        function cdTick() {
            const el = document.getElementById('fsc-cd-t');
            if (el) el.textContent = cdFmt(cdRemaining());
        }
        function startCd() {
            stopCd();
            cdTick();
            S.cdTimer = setInterval(cdTick, 1000);
        }
        function stopCd() {
            if (S.cdTimer) { clearInterval(S.cdTimer); S.cdTimer = null; }
        }
        const HOSTS = ['https://api.binance.com', 'https://data-api.binance.vision'];
        // ---- Twelve Data via Worker fs-ai (XAUUSD + forex live, bukan proxy PAXG) ----
        // Key disimpan sebagai secret di Worker — TIDAK PERNAH keluar ke
        // browser. Chart hanya memanggil /td/* di Worker ini; kalau Worker
        // gagal, chart jatuh kembali ke PAXG Binance (lihat open()).
        const FS_AI = 'https://fs-ai.sanlana1903.workers.dev';
        // ---- v4.5: varian multi-exchange (kunci BASE.SUFFIX mengikat sumber) ----
        // .EX = Exness (Worker /ex/*), .CB = Coinbase (api.coinbase.com +
        // api.exchange.coinbase.com, tanpa key, ACAO *), .KR = Kraken
        // (api.kraken.com, tanpa key). Tanpa suffix = bawaan (forex -> TD,
        // crypto -> Binance). Bybit TIDAK ADA di sini: 403 geo-block saat
        // verifikasi 29 Nov 2026 — jangan tambahkan tanpa bukti feed hidup.
        const V45_SRC = { EX: 'ex', CB: 'cb', KR: 'kr' };
        const variantSrc = k => { const m = String(k || '').toUpperCase().match(/\.([A-Z]+)$/); return (m && V45_SRC[m[1]]) || null; };
        const variantBase = k => String(k || '').replace(/\.[A-Z]+$/i, '');
        // Simbol exchange — HANYA pair yang spot/ticker + candles-nya lolos
        // cek live 29 Nov 2026. Coinbase: TRX TIDAK ADA candles (NotFound)
        // -> sengaja tidak ada di CB_SYM walau spot-nya hidup.
        const CB_SYM = { BTC: 'BTC-USD', ETH: 'ETH-USD', SOL: 'SOL-USD', XRP: 'XRP-USD', DOGE: 'DOGE-USD', ADA: 'ADA-USD', LINK: 'LINK-USD', AVAX: 'AVAX-USD', LTC: 'LTC-USD', BNB: 'BNB-USD', PAXG: 'PAXG-USD' };
        const KR_SYM = { BTC: 'XBTUSD', ETH: 'ETHUSD', SOL: 'SOLUSD', XRP: 'XRPUSD', DOGE: 'DOGEUSD', ADA: 'ADAUSD', LINK: 'LINKUSD', AVAX: 'AVAXUSD', LTC: 'LTCUSD', BNB: 'BNBUSD', TRX: 'TRXUSD', PAXG: 'PAXGUSD' };
        const _v45base = p => variantBase(p).toUpperCase().replace(/USDT$/, '');
        const cbSym = p => CB_SYM[_v45base(p)] || null;
        const krSym = p => KR_SYM[_v45base(p)] || null;
        const SRC_LABEL = { td: 'Twelve Data', ex: 'Exness', bin: 'Binance', cb: 'Coinbase', kr: 'Kraken', yh: 'Yahoo Finance' };
        const dispOfPair = p => { const b = _v45base(p); if (TD_FX[b]) return TD_FX[b]; if (CB_SYM[b] || KR_SYM[b]) return b + '/USD'; return b; };
        // Sumber bawaan bila kunci tanpa suffix: forex/IHSG -> TD, crypto -> Binance.
        const defaultSrcFor = k => { const v = variantSrc(k); if (v) return v; const b = _v45base(k); if (b === 'IHSG' || b === 'JKSE' || TD_FX[b]) return 'td'; return 'bin'; };
        // Sumber efektif: varian selalu menang; sumber manual yang tidak
        // menyediakan pair itu jatuh kembali (TD untuk forex, Binance crypto).
        const resolveSrc = (pair, want) => { const v = variantSrc(pair); if (v) return v; const b = _v45base(pair); if (want === 'cb' && !cbSym(pair)) return TD_FX[b] ? 'td' : 'bin'; if (want === 'kr' && !krSym(pair)) return TD_FX[b] ? 'td' : 'bin'; if (want === 'ex' && !exSymbol(pair)) return 'td'; return want; };
        // Pilih pair + ikat sumbernya sekaligus (dipakai semua klik pair).
        function pickPair(key) { savePrefs({ pair: key, src: defaultSrcFor(key) }); sync(); updateChart(true); }
        const TD_FX = { 'XAUUSD': 'XAU/USD', 'XAGUSD': 'XAG/USD', 'EURUSD': 'EUR/USD', 'GBPUSD': 'GBP/USD', 'USDJPY': 'USD/JPY', 'AUDUSD': 'AUD/USD', 'USDCAD': 'USD/CAD', 'USDCHF': 'USD/CHF', 'NZDUSD': 'NZD/USD', 'EURJPY': 'EUR/JPY', 'GBPJPY': 'GBP/JPY', 'IHSG': 'JKSE' };
        const TD_IV = { '1': '1min', '3': '3min', '5': '5min', '15': '15min', '30': '30min', '60': '1h', '240': '4h', 'D': '1day' };
        const tdSym = p => { const k = variantBase(p).toUpperCase().replace(/[^A-Z0-9]/g, ''); return TD_FX[k] || null; };
        // Twelve Data: datetime "2026-11-25 04:30:00" (UTC untuk forex/emas),
        // atau "2026-11-25" untuk interval 1day.
        const tdTime = d => { const s = String(d || ''); const iso = s.length === 10 ? s + 'T00:00:00Z' : s.replace(' ', 'T') + 'Z'; return Math.floor(new Date(iso).getTime() / 1000); };
        async function tdKlines(tdSymbol, tfKey) {
            const iv = TD_IV[tfKey] || '15min';
            const r = await fetch(FS_AI + '/td/time_series?symbol=' + encodeURIComponent(tdSymbol) + '&interval=' + iv + '&outputsize=500');
            if (!r.ok) throw new Error('Twelve Data HTTP ' + r.status);
            const j = await r.json();
            if (!j || !Array.isArray(j.values) || !j.values.length) throw new Error('Twelve Data: data kosong');
            // values urutan terbaru dulu — balik jadi terlama dulu sebelum digambar.
            return j.values.slice().reverse().map(v => ({ time: tdTime(v.datetime), open: +v.open, high: +v.high, low: +v.low, close: +v.close, volume: +v.volume || 0 }));
        }
        // v4.2-b3: cache quote TD per simbol 10 detik + dedup request in-flight.
        // Twelve Data gratis cuma 8 req/menit — halaman menembak ~50 tdQuote/menit
        // (strip + poll + watchlist + sinyal, tanpa dedup) sehingga kena 429
        // (terbukti via curl: 8x200 lalu 429). Worker sendiri me-cache 30 detik,
        // jadi cache 10 detik ini TIDAK mengubah data, hanya memangkas banjir.
        // Kegagalan TIDAK di-cache (entry dihapus) supaya tick berikut retry.
        const _tdQCache = {};
        async function tdQuote(tdSymbol) {
            const now = Date.now(); const c = _tdQCache[tdSymbol];
            if (c && c.q && c.at + 10000 > now) return c.q;
            if (c && c.p) return c.p;
            const p = (async () => {
                const r = await fetch(FS_AI + '/td/quote?symbol=' + encodeURIComponent(tdSymbol));
                if (!r.ok) return null;
                const j = await r.json();
                if (!j || j.close == null) return null;
                return { p: +j.close, pc: +j.previous_close || +j.close, bid: j.bid != null ? +j.bid : null, ask: j.ask != null ? +j.ask : null };
            })();
            _tdQCache[tdSymbol] = { p, at: now };
            const q = await p;
            if (q) _tdQCache[tdSymbol] = { q, at: now }; else delete _tdQCache[tdSymbol];
            return q;
        }

        // ---- Exness (via Worker /ex/*, BUKAN langsung ke exness-api.com) ----
        // Akun San: 452018804, MT5 Standard Cent, server Exness-MT5Real48.
        // Akun Cent memakai suffix 'c' (Standard 'm'). Worker memegang
        // secret EXN_API_KEY / EXN_PRIVATE_KEY / EXN_ACCOUNT_ID server-side;
        // browser TIDAK PERNAH melihat key apa pun. Bila Worker menjawab
        // 503 / {error:'exness_not_configured'}, frontend jatuh kembali
        // ke Twelve Data (lihat open()).
        const EX_SYM = { 'XAUUSD': 'XAUUSDc', 'XAGUSD': 'XAGUSDc', 'EURUSD': 'EURUSDc', 'GBPUSD': 'GBPUSDc', 'USDJPY': 'USDJPYc', 'AUDUSD': 'AUDUSDc', 'USDCAD': 'USDCADc', 'USDCHF': 'USDCHFc', 'NZDUSD': 'NZDUSDc', 'EURJPY': 'EURJPYc', 'GBPJPY': 'GBPJPYc', 'BTC': 'BTCUSDc', 'ETH': 'ETHUSDc', 'SOL': 'SOLUSDc', 'XRP': 'XRPUSDc', 'LTC': 'LTCUSDc', 'DOGE': 'DOGEUSDc' };
        const exSymbol = p => { let k = variantBase(p).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (k.endsWith('USDT')) k = k.slice(0, -4); return EX_SYM[k] || EX_SYM[k.replace(/USD$/, '')] || null; };
        const EX_IV = { '1': '1m', '3': '3m', '5': '5m', '15': '15m', '30': '30m', '60': '1h', '240': '4h', 'D': '1d' };
        // v51 P0-01: cache quote Exness per simbol 10 detik + dedup request
        // in-flight (cermin tdQuote) — watchlist/strip/poll memanggil
        // exQuote berkali-kali untuk pair yang sama. Kegagalan TIDAK
        // di-cache supaya tick berikut retry; perilaku throw dipertahankan.
        const _exQCache = {};
        async function exQuote(exSym) {
            const now = Date.now(); const c = _exQCache[exSym];
            if (c && c.q && c.at + 10000 > now) return c.q;
            if (c && c.p) return c.p;
            const p = (async () => {
                const r = await fetch(FS_AI + '/ex/quote?symbol=' + encodeURIComponent(exSym));
                const j = await r.json().catch(() => null);
                if (!r.ok) { const e = new Error((j && j.error) || ('Exness HTTP ' + r.status)); if (r.status === 503 || (j && j.error === 'exness_not_configured')) e.notConfigured = true; throw e; }
                if (!j || j.price == null) throw new Error('Exness: quote kosong');
                return { p: +j.price, pc: j.previous_close != null ? +j.previous_close : +j.price, bid: j.bid != null ? +j.bid : null, ask: j.ask != null ? +j.ask : null };
            })();
            _exQCache[exSym] = { p, at: now };
            let q;
            try { q = await p; } catch (e) { delete _exQCache[exSym]; throw e; }
            _exQCache[exSym] = { q, at: now };
            return q;
        }
        async function exCandles(exSym, tfKey) {
            const iv = EX_IV[tfKey] || '15m';
            const r = await fetch(FS_AI + '/ex/candles?symbol=' + encodeURIComponent(exSym) + '&interval=' + iv + '&count=500');
            const j = await r.json().catch(() => null);
            if (!r.ok) { const e = new Error((j && j.error) || ('Exness HTTP ' + r.status)); if (r.status === 503 || (j && j.error === 'exness_not_configured')) e.notConfigured = true; throw e; }
            const arr = (j && (j.candles || j.values)) || null;
            if (!Array.isArray(arr) || !arr.length) throw new Error('Exness: data kosong');
            return arr.map(c => ({ time: +c.time, open: +c.open, high: +c.high, low: +c.low, close: +c.close, volume: +(c.volume || 0), takerBuyVol: 0 }));
        }
        // ---- v4.5: Coinbase + Kraken (API publik gratis, tanpa key, CORS *) ----
        // Coinbase candles: [time, low, high, open, close, volume], terbaru
        // dulu, maks 300 baris. Granularity yang ada: 60/300/900/1800/3600/
        // 21600/86400 — TF 3m & 4h tidak ada, diagregasi dari 1m / 1h.
        // Kraken OHLC: [time, open, high, low, close, vwap, volume, count],
        // maks 720 baris; interval 1/5/15/30/60/240/1440 — TF 3m diagregasi.
        function aggCandles(rows, f) {
            const out = [];
            for (let i = 0; i + f <= rows.length; i += f) { const g = rows.slice(i, i + f); out.push({ time: g[0].time, open: g[0].open, high: Math.max.apply(null, g.map(c => c.high)), low: Math.min.apply(null, g.map(c => c.low)), close: g[g.length - 1].close, volume: g.reduce((a, c) => a + (c.volume || 0), 0) }); }
            return out.length ? out : rows;
        }
        const CB_GRAN = { '1': [60, 1], '3': [60, 3], '5': [300, 1], '15': [900, 1], '30': [1800, 1], '60': [3600, 1], '240': [3600, 4], 'D': [86400, 1] };
        async function cbQuote(prod) {
            const r = await fetch('https://api.coinbase.com/v2/prices/' + encodeURIComponent(prod) + '/spot');
            if (!r.ok) throw new Error('Coinbase HTTP ' + r.status);
            const j = await r.json().catch(() => null);
            const a = j && j.data && j.data.amount;
            if (a == null) throw new Error('Coinbase: harga kosong');
            return { p: +a, pc: +a, bid: null, ask: null };
        }
        async function cbKlines(prod, tfKey) {
            const g = CB_GRAN[tfKey] || CB_GRAN['15'];
            const r = await fetch('https://api.exchange.coinbase.com/products/' + encodeURIComponent(prod) + '/candles?granularity=' + g[0]);
            if (!r.ok) throw new Error('Coinbase HTTP ' + r.status);
            const j = await r.json().catch(() => null);
            if (!Array.isArray(j) || !j.length) throw new Error('Coinbase: data kosong');
            let rows = j.slice().reverse().map(c => ({ time: +c[0], open: +c[3], high: +c[2], low: +c[1], close: +c[4], volume: +c[5] || 0 }));
            if (g[1] > 1) rows = aggCandles(rows, g[1]);
            return rows;
        }
        const KR_IV = { '1': [1, 1], '3': [1, 3], '5': [5, 1], '15': [15, 1], '30': [30, 1], '60': [60, 1], '240': [240, 1], 'D': [1440, 1] };
        async function krQuote(kp) {
            const r = await fetch('https://api.kraken.com/0/public/Ticker?pair=' + encodeURIComponent(kp));
            if (!r.ok) throw new Error('Kraken HTTP ' + r.status);
            const j = await r.json().catch(() => null);
            const v = j && j.result ? Object.values(j.result)[0] : null;
            if (!v || !v.c) throw new Error('Kraken: harga kosong');
            return { p: +v.c[0], pc: v.o != null ? +v.o : +v.c[0], bid: v.b ? +v.b[0] : null, ask: v.a ? +v.a[0] : null };
        }
        async function krKlines(kp, tfKey) {
            const iv = KR_IV[tfKey] || KR_IV['15'];
            const r = await fetch('https://api.kraken.com/0/public/OHLC?pair=' + encodeURIComponent(kp) + '&interval=' + iv[0]);
            if (!r.ok) throw new Error('Kraken HTTP ' + r.status);
            const j = await r.json().catch(() => null);
            if (!j || (j.error && j.error.length)) throw new Error('Kraken: ' + ((j && j.error && j.error[0]) || 'data kosong'));
            const arr = j.result ? Object.values(j.result).find(v => Array.isArray(v)) : null;
            if (!arr || !arr.length) throw new Error('Kraken: data kosong');
            let rows = arr.map(c => ({ time: +c[0], open: +c[1], high: +c[2], low: +c[3], close: +c[4], volume: +c[6] || 0 })).sort((a, b) => a.time - b.time);
            if (iv[1] > 1) rows = aggCandles(rows, iv[1]);
            return rows;
        }
        // ---- IHSG via Yahoo Finance ----
        // Urutan: (1) Worker /td/* symbol JKSE — jalan setelah Worker
        // di-redeploy dengan 'JKSE' di TD_SYMBOLS; (2) Worker /yh/chart
        // (proxy Yahoo); (3) query1.finance.yahoo.com langsung dari browser
        // (bisa ditolak CORS — ditangkap, bukan error fatal).
        // Yahoo tidak punya 1m yang andal untuk indeks: TF kecil dipetakan
        // ke 1d, dicatat jujur di UI (lihat setSrcNote 'yh').
        const isIhsg = p => { const k = String(p || '').toUpperCase().replace(/[^A-Z0-9^]/g, ''); return k === 'IHSG' || k === 'JKSE' || k === '^JKSE'; };
        const YH_IV = { '1': '1d', '3': '1d', '5': '1d', '15': '1d', '30': '1d', '60': '1h', '240': '1h', 'D': '1d' };
        const YH_RANGE = { '1d': '1mo', '1h': '3mo' };
        async function yhFetch(sym, iv) {
            const range = YH_RANGE[iv] || '1mo';
            const u1 = FS_AI + '/yh/chart?symbol=' + encodeURIComponent(sym) + '&interval=' + iv + '&range=' + range;
            try { const r = await fetch(u1); if (r.ok) { const j = await r.json(); if (j && j.chart && j.chart.result && j.chart.result[0]) return j.chart.result[0]; } } catch (e) {}
            const u2 = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=' + range + '&interval=' + iv;
            const r2 = await fetch(u2); if (!r2.ok) throw new Error('Yahoo HTTP ' + r2.status);
            const j2 = await r2.json(); if (!j2 || !j2.chart || !j2.chart.result || !j2.chart.result[0]) throw new Error('Yahoo: data kosong');
            return j2.chart.result[0];
        }
        function yhCandles(res) {
            const ts = res.timestamp || [], q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
            const out = [];
            for (let i = 0; i < ts.length; i++) {
                if (q.close[i] == null || q.open[i] == null) continue;
                out.push({ time: ts[i], open: +q.open[i], high: +q.high[i], low: +q.low[i], close: +q.close[i], volume: +(q.volume[i] || 0), takerBuyVol: 0 });
            }
            if (!out.length) throw new Error('Yahoo: data kosong');
            return out;
        }
        async function yhKlines(sym, tfKey) { const iv = YH_IV[tfKey] || '1d'; return yhCandles(await yhFetch(sym, iv)); }
        async function yhQuote(sym) {
            const res = await yhFetch(sym, '1d');
            const m = res.meta || {};
            if (m.regularMarketPrice == null) return null;
            return { p: +m.regularMarketPrice, pc: +(m.previousClose || m.chartPreviousClose || m.regularMarketPrice), bid: null, ask: null };
        }
        // Binance bookTicker untuk panel Jual/Beli (crypto — TD tidak ada bid/ask).
        async function bookTicker(sym) {
            for (const h of HOSTS) { try { const r = await fetch(h + '/api/v3/ticker/bookTicker?symbol=' + sym); if (!r.ok) continue; const j = await r.json(); if (j.bidPrice != null) return { bid: +j.bidPrice, ask: +j.askPrice }; } catch (e) {} }
            return null;
        }
        // Label jujur di bawah judul FS TradeView, sesuai sumber data yang dipakai.
        function setSrcNote(mode, pair) {
            const el = document.getElementById('fsc-srcnote'); if (!el) return;
            if (mode === 'td') el.textContent = '⚠️ ' + pair + ' live via Twelve Data (gratis, 800 req/hari, data di-cache).';
            else if (mode === 'td-fallback') el.textContent = pair === 'XAUUSD' ? '⚠️ XAUUSD via PAXG (proxy emas Binance) — data Twelve Data sedang tidak tersedia.' : '⚠️ ' + pair + ' via Binance — data Twelve Data sedang tidak tersedia.';
            else if (mode === 'ex') el.textContent = '⚠️ ' + pair + ' live via Exness (harga broker — spread/bid-ask bisa berbeda dari Twelve Data).';
            else if (mode === 'cb') el.textContent = '⚠️ ' + pair + ' live via Coinbase (harga spot Coinbase, tanpa key).';
            else if (mode === 'kr') el.textContent = '⚠️ ' + pair + ' live via Kraken (harga spot Kraken, tanpa key).';
            else if (mode === 'yh') el.textContent = '⚠️ IHSG via Yahoo Finance — interval di bawah 1 jam dipetakan ke harian (Yahoo tidak menyediakan 1m untuk indeks ini).';
            else el.textContent = tdSym(pair) ? '⚠️ ' + pair + ' via PAXG (proxy emas Binance) — bukan harga spot broker, bisa beda beberapa dolar.' : '⚠️ Data crypto live dari Binance.';
        }
        const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        const PK = 'fs_chart_prefs_v1';
        const DEFIND = { ma: true, ema: false, rsi: false, vol: true, ema21: false, sma100: false, sma200: false, bb: false, macd: false, stoch: false, vwap: false, vp: false, ma5: false, ma10: false, ma30: false, ma60: false, fp: false };
        const prefs = Object.assign({ mode: 'mine', tf: '15', pair: 'XAUUSD', chartType: 'candle', layout: 1, theme: 'dark', src: 'td', ind: Object.assign({}, DEFIND) }, lsGet(PK, {}));
        function normInd() { if (!prefs.ind) prefs.ind = {}; if (!prefs.indHidden || typeof prefs.indHidden !== 'object') prefs.indHidden = {}; Object.keys(DEFIND).forEach(k => { if (typeof prefs.ind[k] !== 'boolean') prefs.ind[k] = DEFIND[k]; }); if ([1, 2, 4].indexOf(prefs.layout) < 0) prefs.layout = 1; if (prefs.theme !== 'light') prefs.theme = 'dark'; if (['candle', 'line', 'area', 'bars', 'heikin'].indexOf(prefs.chartType) < 0) prefs.chartType = 'candle'; if (['td', 'ex', 'bin', 'cb', 'kr'].indexOf(prefs.src) < 0) prefs.src = 'td'; }
        normInd();
        prefs.mode = 'mine';
        if (!prefs.ind) prefs.ind = Object.assign({}, DEFIND); normInd();
        const me = () => { try { return auth.currentUser; } catch (e) { return null; } };
        const clean = x => String(x).replace(/[^A-Za-z0-9]/g, '');
        function savePrefs(o) {
            if (o) o.mode = 'mine';
            Object.assign(prefs, o); prefs.mode = 'mine'; lsSet(PK, prefs);
            const u = me(); if (u) { try { rtdb.ref('users/' + u.uid + '/chartPrefs').set(prefs).catch(() => {}); } catch (e) {} }
        }

        // Ubah input singkat (BTC, XAU, EURUSD…) jadi simbol lengkap dengan exchange,
        // supaya "BTC" tidak salah jadi saham Grayscale Bitcoin Trust dsb.
        function tvSymbol(raw) {
            let p = String(raw || '').toUpperCase().replace(/\s+/g, '');
            if (!p) return 'OANDA:XAUUSD';
            if (p.includes(':')) return p;
            p = p.replace(/[\/\-_]/g, '');
            if (/^(XAU|XAUUSD|GOLD)$/.test(p)) return 'OANDA:XAUUSD';
            if (/^(XAG|XAGUSD|SILVER)$/.test(p)) return 'OANDA:XAGUSD';
            if (/^(OIL|USOIL|WTI)$/.test(p)) return 'TVC:USOIL';
            const IDX = { NAS100: 'OANDA:NAS100USD', NASDAQ: 'OANDA:NAS100USD', US30: 'OANDA:US30USD', DOW: 'OANDA:US30USD', SPX500: 'OANDA:SPX500USD', SPX: 'OANDA:SPX500USD' };
            if (IDX[p]) return IDX[p];
            const CUR = 'USD|EUR|GBP|JPY|AUD|NZD|CAD|CHF';
            if (new RegExp('^(' + CUR + ')(' + CUR + ')$').test(p)) return 'FX:' + p;
            const CR = /^(BTC|ETH|SOL|BNB|XRP|ADA|DOGE|DOT|AVAX|LINK|LTC|TRX|MATIC|SHIB|TON|PEPE|ARB|OP|APT|SUI|NEAR|ATOM|UNI|BCH|XLM|ETC|FIL|INJ)$/;
            if (CR.test(p)) return 'BINANCE:' + p + 'USDT';
            const m = p.match(/^([A-Z0-9]+?)(USDT|USD)$/);
            if (m && CR.test(m[1])) return 'BINANCE:' + m[1] + 'USDT';
            if (p.endsWith('USDT')) return 'BINANCE:' + p;
            return p;
        }

        function toBin(pair) {
            pair = variantBase(pair);
            let p = String(pair || '').toUpperCase().split(':').pop().replace(/[^A-Z0-9]/g, '');
            if (!p) p = 'XAUUSD';
            if (/^(XAU|XAUUSD|GOLD|PAXG|PAXGUSDT)$/.test(p)) return 'PAXGUSDT';
            if (p === 'IHSG' || p === 'JKSE') return 'IHSG';
            if (p.endsWith('USDT')) return p;
            if (p.endsWith('USD')) return p.slice(0, -3) + 'USDT';
            return p + 'USDT';
        }
        async function kl(sym, iv, extra) {
            let err;
            for (const h of HOSTS) {
                try {
                    const r = await fetch(`${h}/api/v3/klines?symbol=${sym}&interval=${iv}${extra || ''}`);
                    if (!r.ok) throw new Error(r.status === 400 ? 'Pair "' + sym + '" tidak tersedia di data Binance' : 'HTTP ' + r.status);
                    return (await r.json()).map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5], takerBuyVol: +k[9] || 0 }));
                } catch (e) { err = e; if (/tidak tersedia/.test(e.message)) throw e; }
            }
            throw err || new Error('Data pasar tidak bisa diakses');
        }
        function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = () => no(new Error('x')); document.head.appendChild(s); }); }
        async function ensureLWC() { if (window.LightweightCharts) return true; for (const u of LWC_URLS) { try { await loadScript(u); if (window.LightweightCharts) return true; } catch (e) {} } return false; }

        const S = { id: 0, alive: false, tool: 'hand', dr: [], D: [], first: null, prev: null, fresh: false, down: null, color: '#38bdf8', sig: '', saveT: null, maS: null, emaS: null, volS: null, bbU: null, bbM: null, bbL: null, ema21S: null, sma100S: null, sma200S: null, ma5S: null, ma10S: null, ma30S: null, ma60S: null, vwapS: null, vpLines: [], rsiChart: null, rsiS: null, rsiEl: null, oscChart: null, oscS: null, oscS2: null, oscH: null, oscEl: null, oscKind: null, head: null, tick: null, bsEl: null, fpEl: null, ex: null, cb: null, kr: null, vsrc: null, yh: false, alerts: [], replay: null, fullD: null, multi: [], multiPoll: null, liqCache: null, liqAt: 0, entry: null, entryLines: [], entryCard: null, entryDir: 0 };
        const dkey = sym => 'fs_draw_' + (me() ? me().uid : 'anon') + '_' + sym;
        const rpath = sym => { const u = me(); return u ? 'users/' + u.uid + '/chartDrawings/' + clean(sym) : null; };
        const status = (t, c) => { const e = $('#fsc-status'); if (e) { try { clearTimeout(status._t); } catch (x) {} e.textContent = t; e.style.color = c || '#9ca3af'; const row = e.closest('.statusrow'); if (row) row.style.display = t ? 'flex' : 'none'; if (t) { status._t = setTimeout(() => { try { e.textContent = ''; const r2 = e.closest('.statusrow'); if (r2) r2.style.display = 'none'; } catch (x) {} }, 3000); } } };

        async function loadDrawings(sym) {
            let arr = lsGet(dkey(sym), []);
            const path = rpath(sym);
            if (path) {
                try {
                    const sn = await Promise.race([rtdb.ref(path).once('value'), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000))]);
                    const v = sn.val();
                    if (v) { try { const r = JSON.parse(v); if (Array.isArray(r)) { arr = r; lsSet(dkey(sym), arr); } } catch (e) {} }
                    else if (arr.length) { try { await rtdb.ref(path).set(JSON.stringify(arr)); } catch (e) {} } // naikkan data lokal ke cloud
                    // v4.6: muat gambar = diam (tanpa banner). Banner "Tersimpan di
                    // akun" di sini muncul di SETIAP ganti pair, lalu menempel
                    // saat pengguna mengetuk BUY — persis keluhan San (video 11).
                    // Status hanya untuk aksi simpan eksplisit (persist()).
                } catch (e) { status('💾 Tersimpan di perangkat (cloud tidak terjangkau)', '#eab308'); }
            } else status('💾 Tersimpan di perangkat (belum login)', '#eab308');
            return arr;
        }
        function persist() {
            if (window.__fsGuest) { status('🔒 Login dengan Google untuk menyimpan drawing', '#eab308'); return; }
            const sym = S.sym; lsSet(dkey(sym), S.dr);
            clearTimeout(S.saveT);
            S.saveT = setTimeout(() => {
                const path = rpath(sym); if (!path) return status('💾 Tersimpan di perangkat', '#eab308');
                const op = S.dr.length ? rtdb.ref(path).set(JSON.stringify(S.dr)) : rtdb.ref(path).remove();
                op.then(() => status('☁ Tersimpan di akun ✓', '#4ade80')).catch(() => status('⚠ Gagal simpan ke cloud, aman di perangkat', '#ef4444'));
            }, 500);
        }

        // ---- konversi waktu/harga <-> koordinat layar (berbasis index logis, aman utk area kosong di kanan) ----
        const iv = () => tfOf(prefs.tf)[3];
        function tIdx(t) {
            const D = S.D, n = D.length; if (!n) return 0;
            if (t <= D[0].time) return (t - D[0].time) / iv();
            if (t >= D[n - 1].time) return n - 1 + (t - D[n - 1].time) / iv();
            let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (D[m].time <= t) lo = m; else hi = m; }
            return lo + (t - D[lo].time) / (D[hi].time - D[lo].time);
        }
        function idxT(i) {
            const D = S.D, n = D.length;
            if (i <= 0) return Math.round(D[0].time + i * iv());
            if (i >= n - 1) return Math.round(D[n - 1].time + (i - (n - 1)) * iv());
            const lo = Math.floor(i); return Math.round(D[lo].time + (i - lo) * (D[lo + 1].time - D[lo].time));
        }
        const toPx = pt => { const x = S.chart.timeScale().logicalToCoordinate(tIdx(pt.time)), y = S.series.priceToCoordinate(pt.price); return (x == null || y == null) ? null : { x, y }; };
        function fromPx(x, y) {
            const l = S.chart.timeScale().coordinateToLogical(x), pr = S.series.coordinateToPrice(y);
            if (l == null || pr == null) return null; return { time: idxT(l), price: pr };
        }
        const fmtP = p => p >= 1000 ? p.toFixed(1) : p >= 1 ? p.toFixed(2) : p.toFixed(5);
        const fmtT = t => { try { const d = new Date(t * 1000); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + d.getDate() + '/' + (d.getMonth() + 1); } catch (e) { return ''; } };
        const plotW = () => { let w = 60; try { w = S.chart.priceScale('right').width() || 60; } catch (e) {} return S.el.clientWidth - w; };

        // ---- alat gambar v4b: keluarga Fibonacci + VWAP/VP (pola overlay
        // KLineChart Pro: fibonacciExtension / SpeedResistanceFan / Circle /
        // Spiral, Anchored VWAP + Fixed Range Volume Profile) ----
        const FIB_EXT = [0, 0.382, 0.618, 1, 1.272, 1.618, 2, 2.618];
        const FIB_FAN = [0.382, 0.5, 0.618];
        const FIB_TZ = [0, 1, 2, 3, 5, 8, 13, 21];
        const FIB_CIR = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
        const PHI = 1.6180339887;
        function avwapPts(a) { // garis VWAP berjangkar di titik a (waktu a.time)
            const out = []; if (!S.D.length || !a || a.time == null) return out;
            let i0 = 0; while (i0 < S.D.length && S.D[i0].time < a.time) i0++;
            let cumPV = 0, cumV = 0, cumV2 = 0;
            for (let i = i0; i < S.D.length; i++) { const c = S.D[i]; const tp = (c.high + c.low + c.close) / 3, v = c.volume || 0; cumPV += tp * v; cumV += v; if (!cumV) continue; const m = cumPV / cumV; cumV2 += v * (tp - m) * (tp - m); out.push({ time: c.time, v: m, sd: Math.sqrt(cumV2 / cumV) }); }
            return out;
        }
        function vrpBins(a, b) { // profil volume pada rentang waktu a..b (12 bin harga)
            if (!S.D.length || !a || !b) return null;
            const t0 = Math.min(a.time, b.time), t1 = Math.max(a.time, b.time);
            const rows = S.D.filter(c => c.time >= t0 && c.time <= t1); if (!rows.length) return null;
            let lo = Infinity, hi = -Infinity; rows.forEach(c => { if (c.low < lo) lo = c.low; if (c.high > hi) hi = c.high; });
            const bins = 12, step = (hi - lo) / bins || 1, vol = new Array(bins).fill(0);
            rows.forEach(c => { const idx = Math.min(bins - 1, Math.max(0, Math.floor((c.close - lo) / step))); vol[idx] += (c.volume || 0); });
            const total = vol.reduce((x, y) => x + y, 0); if (!total) return null;
            let pocI = 0; vol.forEach((v, i) => { if (v > vol[pocI]) pocI = i; });
            return { lo, step, vol, total, pocI, maxV: Math.max.apply(null, vol) };
        }
        function spiralPts(a, b) { // spiral Fibonacci (perkiraan: radius x rasio emas)
            const A = toPx(a), B = b ? toPx(b) : null; if (!A) return [];
            const r0 = B ? Math.hypot(B.x - A.x, B.y - A.y) : 60;
            const pts = []; const turns = 3.5;
            for (let s = 0; s <= 140; s++) { const th = s / 140 * turns * Math.PI * 2; const r = Math.max(2, r0 * 0.12 * Math.pow(PHI, th / Math.PI)); pts.push({ x: A.x + r * Math.cos(th), y: A.y + r * Math.sin(th) }); }
            return pts;
        }
        function drawOne(g, d, pw) {
            const A = toPx(d.a), B = d.b ? toPx(d.b) : null; if (!A) return;
            g.strokeStyle = g.fillStyle = d.c || '#38bdf8'; g.lineWidth = 1.6; if (S.drag && S.drag.d === d) g.lineWidth = 3; g.setLineDash([]); g.font = '10px Poppins, sans-serif'; g.textBaseline = 'middle';
            if (d.t === 'hl') {
                g.beginPath(); g.moveTo(0, A.y); g.lineTo(pw, A.y); g.stroke();
                const tx = fmtP(d.a.price), tw = g.measureText(tx).width + 8; g.fillRect(pw - tw, A.y - 8, tw, 16); g.fillStyle = '#000'; g.fillText(tx, pw - tw + 4, A.y);
            } else if (d.t === 'vl') {
                g.beginPath(); g.moveTo(A.x, 0); g.lineTo(A.x, 10000); g.stroke();
                const tx = fmtT(d.a.time), tw = g.measureText(tx).width + 8, lx = Math.min(Math.max(A.x + 4, 0), Math.max(pw - tw, 0)); g.fillRect(lx, 4, tw, 16); g.fillStyle = '#000'; g.fillText(tx, lx + 4, 12);
            } else if (d.t === 'tl' && B) {
                g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
                [A, B].forEach(q => { g.beginPath(); g.arc(q.x, q.y, 3, 0, 7); g.fill(); });
            } else if (d.t === 'rc' && B) {
                g.globalAlpha = 0.14; g.fillRect(Math.min(A.x, B.x), Math.min(A.y, B.y), Math.abs(B.x - A.x), Math.abs(B.y - A.y)); g.globalAlpha = 1;
                g.strokeRect(Math.min(A.x, B.x), Math.min(A.y, B.y), Math.abs(B.x - A.x), Math.abs(B.y - A.y));
            } else if (d.t === 'fb' && B) {
                g.setLineDash([4, 4]); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); g.setLineDash([]);
                const x0 = Math.min(A.x, B.x);
                FIB.forEach(l => {
                    const pr = d.b.price + (d.a.price - d.b.price) * l, y = S.series.priceToCoordinate(pr); if (y == null) return;
                    g.globalAlpha = l === 0 || l === 1 ? 0.95 : 0.6; g.beginPath(); g.moveTo(x0, y); g.lineTo(pw, y); g.stroke(); g.globalAlpha = 1;
                    g.fillText(l + '  (' + fmtP(pr) + ')', x0 + 4, y - 7);
                });
            } else if (d.t === 'fbe' && B) { // Fib Extension: level di luar B
                g.setLineDash([4, 4]); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); g.setLineDash([]);
                const x0 = Math.min(A.x, B.x), dir = d.b.price - d.a.price;
                FIB_EXT.forEach(l => {
                    const pr = d.b.price + dir * l, y = S.series.priceToCoordinate(pr); if (y == null) return;
                    g.globalAlpha = l === 0 || l === 1 ? 0.95 : 0.6; g.beginPath(); g.moveTo(x0, y); g.lineTo(pw, y); g.stroke(); g.globalAlpha = 1;
                    g.fillText('EXT ' + l + '  (' + fmtP(pr) + ')', x0 + 4, y - 7);
                });
            } else if (d.t === 'fbf' && B) { // Fib Fan: garis dari A ke level di x=B
                g.setLineDash([4, 4]); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); g.setLineDash([]);
                FIB_FAN.forEach(l => {
                    const pr = d.a.price + (d.b.price - d.a.price) * l, y = S.series.priceToCoordinate(pr); if (y == null) return;
                    g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, y); g.stroke();
                    g.fillText(l + '  (' + fmtP(pr) + ')', B.x + 4, y - 6);
                });
            } else if (d.t === 'fbt' && B) { // Fib Time Zone: garis vertikal kelipatan Fib
                const dx = B.x - A.x;
                FIB_TZ.forEach(k => {
                    const x = A.x + dx * k; if (x < 0 || x > pw) return;
                    g.globalAlpha = k === 0 || k === 1 ? 0.95 : 0.55; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 10000); g.stroke(); g.globalAlpha = 1;
                    g.fillText(String(k), x + 3, 12);
                });
            } else if (d.t === 'fbc' && B) { // Fib Circles: lingkaran konsentris di A
                const r0 = Math.hypot(B.x - A.x, B.y - A.y);
                FIB_CIR.forEach(l => {
                    const r = r0 * l; g.globalAlpha = 0.7; g.beginPath(); g.arc(A.x, A.y, r, 0, 7); g.stroke(); g.globalAlpha = 1;
                    g.fillText(String(l), A.x + r * 0.72 + 3, A.y - r * 0.72);
                });
                g.beginPath(); g.arc(A.x, A.y, 3, 0, 7); g.fill();
            } else if (d.t === 'fbs' && B) { // Fib Spiral (perkiraan)
                const pts = spiralPts(d.a, d.b);
                g.beginPath(); pts.forEach((p, i) => { if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y); }); g.stroke();
                g.fillText('Fib Spiral', A.x + 6, A.y - 8);
            } else if (d.t === 'fbw' && B) { // Fib Wedge: dua garis menyebar dari A
                const B2 = { x: B.x, y: 2 * A.y - B.y };
                g.globalAlpha = 0.12; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.lineTo(B2.x, B2.y); g.closePath(); g.fill(); g.globalAlpha = 1;
                g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
                g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B2.x, B2.y); g.stroke();
            } else if (d.t === 'avwap') { // Anchored VWAP dari titik jangkar A
                const pts = avwapPts(d.a);
                if (pts.length > 1) {
                    const px = pts.map(p => toPx({ time: p.time, price: p.v })).filter(Boolean);
                    g.lineWidth = 1.8; g.beginPath(); px.forEach((p, i) => { if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y); }); g.stroke();
                    g.lineWidth = 1.6; g.setLineDash([3, 4]);
                    [[1], [-1]].forEach(sg => {
                        const bp = pts.map(p => toPx({ time: p.time, price: p.v + sg[0] * p.sd })).filter(Boolean);
                        g.beginPath(); bp.forEach((p, i) => { if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y); }); g.stroke();
                    });
                    g.setLineDash([]); g.lineWidth = 1.6;
                    g.fillText('AVWAP', A.x + 6, A.y - 8);
                }
            } else if (d.t === 'fvrp' && B) { // Fixed Range Volume Profile
                const vp = vrpBins(d.a, d.b);
                if (vp) {
                    const xR = Math.max(A.x, B.x), maxW = Math.max(60, (Math.max(A.x, B.x) - Math.min(A.x, B.x)) * 0.9);
                    vp.vol.forEach((v, i) => {
                        if (!v) return; const pr = vp.lo + (i + 0.5) * vp.step, y = S.series.priceToCoordinate(pr); if (y == null) return;
                        const w = Math.max(2, v / vp.maxV * maxW);
                        g.globalAlpha = i === vp.pocI ? 0.85 : 0.4; g.fillStyle = i === vp.pocI ? '#f5c542' : (d.c || '#38bdf8');
                        g.fillRect(xR - w, y - 3, w, 6); g.globalAlpha = 1; g.fillStyle = d.c || '#38bdf8';
                    });
                    const pocP = vp.lo + (vp.pocI + 0.5) * vp.step;
                    g.fillText('POC ' + fmtP(pocP), xR + 4, (S.series.priceToCoordinate(pocP) || 0) - 6);
                }
            } else if ((d.t === 'sd' || d.t === 'dm') && B) {
                const col = d.t === 'sd' ? '#ef5350' : '#2962ff';
                const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
                g.fillStyle = d.t === 'sd' ? 'rgba(239,83,80,0.18)' : 'rgba(41,98,255,0.18)'; g.strokeStyle = col; g.globalAlpha = 1;
                g.fillRect(x1, y1, Math.max(x2 - x1, 4), Math.max(y2 - y1, 4)); g.strokeRect(x1, y1, Math.max(x2 - x1, 4), Math.max(y2 - y1, 4));
                const lbl = (d.t === 'sd' ? 'SUPPLY ' : 'DEMAND ') + fmtP(Math.max(d.a.price, d.b.price)) + ' – ' + fmtP(Math.min(d.a.price, d.b.price));
                g.fillStyle = col; g.fillText(lbl, x1 + 4, y1 + 12);
            } else if (d.t === 'tx') {
                const label = d.txt || '';
                if (!label) { g.beginPath(); g.arc(A.x, A.y, 3, 0, 7); g.fill(); }
                else { const tw = g.measureText(label).width + 10; g.fillStyle = 'rgba(11,18,32,0.88)'; g.fillRect(A.x + 6, A.y - 10, tw, 18); g.strokeStyle = d.c || '#38bdf8'; g.strokeRect(A.x + 6, A.y - 10, tw, 18); g.fillStyle = '#e5e7eb'; g.fillText(label, A.x + 11, A.y - 1); }
            }
        }
        function draw() {
            if (!S.alive || !S.cv) return;
            const w = S.el.clientWidth, h = S.el.clientHeight; if (!w || !h) return;
            const dpr = window.devicePixelRatio || 1;
            if (S.cv.width !== Math.round(w * dpr) || S.cv.height !== Math.round(h * dpr)) { S.cv.width = Math.round(w * dpr); S.cv.height = Math.round(h * dpr); S.cv.style.width = w + 'px'; S.cv.style.height = h + 'px'; }
            const g = S.cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
            const pw = plotW(); g.save(); g.beginPath(); g.rect(0, 0, pw, h - 26); g.clip();
            S.dr.forEach(d => drawOne(g, d, pw)); if (S.prev) drawOne(g, S.prev, pw);
            drawGapLabels(g, pw, h);
            g.restore();
        }
        function loop() {
            if (!S.alive) return;
            if (!S.el.isConnected) { S.alive = false; return; }
            try {
                const ts = S.chart.timeScale(), last = S.D[S.D.length - 1] || { close: 1 };
                const sig = [ts.logicalToCoordinate(0), ts.logicalToCoordinate(100), S.series.priceToCoordinate(last.close), S.series.priceToCoordinate(last.close * 1.05), S.el.clientWidth, S.el.clientHeight, S.dr.length, S.dr.map(d => d.id).join(',')].join('|');
                if (sig !== S.sig) { S.sig = sig; draw(); }
            } catch (e) {}
            requestAnimationFrame(loop);
        }

        // ---- FS ViewChart: indikator (dihitung dari candle yang sudah dimuat) ----
        function smaData(p) { const out = []; let s = 0; for (let i = 0; i < S.D.length; i++) { s += S.D[i].close; if (i >= p) s -= S.D[i - p].close; if (i >= p - 1) out.push({ time: S.D[i].time, value: s / p }); } return out; }
        function emaData(p) { const k = 2 / (p + 1); let e = null; const out = []; S.D.forEach((c, i) => { e = e === null ? c.close : c.close * k + e * (1 - k); if (i >= p - 1) out.push({ time: c.time, value: e }); }); return out; }
        function rsiData(p) {
            const out = []; if (S.D.length <= p) return out;
            let g = 0, l = 0; for (let i = 1; i <= p; i++) { const d = S.D[i].close - S.D[i - 1].close; if (d >= 0) g += d; else l -= d; } g /= p; l /= p;
            out.push({ time: S.D[p].time, value: l === 0 ? 100 : 100 - 100 / (1 + g / l) });
            for (let i = p + 1; i < S.D.length; i++) { const d = S.D[i].close - S.D[i - 1].close; g = (g * (p - 1) + Math.max(d, 0)) / p; l = (l * (p - 1) + Math.max(-d, 0)) / p; out.push({ time: S.D[i].time, value: l === 0 ? 100 : 100 - 100 / (1 + g / l) }); }
            return out;
        }
        function heikinData(data) { const out = []; for (let i = 0; i < data.length; i++) { const c = data[i]; const close = (c.open + c.high + c.low + c.close) / 4; const open = i === 0 ? c.open : (out[i - 1].open + out[i - 1].close) / 2; out.push({ time: c.time, open, high: Math.max(c.high, open, close), low: Math.min(c.low, open, close), close }); } return out; }
        function calcEMAArr(vals, p) { const k = 2 / (p + 1); let e = null; const out = []; for (let i = 0; i < vals.length; i++) { e = e === null ? vals[i] : vals[i] * k + e * (1 - k); out.push(e); } return out; }
        function calcBB(data, p, mult) { const up = [], mid = [], low = []; for (let i = 0; i < data.length; i++) { if (i < p - 1) continue; let s = 0; for (let j = 0; j < p; j++) s += data[i - j].close; const m = s / p; let v = 0; for (let j = 0; j < p; j++) { const dd = data[i - j].close - m; v += dd * dd; } const sd = Math.sqrt(v / p); mid.push({ time: data[i].time, value: m }); up.push({ time: data[i].time, value: m + mult * sd }); low.push({ time: data[i].time, value: m - mult * sd }); } return { up, mid, low }; }
        function calcMACD(data) { const closes = data.map(c => c.close); const e12 = calcEMAArr(closes, 12), e26 = calcEMAArr(closes, 26); const macd = closes.map((_, i) => e12[i] - e26[i]); const sig = calcEMAArr(macd, 9); const line = [], signal = [], hist = []; for (let i = 25; i < data.length; i++) { line.push({ time: data[i].time, value: macd[i] }); signal.push({ time: data[i].time, value: sig[i] }); hist.push({ time: data[i].time, value: macd[i] - sig[i], color: macd[i] - sig[i] >= 0 ? 'rgba(38,166,154,0.55)' : 'rgba(239,83,80,0.55)' }); } return { line, signal, hist }; }
        function calcStoch(data, p, sk) { const k = [], d = []; const raw = []; for (let i = 0; i < data.length; i++) { if (i < p - 1) continue; let hh = -Infinity, ll = Infinity; for (let j = 0; j < p; j++) { if (data[i - j].high > hh) hh = data[i - j].high; if (data[i - j].low < ll) ll = data[i - j].low; } raw.push({ time: data[i].time, value: hh === ll ? 50 : (data[i].close - ll) / (hh - ll) * 100 }); } raw.forEach((r, i) => { k.push(r); if (i >= sk - 1) { let s = 0; for (let j = 0; j < sk; j++) s += raw[i - j].value; d.push({ time: r.time, value: s / sk }); } }); return { k, d }; }
        function calcVWAP(data) { const out = []; let cumPV = 0, cumV = 0, day = null; for (let i = 0; i < data.length; i++) { const c = data[i]; const dd = new Date(c.time * 1000).getUTCDate(); if (day !== dd) { day = dd; cumPV = 0; cumV = 0; } const tp = (c.high + c.low + c.close) / 3; cumPV += tp * (c.volume || 0); cumV += (c.volume || 0); if (cumV > 0) out.push({ time: c.time, value: cumPV / cumV }); } return out; }
        function calcVP(data) { if (!data.length) return null; let lo = Infinity, hi = -Infinity; data.forEach(c => { if (c.low < lo) lo = c.low; if (c.high > hi) hi = c.high; }); const bins = 20, step = (hi - lo) / bins || 1; const vol = new Array(bins).fill(0); data.forEach(c => { const idx = Math.min(bins - 1, Math.max(0, Math.floor((c.close - lo) / step))); vol[idx] += (c.volume || 0); }); let pocI = 0; vol.forEach((v, i) => { if (v > vol[pocI]) pocI = i; }); const poc = lo + (pocI + 0.5) * step; const total = vol.reduce((a, b) => a + b, 0); if (!total) return null; let acc = vol[pocI], up = pocI, dn = pocI; while (acc < total * 0.7 && (up < bins - 1 || dn > 0)) { const uv = up < bins - 1 ? vol[up + 1] : -1, dv = dn > 0 ? vol[dn - 1] : -1; if (uv >= dv && up < bins - 1) { up++; acc += vol[up]; } else if (dn > 0) { dn--; acc += vol[dn]; } else break; } return { poc, vah: lo + (up + 1) * step, val: lo + dn * step }; }
        function smaDataFor(data, p) { const out = []; let s = 0; for (let i = 0; i < data.length; i++) { s += data[i].close; if (i >= p) s -= data[i - p].close; if (i >= p - 1) out.push({ time: data[i].time, value: s / p }); } return out; }
        function makeMainSeries() {
            if (S.series) { try { S.chart.removeSeries(S.series); } catch (e) {} S.series = null; }
            const t = prefs.chartType;
            const _lc = S.D[S.D.length - 1]; const _plc = _lc && _lc.close >= _lc.open ? '#26a69a' : '#ef5350'; S._plCol = _plc;
            if (t === 'line') S.series = S.chart.addLineSeries({ color: '#d4af37', lineWidth: 2, priceLineColor: '#d4af37', priceLineStyle: 0, lastValueVisible: true });
            else if (t === 'area') S.series = S.chart.addAreaSeries({ topColor: 'rgba(212,175,55,0.35)', bottomColor: 'rgba(212,175,55,0.02)', lineColor: '#d4af37', lineWidth: 2, priceLineColor: '#d4af37', priceLineStyle: 0, lastValueVisible: true });
            else if (t === 'bars') S.series = S.chart.addBarSeries({ upColor: '#26a69a', downColor: '#ef5350', lastValueVisible: true, priceLineStyle: 0, priceLineColor: _plc });
            else S.series = S.chart.addCandlestickSeries({ upColor: '#26a69a', downColor: '#ef5350', wickUpColor: '#26a69a', wickDownColor: '#ef5350', borderVisible: false, lastValueVisible: true, priceLineStyle: 0, priceLineColor: _plc });
            S.series.setData(t === 'candle' || t === 'bars' ? dispCandles(S.D) : t === 'heikin' ? dispCandles(heikinData(S.D)) : dispCandles(S.D).map(c => ({ time: c.time, value: c.close })));
            return S.series;
        }
        // ---- P0-05 (v51): chart mudah dibaca — simbol jujur, skala robust,
        // OHLC persisten, crosshair menetap, toolbar collapse, gap berlabel.
        const FSC_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        const fmtClock = ts => { if (!ts) return ''; const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0'); };
        const fmtDay = t => { const d = new Date(t * 1000); return d.getDate() + ' ' + (FSC_MON[d.getMonth()] || ''); };
        // Label sumbu waktu: sertakan tanggal + bulan (+ tahun untuk
        // bulan/tahun) supaya tidak cuma "27" / "29" / "12:00".
        function fmtTick(time, tickMarkType) {
            const d = (time && typeof time === 'object') ? new Date(Date.UTC(time.year, (time.month || 1) - 1, time.day || 1)) : new Date(time * 1000);
            const dd = String(d.getDate()).padStart(2, '0'), mo = FSC_MON[d.getMonth()] || '', hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0');
            if (tickMarkType === 0) return String(d.getFullYear());
            if (tickMarkType === 1) return mo + ' ' + d.getFullYear();
            if (tickMarkType === 2) return dd + ' ' + mo;
            return dd + ' ' + mo + ' ' + hh + ':' + mm;
        }
        // Batas harga tampilan yang robust: persentil 5–95 close 120 candle
        // terakhir ± 35% rentang, selalu mencakup close terakhir. Satu
        // spike/wick ekstrem (mis. ~3550) tidak lagi meremukkan skala.
        // LWC 4.1.3 tidak punya setVisiblePriceRange, jadi clamp diterapkan
        // pada DATA TAMPILAN saja — S.D (sumber OHLC/alert/entry) tetap asli.
        function robustBounds() {
            const D = S.D; if (!D || D.length < 10) return null;
            const rows = D.slice(-120);
            const closes = rows.map(c => c.close).sort((a, b) => a - b);
            const q = p => closes[Math.min(closes.length - 1, Math.max(0, Math.floor(p * closes.length)))];
            const p05 = q(0.05), p95 = q(0.95);
            let span = p95 - p05; if (!(span > 0)) span = Math.abs(p95) * 0.01 || 1;
            let lo = p05 - 0.35 * span, hi = p95 + 0.35 * span;
            const last = rows[rows.length - 1];
            if (last.close < lo) lo = last.close - 0.15 * span;
            if (last.close > hi) hi = last.close + 0.15 * span;
            return { lo, hi, span };
        }
        function clampP(v, b) { return b ? Math.min(b.hi, Math.max(b.lo, v)) : v; }
        function clampCandle(c, b) {
            if (!b) return c;
            const h = Math.min(c.high, b.hi), l = Math.max(c.low, b.lo);
            if (h !== c.high || l !== c.low) S._clamped = true;
            if (h === c.high && l === c.low && c.open >= b.lo && c.open <= b.hi && c.close >= b.lo && c.close <= b.hi) return c;
            return { time: c.time, open: clampP(c.open, b), high: h, low: l, close: clampP(c.close, b), volume: c.volume, takerBuyVol: c.takerBuyVol };
        }
        function dispCandle(c) { const b = robustBounds(); if (!b) return c; S._clampB = b; return clampCandle(c, b); }
        function dispCandles(data) { const b = robustBounds(); S._clampB = b || null; S._clamped = false; if (!b) return data; return data.map(c => clampCandle(c, b)); }
        function resetScale() {
            if (!S.chart || !S.D.length) return;
            try { S.chart.priceScale('right').applyOptions({ autoScale: true }); } catch (e) {}
            try { S.chart.timeScale().setVisibleLogicalRange({ from: S.D.length - 90, to: S.D.length + 10 }); } catch (e) { try { S.chart.timeScale().fitContent(); } catch (e2) {} }
            S.sig = ''; draw(); status('Skala chart direset (wick ekstrem tetap diabaikan).', '#38bdf8');
        }
        function toggleDrawTools() {
            const el = document.querySelector('.fsc-dtools'); if (!el) return;
            const willOpen = el.classList.contains('fsc-collapsed');
            el.classList.toggle('fsc-collapsed', !willOpen);
            try { lsSet('fs_dtools_open_v1', willOpen); } catch (e) {}
            const tg = el.querySelector('.fsc-dtoggle'); if (tg) tg.classList.toggle('on', willOpen);
            const bt = document.getElementById('fsc-drawtoggle'); if (bt) bt.classList.toggle('on', willOpen);
            closeFlyouts();
            try { setTimeout(fitChart, 60); } catch (e) {}
        }
        function headSuffix() { const src = S.proxy ? ' · ' + S.proxy : (S.srcLabel ? ' · ' + S.srcLabel : ''); const upd = S._updAt ? ' · ' + fmtClock(S._updAt) : ''; const cl = S._clamped ? ' · skala: wick ekstrem dipangkas' : ''; return src + upd + cl; }
        function ohlcText(c) { return 'O ' + fmtP(c.open) + ' · H ' + fmtP(c.high) + ' · L ' + fmtP(c.low) + ' · C ' + fmtP(c.close); }
        // Label "tidak ada data" pada jeda data: gap >= 3 candle yang hilang
        // DAN >= 6 jam (akhir pekan forex 28–30 Nov kena; jeda harian biasa
        // 1D tidak — hanya 2 baris akhir pekan yang hilang). Digambar di
        // overlay canvas (draw()), maks. 6 label per layar.
        function drawGapLabels(g, pw, h) {
            const D = S.D; if (!D || D.length < 2 || !S.chart) return;
            const step = iv(); if (!(step > 0)) return;
            let shown = 0;
            for (let i = 1; i < D.length && shown < 6; i++) {
                const gap = D[i].time - D[i - 1].time;
                const missing = Math.round(gap / step) - 1;
                if (missing < 3 || gap < 6 * 3600) continue;
                const mid = (D[i - 1].time + D[i].time) / 2;
                let x = null; try { x = S.chart.timeScale().logicalToCoordinate(tIdx(mid)); } catch (e) {}
                if (x == null || x < 2 || x > pw - 2) continue;
                shown++;
                g.save(); g.setLineDash([4, 4]); g.strokeStyle = 'rgba(234,179,8,0.55)'; g.lineWidth = 1;
                g.beginPath(); g.moveTo(x, 4); g.lineTo(x, h - 30); g.stroke(); g.setLineDash([]);
                const label = 'tidak ada data · ' + fmtDay(D[i - 1].time) + '–' + fmtDay(D[i].time);
                g.font = '10px Poppins, sans-serif';
                const tw = g.measureText(label).width + 12;
                const bx = Math.max(2, Math.min(pw - tw - 2, x - tw / 2));
                g.fillStyle = 'rgba(11,18,32,0.92)'; g.strokeStyle = '#eab308'; g.lineWidth = 1;
                g.beginPath();
                if (g.roundRect) g.roundRect(bx, 6, tw, 18, 5); else g.rect(bx, 6, tw, 18);
                g.fill(); g.stroke();
                g.fillStyle = '#fde68a'; g.textBaseline = 'middle'; g.fillText(label, bx + 6, 15);
                g.restore();
            }
        }
        // Swipe ke bawah pada gagang/48px atas sheet -> tutup sheet.
        function bindSheetSwipe(el) {
            if (!el || el._fsSwipeBound) return; el._fsSwipeBound = true;
            let y0 = null;
            el.addEventListener('touchstart', e => { if (e.touches.length !== 1) { y0 = null; return; } const t = e.touches[0]; const r = el.getBoundingClientRect(); y0 = (t.clientY - r.top < 48) ? t.clientY : null; }, { passive: true });
            el.addEventListener('touchend', e => { if (y0 == null) return; const t = e.changedTouches[0]; if (t && t.clientY - y0 > 60) closeSheets(); y0 = null; }, { passive: true });
        }
        // v4.6: crosshair menampilkan OHLC candle yang disorot di bar atas
        // (.fsc-head); saat crosshair pergi, kembali ke candle terakhir.
        // v51-D: tulis OHLC candle crosshair ke bar atas (.fsc-head + #fsc-top-ohlc).
        // Dipakai callback LWC di bindXhOhlc() DAN tap manual di showTapCrosshair(),
        // supaya tap tidak bergantung pada timing callback LWC.
        function showXhOhlc(c) {
            if (!c) return;
            let chg = null; if (S.tick && S.tick.pc) chg = (c.close / S.tick.pc - 1) * 100;
            if (S.head) S.head.innerHTML = '<b style="color:' + (prefs.theme === 'light' ? '#b8860b' : '#f5c542') + '">' + (S.disp || S.sym) + '</b> <b style="font-size:15px">' + fmtP(c.close) + '</b>' + (chg === null ? '' : ' <span style="color:' + (chg >= 0 ? '#22c55e' : '#ef4444') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '% 24j</span>') + ' <span style="color:#38bdf8">◉ ' + fmtT(c.time) + '</span> <span style="color:#9ca3af">' + ohlcText(c) + '</span><span style="color:#9ca3af">' + headSuffix() + '</span>';
            const _oEl = document.getElementById('fsc-top-ohlc'); if (_oEl) _oEl.textContent = ohlcText(c) + ' · ' + fmtT(c.time) + headSuffix();
        }
        function bindXhOhlc() {
            if (!S.chart || S._xhBound) return; S._xhBound = true;
            try {
                S.chart.subscribeCrosshairMove(p => {
                    if (!S.alive || !S.head || !S.D.length) return;
                    if (p && p.time != null) {
                        let c = null;
                        for (let i = 0; i < S.D.length; i++) if (S.D[i].time === p.time) { c = S.D[i]; break; }
                        if (!c) c = S.D[S.D.length - 1];
                        if (!c) return;
                        S._xhHover = true;
                        showXhOhlc(c);
                    } else { S._xhHover = false; updateHeader(); }
                });
            } catch (e) {}
        }
        function updateHeader() {
            if (!S.head || !S.D.length) return;
            const L = S.D[S.D.length - 1];
            // v4.6: garis harga saat ini SOLID + warna ikut arah candle terakhir
            try { const col = L.close >= L.open ? '#26a69a' : '#ef5350'; if (S._plCol !== col && S.series) { S._plCol = col; S.series.applyOptions({ priceLineStyle: 0, priceLineColor: col }); } } catch (e) {}
            let chg = null; if (S.tick && S.tick.pc) chg = (S.tick.p / S.tick.pc - 1) * 100;
            const chgHtml = chg === null ? '' : ' <span style="color:' + (chg >= 0 ? '#22c55e' : '#ef4444') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '% 24j</span>';
            if (!S._xhHover && !S._xhManual) S.head.innerHTML = '<b style="color:' + (prefs.theme === 'light' ? '#b8860b' : '#f5c542') + '">' + (S.disp || S.sym) + '</b> <b style="font-size:15px">' + fmtP(L.close) + '</b>' + chgHtml + ' <span style="color:#9ca3af">' + ohlcText(L) + '</span><span style="color:#9ca3af">' + headSuffix() + '</span> ' + FSFeed.pillHtml('chart');
            updateTopbar();
        }
        // Bar atas mode chart penuh: harga = close candle terakhir (SAMA
        // dengan tag harga di sumbu kanan) supaya tidak ada dua harga
        // berbeda seperti di video San (header 59330.4 vs tag 59405.18).
        function updateTopbar() {
            const pEl = document.getElementById('fsc-top-pair'), prEl = document.getElementById('fsc-top-price'), cEl = document.getElementById('fsc-top-chg');
            if (!pEl || !prEl || !cEl) return;
            if (!S.alive || !S.D.length) { pEl.textContent = prefs.pair || 'XAUUSD'; prEl.textContent = '—'; cEl.textContent = ''; const _oEl2 = document.getElementById('fsc-top-ohlc'); if (_oEl2) _oEl2.textContent = ''; return; }
            const L = S.D[S.D.length - 1];
            pEl.textContent = S.disp || S.sym;
            prEl.textContent = fmtP(L.close);
            let chg = null; if (S.tick && S.tick.pc) chg = (S.tick.p / S.tick.pc - 1) * 100;
            cEl.textContent = chg === null ? '' : (chg >= 0 ? '+' : '') + chg.toFixed(2) + '% 24j';
            cEl.style.color = chg === null ? '' : (chg >= 0 ? '#22c55e' : '#ef4444');
            // v51-D: jangan timpa OHLC saat crosshair manual/hover aktif — tiap tick
            // (poll) memanggil updateTopbar() dan dulu selalu menimpa teks kembali ke
            // candle live walau garis crosshair sudah parkir di candle ketukan.
            const oEl = document.getElementById('fsc-top-ohlc'); if (oEl && !S._xhManual && !S._xhHover) oEl.textContent = ohlcText(L) + headSuffix();
        }
        // v4.2-b3: segarkan harga pair AKTIF di strip + watchlist dari close
        // candle terakhir (tanpa fetch — data sudah ada di S.D). Dipanggil
        // tiap tick poll supaya harga pantau tidak menunggu timer strip 15 detik
        // (dan watchlist desktop yang selama ini tidak punya timer sama sekali).
        function refreshCurrentPriceDom() {
            if (!S.alive || !S.D.length) return;
            const L = S.D[S.D.length - 1]; const cur = toBin(prefs.pair || 'XAUUSD');
            let chg = null; if (S.tick && S.tick.pc) chg = (L.close / S.tick.pc - 1) * 100;
            const chgTxt = chg === null ? '' : (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%';
            const chgCol = chg === null ? '' : (chg >= 0 ? '#22c55e' : '#ef4444');
            document.querySelectorAll('#fsc-strip-list .fsc-chip').forEach(b => {
                if (toBin(b.dataset.pair) !== cur) return;
                const p = b.querySelector('[data-sp]'), c2 = b.querySelector('[data-sc]');
                if (p) p.textContent = fmtP(L.close);
                if (c2 && chg !== null) { c2.textContent = chgTxt; c2.style.color = chgCol; }
            });
            document.querySelectorAll('#fsc-watch-list .fsc-wl, #fsc-wl-list .fsc-wl').forEach(b => {
                if (toBin(b.dataset.pair) !== cur) return;
                const p = b.querySelector('[data-wlp]'), c2 = b.querySelector('[data-wlc]');
                if (p) p.textContent = fmtP(L.close);
                if (c2 && chg !== null) { c2.textContent = chgTxt; c2.style.color = chgCol; }
            });
        }
        async function tick24(sym) {
            for (const h of HOSTS) { try { const r = await fetch(h + '/api/v3/ticker/24hr?symbol=' + sym); if (!r.ok) continue; const j = await r.json(); return { p: +j.lastPrice, pc: +j.prevClosePrice }; } catch (e) {} }
            return null;
        }

        // ---- Footprint / Delta (crypto Binance saja) ----
        // buy = takerBuyVol (klines index 9), sell = volume - takerBuyVol,
        // delta = buy - sell. Estimasi dari volume taker — BUKAN order book.
        function renderFootprint() {
            const el = S.fpEl; if (!el) return;
            const on = !!(prefs.ind && prefs.ind.fp) && !isIndHidden('fp');
            const crypto = !S.td && !S.ex && !S.yh && S.D && S.D.length && S.D[S.D.length - 1].takerBuyVol != null;
            if (!on || !crypto) { el.style.display = 'none'; el.innerHTML = ''; const mir0 = document.getElementById('fsc-fp-mirror'); if (mir0) { mir0.innerHTML = ''; mir0.style.display = 'none'; } return; }
            const rows = S.D.slice(-12).map(c => {
                const buy = +(c.takerBuyVol || 0), vol = +(c.volume || 0), sell = Math.max(0, vol - buy), delta = buy - sell;
                return { t: c.time, close: c.close, buy, sell, delta };
            });
            const max = Math.max.apply(null, rows.map(r => Math.abs(r.delta)).concat([1]));
            el.style.display = 'block';
            el.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><b style="color:#f5c542">Footprint / Delta</b><span style="color:#9ca3af;font-size:12px;text-align:right">Estimasi dari volume taker Binance, bukan order book asli</span></div>' +
                rows.map(r => {
                    const d = new Date(r.t * 1000); const hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
                    const w = Math.max(2, Math.round(Math.abs(r.delta) / max * 100));
                    const col = r.delta >= 0 ? '#22c55e' : '#ef4444';
                    return '<div style="display:flex;align-items:center;gap:5px;padding:2px 0;border-bottom:1px solid #161e2e"><span style="color:#9ca3af;flex:none;width:34px">' + hh + '</span><span style="flex:none;width:56px;text-align:right">' + fmtP(r.close) + '</span><span style="flex:1;height:10px;background:#111827;border-radius:3px;overflow:hidden"><span style="display:block;height:100%;width:' + w + '%;background:' + col + '"></span></span><span style="flex:none;width:64px;text-align:right;color:#22c55e">▲' + r.buy.toFixed(2) + '</span><span style="flex:none;width:64px;text-align:right;color:#ef4444">▼' + r.sell.toFixed(2) + '</span><span style="flex:none;width:56px;text-align:right;color:' + col + '">' + (r.delta >= 0 ? '+' : '') + r.delta.toFixed(2) + '</span></div>';
                }).join('');
            const mir = document.getElementById('fsc-fp-mirror'); if (mir) { mir.innerHTML = el.innerHTML; mir.style.display = el.style.display; }
        }
        function applyIndicators() {
            if (!S.chart || !S.D.length) return;
            const rm = s2 => { if (s2) { try { S.chart.removeSeries(s2); } catch (e) {} } };
            if (prefs.ind.ma && !isIndHidden('ma')) { if (!S.maS) S.maS = S.chart.addLineSeries({ color: '#f5c542', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.maS.setData(smaData(20)); } else { rm(S.maS); S.maS = null; }
            if (prefs.ind.ema && !isIndHidden('ema')) { if (!S.emaS) S.emaS = S.chart.addLineSeries({ color: '#38bdf8', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.emaS.setData(emaData(50)); } else { rm(S.emaS); S.emaS = null; }
            if (prefs.ind.ema21 && !isIndHidden('ema21')) { if (!S.ema21S) S.ema21S = S.chart.addLineSeries({ color: '#00bcd4', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.ema21S.setData(emaData(21)); } else { rm(S.ema21S); S.ema21S = null; }
            if (prefs.ind.sma100 && !isIndHidden('sma100')) { if (!S.sma100S) S.sma100S = S.chart.addLineSeries({ color: '#ff7043', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.sma100S.setData(smaData(100)); } else { rm(S.sma100S); S.sma100S = null; }
            if (prefs.ind.sma200 && !isIndHidden('sma200')) { if (!S.sma200S) S.sma200S = S.chart.addLineSeries({ color: '#ab47bc', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.sma200S.setData(smaData(200)); } else { rm(S.sma200S); S.sma200S = null; }
            if (prefs.ind.ma5 && !isIndHidden('ma5')) { if (!S.ma5S) S.ma5S = S.chart.addLineSeries({ color: '#eab308', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.ma5S.setData(smaData(5)); } else { rm(S.ma5S); S.ma5S = null; }
            if (prefs.ind.ma10 && !isIndHidden('ma10')) { if (!S.ma10S) S.ma10S = S.chart.addLineSeries({ color: '#3b82f6', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.ma10S.setData(smaData(10)); } else { rm(S.ma10S); S.ma10S = null; }
            if (prefs.ind.ma30 && !isIndHidden('ma30')) { if (!S.ma30S) S.ma30S = S.chart.addLineSeries({ color: '#a855f7', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.ma30S.setData(smaData(30)); } else { rm(S.ma30S); S.ma30S = null; }
            if (prefs.ind.ma60 && !isIndHidden('ma60')) { if (!S.ma60S) S.ma60S = S.chart.addLineSeries({ color: '#f97316', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.ma60S.setData(smaData(60)); } else { rm(S.ma60S); S.ma60S = null; }
            if (prefs.ind.bb && !isIndHidden('bb')) { const bb = calcBB(S.D, 20, 2); if (!S.bbU) S.bbU = S.chart.addLineSeries({ color: 'rgba(126,87,194,0.75)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); if (!S.bbM) S.bbM = S.chart.addLineSeries({ color: 'rgba(126,87,194,0.45)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); if (!S.bbL) S.bbL = S.chart.addLineSeries({ color: 'rgba(126,87,194,0.75)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.bbU.setData(bb.up); S.bbM.setData(bb.mid); S.bbL.setData(bb.low); } else { rm(S.bbU); S.bbU = null; rm(S.bbM); S.bbM = null; rm(S.bbL); S.bbL = null; }
            if (prefs.ind.vwap && !isIndHidden('vwap') && !S.td) { if (!S.vwapS) S.vwapS = S.chart.addLineSeries({ color: '#ff9800', lineWidth: 2, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); S.vwapS.setData(calcVWAP(S.D)); } else { rm(S.vwapS); S.vwapS = null; }
            if (prefs.ind.vol && !isIndHidden('vol')) {
                if (!S.volS) S.volS = S.chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', priceLineVisible: false, lastValueVisible: false });
                S.volS.setData(S.D.map(c => ({ time: c.time, value: c.volume || 0, color: c.close >= c.open ? 'rgba(38,166,154,0.5)' : 'rgba(239,83,80,0.5)' })));
                try { S.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } }); S.chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } }); } catch (e) {}
            } else { rm(S.volS); S.volS = null; try { S.chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.05 } }); } catch (e) {} }
            if (prefs.ind.rsi && !isIndHidden('rsi') && S.rsiEl) {
                S.rsiEl.style.display = 'block';
                if (!S.rsiChart) {
                    S.rsiChart = LightweightCharts.createChart(S.rsiEl, { width: S.rsiEl.clientWidth, height: 96, layout: { background: { color: '#0b1220' }, textColor: '#9ca3af' }, grid: { vertLines: { color: '#161e2e' }, horzLines: { color: '#161e2e' } }, rightPriceScale: { borderColor: '#1e293b' }, timeScale: { borderColor: '#1e293b', timeVisible: false } });
                    S.rsiS = S.rsiChart.addLineSeries({ color: '#d4af37', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
                    try { S.rsiS.createPriceLine({ price: 70, color: '#ef5350', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '70' }); S.rsiS.createPriceLine({ price: 30, color: '#22c55e', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '30' }); } catch (e) {}
                    try { S.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { try { if (r) S.rsiChart.timeScale().setVisibleLogicalRange(r); } catch (e) {} }); } catch (e) {}
                }
                S.rsiS.setData(rsiData(14));
                try { const r = S.chart.timeScale().getVisibleLogicalRange(); if (r) S.rsiChart.timeScale().setVisibleLogicalRange(r); } catch (e) {}
            } else if (S.rsiEl) {
                S.rsiEl.style.display = 'none';
                if (S.rsiChart) { try { S.rsiChart.remove(); } catch (e) {} S.rsiChart = null; S.rsiS = null; }
            }
            const oscOn = ((prefs.ind.macd && !isIndHidden('macd')) || (prefs.ind.stoch && !isIndHidden('stoch'))) && !(prefs.ind.rsi && !isIndHidden('rsi'));
            if (oscOn && S.oscEl) {
                S.oscEl.style.display = 'block';
                if (!S.oscChart) {
                    S.oscChart = LightweightCharts.createChart(S.oscEl, { width: S.oscEl.clientWidth, height: 110, layout: { background: { color: '#0b1220' }, textColor: '#9ca3af' }, grid: { vertLines: { color: '#161e2e' }, horzLines: { color: '#161e2e' } }, rightPriceScale: { borderColor: '#1e293b' }, timeScale: { borderColor: '#1e293b', timeVisible: false } });
                    S.oscS = S.oscChart.addLineSeries({ color: '#2962ff', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
                    S.oscS2 = S.oscChart.addLineSeries({ color: '#ff6d00', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
                    S.oscH = S.oscChart.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
                    try { S.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { try { if (r && S.oscChart) S.oscChart.timeScale().setVisibleLogicalRange(r); } catch (e) {} }); } catch (e) {}
                }
                if (prefs.ind.macd && !isIndHidden('macd')) { const m = calcMACD(S.D); S.oscS.setData(m.line); S.oscS2.setData(m.signal); S.oscH.setData(m.hist); }
                else { const s = calcStoch(S.D, 14, 3); S.oscS.setData(s.k); S.oscS2.setData(s.d); S.oscH.setData([]); }
                try { const r = S.chart.timeScale().getVisibleLogicalRange(); if (r) S.oscChart.timeScale().setVisibleLogicalRange(r); } catch (e) {}
            } else if (S.oscEl) {
                S.oscEl.style.display = 'none';
                if (S.oscChart) { try { S.oscChart.remove(); } catch (e) {} S.oscChart = null; S.oscS = S.oscS2 = S.oscH = null; S.oscKind = null; }
            }
            S.vpLines.forEach(l => { try { S.series.removePriceLine(l); } catch (e) {} }); S.vpLines = [];
            if (prefs.ind.vp && !isIndHidden('vp') && !S.td && S.series) {
                const vp = calcVP(S.D);
                if (vp) {
                    try {
                        S.vpLines.push(S.series.createPriceLine({ price: vp.poc, color: '#f5c542', lineWidth: 2, lineStyle: 0, axisLabelVisible: true, title: 'POC' }));
                        S.vpLines.push(S.series.createPriceLine({ price: vp.vah, color: '#38bdf8', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: 'VAH' }));
                        S.vpLines.push(S.series.createPriceLine({ price: vp.val, color: '#38bdf8', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: 'VAL' }));
                    } catch (e) {}
                }
            }
            renderFootprint();
            renderIndLabels();
            applyTheme();
            updateHeader();
        }
        function setChartType(t) {
            if (['candle', 'line', 'area', 'bars', 'heikin'].indexOf(t) < 0) return;
            prefs.chartType = t; savePrefs({}); sync();
            if (S.alive && S.chart && S.D.length) { makeMainSeries(); applyIndicators(); S.sig = ''; draw(); }
        }
        function toggleInd(k) {
            if (!prefs.ind || !(k in prefs.ind)) return;
            prefs.ind[k] = !prefs.ind[k];
            if (prefs.ind[k] && (k === 'rsi' || k === 'macd' || k === 'stoch')) { ['rsi', 'macd', 'stoch'].forEach(o => { if (o !== k) prefs.ind[o] = false; }); }
            savePrefs({}); sync();
            if (prefs.ind[k] && k === 'vwap' && S.td) status('VWAP hanya untuk crypto — volume Twelve Data = 0, jadi VWAP tidak ditampilkan untuk pair ini.', '#eab308');
            if (prefs.ind[k] && k === 'vp' && S.td) status('Volume Profile hanya untuk crypto — volume Twelve Data = 0.', '#eab308');
            if (prefs.ind[k] && k === 'fp' && S.td) status('Footprint hanya untuk crypto — volume Twelve Data = 0, jadi tidak ada delta taker.', '#eab308');
            if (prefs.ind[k] && k === 'fp' && S.yh) status('Footprint hanya untuk crypto — IHSG tidak punya volume taker Binance.', '#eab308');
            if (prefs.ind[k] && k === 'fp' && S.ex) status('Footprint hanya untuk crypto Binance — feed Exness tidak memberi volume taker.', '#eab308');
            if (S.alive) applyIndicators();
        }

        // ---- label indikator ala FS TradeView (Update 5): tiap indikator
        // aktif tampil di kiri atas chart dengan tombol hapus (✕) + sembunyi
        // (mata). Sembunyi BUKAN hapus: garis hilang tapi preferensi tetap,
        // dan mata kedua mengembalikannya. Hapus = toggleInd (tersimpan).
        const IND_LABELS = { ma: 'MA20', ma5: 'MA5', ma10: 'MA10', ma30: 'MA30', ma60: 'MA60', ema: 'EMA50', ema21: 'EMA21', sma100: 'SMA100', sma200: 'SMA200', bb: 'BB 20,2', vwap: 'VWAP', vol: 'Volume', rsi: 'RSI 14', macd: 'MACD', stoch: 'Stoch 14,3', vp: 'Volume Profile', fp: 'Footprint' };
        const IND_ORDER = ['ma5', 'ma10', 'ma30', 'ma60', 'ma', 'ema', 'ema21', 'sma100', 'sma200', 'bb', 'vwap', 'vol', 'rsi', 'macd', 'stoch', 'vp', 'fp'];
        function isIndHidden(k) { return !!(prefs.indHidden && prefs.indHidden[k]); }
        function toggleIndHidden(k) {
            if (!prefs.ind || !(k in prefs.ind)) return;
            if (!prefs.indHidden) prefs.indHidden = {};
            prefs.indHidden[k] = !prefs.indHidden[k];
            savePrefs({}); sync();
            if (S.alive) applyIndicators();
        }
        function indLastValue(k) {
            try {
                if (!S.D.length) return '';
                const L = S.D[S.D.length - 1];
                const last = arr => { const v = arr && arr.length ? arr[arr.length - 1].value : null; return (v == null || !isFinite(v)) ? '' : fmtP(v); };
                if (k === 'ma') return last(smaData(20));
                if (k === 'ma5') return last(smaData(5));
                if (k === 'ma10') return last(smaData(10));
                if (k === 'ma30') return last(smaData(30));
                if (k === 'ma60') return last(smaData(60));
                if (k === 'ema') return last(emaData(50));
                if (k === 'ema21') return last(emaData(21));
                if (k === 'sma100') return last(smaData(100));
                if (k === 'sma200') return last(smaData(200));
                if (k === 'bb') { const bb = calcBB(S.D, 20, 2); return last(bb.mid); }
                if (k === 'vwap') return last(calcVWAP(S.D));
                if (k === 'vol') return fmtP(L.volume || 0);
                if (k === 'rsi') { const r = rsiData(14); return r.length ? r[r.length - 1].value.toFixed(1) : ''; }
                if (k === 'macd') { const m = calcMACD(S.D); return last(m.line); }
                if (k === 'stoch') { const s = calcStoch(S.D, 14, 3); return s.k.length ? s.k[s.k.length - 1].value.toFixed(1) : ''; }
                if (k === 'vp') { const vp = calcVP(S.D); return vp ? 'POC ' + fmtP(vp.poc) : ''; }
                if (k === 'fp') { const buy = +(L.takerBuyVol || 0), vol = +(L.volume || 0); if (L.takerBuyVol == null) return ''; const d = buy - (vol - buy); return 'Δ ' + (d >= 0 ? '+' : '') + d.toFixed(1); }
            } catch (e) { return ''; }
            return '';
        }
        function renderIndLabels() {
            const el = document.getElementById('fsc-indlabels'); if (!el) return;
            if (!S.alive || !S.D.length) { el.innerHTML = ''; el.dataset.sig = ''; el.style.display = 'none'; return; }
            const active = IND_ORDER.filter(k => prefs.ind && prefs.ind[k]);
            if (!active.length) { el.innerHTML = ''; el.dataset.sig = ''; el.style.display = 'none'; return; }
            const html = active.map(k => {
                const hid = isIndHidden(k);
                return '<div class="fsc-indlab' + (hid ? ' hid' : '') + '" data-k="' + k + '"><span class="fsc-indlab-nm">' + IND_LABELS[k] + '</span><span class="fsc-indlab-vl">' + indLastValue(k) + '</span><button type="button" data-indact="hide" data-k="' + k + '" title="' + (hid ? 'Tampilkan garis' : 'Sembunyikan garis') + '">' + (hid ? '🙈' : '👁') + '</button><button type="button" data-indact="del" data-k="' + k + '" title="Hapus indikator">✕</button></div>';
            }).join('');
            if (el.dataset.sig === html) return;
            el.dataset.sig = html; el.innerHTML = html; el.style.display = 'flex';
        }

        // ---- interaksi menggambar ----
        const uid8 = () => Math.random().toString(36).slice(2, 9);
        const mk = (a, b) => ({ id: uid8(), t: S.tool, a, b: (S.tool === 'hl' || S.tool === 'vl' || S.tool === 'tx' || S.tool === 'avwap') ? null : b, c: S.color });
        function segDist(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)); }
        function dist(d, p) {
            const A = toPx(d.a), B = d.b ? toPx(d.b) : null; if (!A) return 1e9;
            if (d.t === 'hl') return Math.abs(p.y - A.y);
            if (d.t === 'vl') return Math.abs(p.x - A.x);
            if (d.t === 'tx') return Math.hypot(p.x - A.x, p.y - A.y);
            if (d.t === 'avwap') { const pts = avwapPts(d.a).map(q => toPx({ time: q.time, price: q.v })).filter(Boolean); let m = 1e9; for (let i = 1; i < pts.length; i++) m = Math.min(m, segDist(p, pts[i - 1], pts[i])); return m; }
            if (!B) return 1e9;
            if (d.t === 'tl') return segDist(p, A, B);
            if (d.t === 'rc' || d.t === 'sd' || d.t === 'dm') { const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y); return Math.min(segDist(p, { x: x1, y: y1 }, { x: x2, y: y1 }), segDist(p, { x: x2, y: y1 }, { x: x2, y: y2 }), segDist(p, { x: x2, y: y2 }, { x: x1, y: y2 }), segDist(p, { x: x1, y: y2 }, { x: x1, y: y1 })); }
            if (d.t === 'fb') { let m = segDist(p, A, B); FIB.forEach(l => { const y = S.series.priceToCoordinate(d.b.price + (d.a.price - d.b.price) * l); if (y != null && p.x >= Math.min(A.x, B.x) - 6) m = Math.min(m, Math.abs(p.y - y)); }); return m; }
            if (d.t === 'fbe') { let m = segDist(p, A, B); FIB_EXT.forEach(l => { const y = S.series.priceToCoordinate(d.b.price + (d.b.price - d.a.price) * l); if (y != null && p.x >= Math.min(A.x, B.x) - 6) m = Math.min(m, Math.abs(p.y - y)); }); return m; }
            if (d.t === 'fbf') { let m = segDist(p, A, B); FIB_FAN.forEach(l => { const y = S.series.priceToCoordinate(d.a.price + (d.b.price - d.a.price) * l); if (y != null) m = Math.min(m, segDist(p, A, { x: B.x, y })); }); return m; }
            if (d.t === 'fbt') { const dx = B.x - A.x; let m = 1e9; FIB_TZ.forEach(k => { const x = A.x + dx * k; m = Math.min(m, Math.abs(p.x - x)); }); return m; }
            if (d.t === 'fbc') { const r0 = Math.hypot(B.x - A.x, B.y - A.y), rr = Math.hypot(p.x - A.x, p.y - A.y); let m = 1e9; FIB_CIR.forEach(l => { m = Math.min(m, Math.abs(rr - r0 * l)); }); return m; }
            if (d.t === 'fbs') { const pts = spiralPts(d.a, d.b); let m = 1e9; for (let i = 1; i < pts.length; i++) m = Math.min(m, segDist(p, pts[i - 1], pts[i])); return m; }
            if (d.t === 'fbw') { const B2 = { x: B.x, y: 2 * A.y - B.y }; return Math.min(segDist(p, A, B), segDist(p, A, B2)); }
            if (d.t === 'fvrp') { const vp = vrpBins(d.a, d.b); if (!vp) return 1e9; const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x); if (p.x < x1 - 8 || p.x > x2 + 8) return 1e9; let m = 1e9; vp.vol.forEach((v, i) => { if (!v) return; const y = S.series.priceToCoordinate(vp.lo + (i + 0.5) * vp.step); if (y != null) m = Math.min(m, Math.abs(p.y - y)); }); return m; }
            return 1e9;
        }
        function closeFlyouts() { document.querySelectorAll('.fsc-flyout').forEach(f => f.classList.remove('open')); }
        function toggleFlyout(name) {
            const el = document.getElementById('fsc-fly-' + name); if (!el) return;
            const willOpen = !el.classList.contains('open');
            closeFlyouts();
            el.classList.toggle('open', willOpen);
        }
        function setTool(t) {
            S.tool = t; S.first = null; S.prev = null; S.sig = '';
            if (S.cv) { S.cv.style.pointerEvents = t === 'hand' ? 'none' : 'auto'; S.cv.style.cursor = t === 'erase' ? 'not-allowed' : 'crosshair'; }
            document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
            const db = $('#fsc-drawbtn'); if (db) db.classList.toggle('on', t !== 'hand');
            const hints = { hand: '', tl: 'Seret garis, atau tap 2 titik', hl: 'Tap/seret ke level harga — sentuh garis untuk menggeser', vl: 'Tap/seret ke waktu — sentuh garis untuk menggeser', rc: 'Seret kotak, atau tap 2 sudut', sd: 'Seret zona Supply, atau tap 2 sudut (atas & bawah)', dm: 'Seret zona Demand, atau tap 2 sudut (atas & bawah)', tx: 'Tap di chart, lalu tulis catatan', fb: 'Seret dari swing awal ke akhir', fbe: 'Seret dari swing awal ke akhir — level extension di luar', fbf: 'Seret dari titik awal ke akhir — kipas dari titik awal', fbt: 'Seret untuk lebar zona waktu — garis vertikal kelipatan Fib', fbc: 'Seret dari pusat ke tepi — lingkaran konsentris Fib', fbs: 'Seret dari pusat — spiral Fibonacci (perkiraan)', fbw: 'Seret dari titik awal — baji menyebar dari titik awal', avwap: 'Tap titik jangkar — VWAP dari titik itu (butuh volume, crypto)', fvrp: 'Seret rentang waktu — profil volume pada rentang itu (butuh volume, crypto)', erase: 'Tap gambar untuk menghapus' };
            const FG = { fib: ['fb', 'fbe', 'fbf', 'fbt', 'fbc', 'fbs', 'fbw'], vol: ['avwap', 'fvrp'] };
            document.querySelectorAll('[data-fly]').forEach(b => b.classList.toggle('on', (FG[b.dataset.fly] || []).indexOf(t) >= 0));
            closeFlyouts();
            const hn = $('#fsc-hint'); if (hn) hn.textContent = hints[t] || '';
            draw();
        }
        // ---- BUG2 v4.2: crosshair harga di titik ketuk. Saat tool gambar aktif,
        // overlay .fsc-cv menutup chart, jadi crosshair bawaan LWC tidak pernah
        // melihat pointer (sentuh/mouse) dan label harga di sumbu kanan tidak
        // muncul. Karena itu crosshair digerakkan manual lewat API LWC 4.1.3
        // setCrosshairPosition(price, time, series) + clearCrosshairPosition().
        // Waktu dijepit ke candle terdekat supaya LWC selalu bisa menampilkannya.
        function nearestBarTime(t) {
            const D = S.D; if (!D.length) return t;
            let i = Math.round(tIdx(t)); if (i < 0) i = 0; if (i > D.length - 1) i = D.length - 1;
            return D[i].time;
        }
        function showTapCrosshair(dp) {
            try { if (S.chart && S.series && dp && dp.price != null) S.chart.setCrosshairPosition(dp.price, nearestBarTime(dp.time), S.series); } catch (e) {}
            S._xhManual = true; S._xhHover = true; const _xc = document.getElementById('fsc-xh-close'); if (_xc) _xc.style.display = 'block';
            // v51-D: tulis OHLC candle ketukan SEKARANG (sinkron) — jangan tunggu
            // callback LWC subscribeCrosshairMove, karena tick yang datang di
            // antaranya akan menimpa lewat updateTopbar() sebelum callback jalan.
            // Guard di updateTopbar()/updateHeader() yang mempertahankannya tiap tick.
            try {
                if (dp && dp.time != null && S.D && S.D.length) {
                    const _t = nearestBarTime(dp.time); let _c = null;
                    for (let i = 0; i < S.D.length; i++) if (S.D[i].time === _t) { _c = S.D[i]; break; }
                    if (!_c) _c = S.D[S.D.length - 1];
                    showXhOhlc(_c);
                }
            } catch (e) {}
        }
        // P0-05: crosshair TIDAK auto-hilang (dulu: clear 1500 ms). Crosshair
        // + OHLC bertahan sampai pengguna mengetuk tempat lain / menutup
        // manual (tombol ✕ crosshair di pojok chart). Fungsi ini sengaja
        // jadi no-op supaya semua pemanggil lama tetap aman.
        function clearTapCrosshairSoon(ms) { try { clearTimeout(S.xhT); } catch (e) {} }
        function clearTapCrosshairNow() {
            try { clearTimeout(S.xhT); } catch (e) {}
            try { if (S.chart) S.chart.clearCrosshairPosition(); } catch (e) {}
            // v51-D: _xhHover ikut direset — clearCrosshairPosition() tidak dijamin
            // memicu callback LWC (p.time==null), jadi tanpa ini guard OHLC bisa
            // tetap terkunci setelah tombol ✕ ditekan dan OHLC tak kembali ke live.
            S._xhManual = false; S._xhHover = false; const _xc = document.getElementById('fsc-xh-close'); if (_xc) _xc.style.display = 'none';
        }
        function bindCanvas() {
            const cv = S.cv;
            // v4.6: seret garis DENGAN TOOL APA PUN (termasuk tangan ✋):
            // sentuh TEPAT pada garis (<=14px) -> garis ikut pindah, chart
            // TIDAK ikut ke-pan. LWC menerima pointer di container-nya
            // sendiri, jadi intersepsi harus di .fsc-wrap (capture) SEBELUM
            // event sampai ke LWC; bila kena garis, hentikan propagasi.
            // Di ruang kosong: biarkan lewat (pan normal). Erase dikecualikan
            // (ketuk = hapus). Bila sedang menggambar 2-titik, jangan ganggu.
            const wrap = cv.closest ? cv.closest('.fsc-wrap') : null;
            if (wrap && !wrap._fsDragBound) {
                wrap._fsDragBound = true;
                wrap.addEventListener('pointerdown', e => {
                    if (!S.alive || !S.chart || !S.series || S.tool === 'erase' || S.first) return;
                    if (e.target.closest && e.target.closest('button, .fsc-entry-card, .fsc-replaybar, #fsc-indlabels, .fsc-msg, input, select, textarea')) return;
                    if (!e.target.closest || !e.target.closest('.fsc-chart, .fsc-cv')) return;
                    const r = cv.getBoundingClientRect(); const q = { x: e.clientX - r.left, y: e.clientY - r.top };
                    let best = null, bd = 14;
                    S.dr.forEach(dd => { if (dd.t !== 'hl' && dd.t !== 'vl' && dd.t !== 'tl') return; const k = dist(dd, q); if (k < bd) { bd = k; best = dd; } });
                    if (!best) return;
                    const dp0 = fromPx(q.x, q.y); if (!dp0) return;
                    e.preventDefault(); e.stopPropagation();
                    S.down = { x: e.clientX, y: e.clientY };
                    S.drag = { d: best, moved: 0, offT: dp0.time - best.a.time, offP: dp0.price - best.a.price, dT: best.b ? best.b.time - best.a.time : 0, dP: best.b ? best.b.price - best.a.price : 0 };
                    S.sig = ''; draw(); showTapCrosshair(dp0);
                    status(best.t === 'hl' ? 'Geser garis ke level baru…' : best.t === 'vl' ? 'Geser garis ke waktu baru…' : 'Geser garis tren…', '#38bdf8');
                    const mv = ev => {
                        if (!S.drag) return;
                        const dg = S.drag;
                        const rr = cv.getBoundingClientRect(); const qq = { x: ev.clientX - rr.left, y: ev.clientY - rr.top };
                        const dp = fromPx(qq.x, qq.y); if (!dp) return;
                        if (S.down) dg.moved = Math.max(dg.moved, Math.hypot(ev.clientX - S.down.x, ev.clientY - S.down.y));
                        if (dg.d.t === 'hl') dg.d.a.price = dp.price;
                        else if (dg.d.t === 'vl') dg.d.a.time = dp.time;
                        else if (dg.d.t === 'tl') { dg.d.a = { time: dp.time - dg.offT, price: dp.price - dg.offP }; if (dg.d.b) dg.d.b = { time: dg.d.a.time + dg.dT, price: dg.d.a.price + dg.dP }; }
                        // v4.6-anim: gambar ulang dicoalesce ke 1x per frame —
                        // garis + label harga bergerak mulus mengikuti jari.
                        if (!S._dragRaf) { S._dragRaf = requestAnimationFrame(() => { S._dragRaf = 0; S.sig = ''; draw(); }); }
                        showTapCrosshair(dp);
                    };
                    const up = ev => {
                        window.removeEventListener('pointermove', mv, true);
                        window.removeEventListener('pointerup', up, true);
                        window.removeEventListener('pointercancel', up, true);
                        if (!S.drag) return;
                        const dg = S.drag; S.drag = null;
                        if (S._dragRaf) { cancelAnimationFrame(S._dragRaf); S._dragRaf = 0; }
                        const mvv = S.down ? Math.hypot(ev.clientX - S.down.x, ev.clientY - S.down.y) : 0; S.down = null;
                        S.sig = ''; draw();
                        if (Math.max(dg.moved, mvv) >= 8) persist();
                        clearTapCrosshairSoon();
                    };
                    window.addEventListener('pointermove', mv, true);
                    window.addEventListener('pointerup', up, true);
                    window.addEventListener('pointercancel', up, true);
                }, true);
            }
            // v51-B P0-05: TAP menggerakkan crosshair (mode tangan).
            // Handler tap lama terikat ke cv (.fsc-cv), tapi di mode tangan
            // cv ber-pointer-events:none (setTool 'hand', dan inline di
            // open()), jadi cv TIDAK PERNAH menerima pointer event dan
            // showTapCrosshair() mati — hanya seret (crosshair bawaan LWC)
            // yang jalan. Karena itu tap ditangani di .fsc-wrap (wadah yang
            // menerima event): pointerdown -> setCrosshairPosition di candle
            // yang diketuk, OHLC header berubah, tombol ✕ crosshair muncul.
            // Sengaja HANYA saat tool 'hand': saat tool gambar aktif, cv
            // ber-pointer-events:auto dan handler cv di bawah yang bekerja
            // (guard ini mencegah dobel). Sengaja TANPA preventDefault /
            // stopPropagation: pan/zoom LWC tetap jalan. Ini crosshair LWC
            // yang SAMA (setCrosshairPosition), bukan crosshair kedua — jadi
            // tidak ada crosshair ganda. Jari kedua (pinch-zoom) diabaikan
            // via isPrimary; tombol/label di dalam wrap dikecualikan.
            if (wrap && !wrap._fsTapBound) {
                wrap._fsTapBound = true;
                wrap.addEventListener('pointerdown', e => {
                    if (!S.alive || !S.chart || !S.series || S.tool !== 'hand') return;
                    if (e.isPrimary === false) return;
                    if (e.target.closest && e.target.closest('button, .fsc-entry-card, .fsc-replaybar, #fsc-indlabels, .fsc-msg, input, select, textarea')) return;
                    if (!e.target.closest || !e.target.closest('.fsc-chart, .fsc-cv')) return;
                    const r = cv.getBoundingClientRect(); const dp = fromPx(e.clientX - r.left, e.clientY - r.top); if (!dp) return;
                    showTapCrosshair(dp);
                });
            }
            const pt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
            cv.addEventListener('pointerdown', e => {
                if (S.tool === 'hand') return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
                const q = pt(e);
                if (S.tool === 'erase') {
                    let best = null, bd = 16; S.dr.forEach(d => { const k = dist(d, q); if (k < bd) { bd = k; best = d; } });
                    if (best) { const _ix = S.dr.indexOf(best); S.dr = S.dr.filter(d => d !== best); persist(); S.sig = ''; draw(); entryToast('Garis dihapus', 'Ketuk Urungkan untuk mengembalikan garis.', { onUndo: () => { S.dr.splice(Math.min(_ix, S.dr.length), 0, best); persist(); S.sig = ''; draw(); } }); }
                    return;
                }
                // v4.5 drag: sentuh TEPAT pada garis hl/vl/tl yang sudah ada
                // (<=14px via dist(), tool sama, bukan alur 2-tap) lalu seret
                // -> garis ikut pindah. Jauh dari garis -> pasang baru di bawah.
                if (!S.first && (S.tool === 'hl' || S.tool === 'vl' || S.tool === 'tl')) {
                    const dp0 = fromPx(q.x, q.y);
                    if (dp0) {
                        let best = null, bd = 14; S.dr.forEach(dd => { if (dd.t !== S.tool) return; const k = dist(dd, q); if (k < bd) { bd = k; best = dd; } });
                        if (best) {
                            S.down = { x: e.clientX, y: e.clientY };
                            S.drag = { d: best, moved: 0, offT: dp0.time - best.a.time, offP: dp0.price - best.a.price, dT: best.b ? best.b.time - best.a.time : 0, dP: best.b ? best.b.price - best.a.price : 0 };
                            S.sig = ''; draw(); showTapCrosshair(dp0);
                            status(best.t === 'hl' ? 'Geser garis ke level baru…' : best.t === 'vl' ? 'Geser garis ke waktu baru…' : 'Geser garis tren…', '#38bdf8');
                            return;
                        }
                    }
                }
                const dp = fromPx(q.x, q.y); if (!dp) return;
                S.down = { x: e.clientX, y: e.clientY };
                if (!S.first) { S.first = dp; S.fresh = true; } else S.fresh = false;
                S.prev = mk(S.first, dp); draw(); showTapCrosshair(dp);
            });
            cv.addEventListener('pointermove', e => {
                if (S.tool === 'hand' || S.tool === 'erase') return;
                const q = pt(e), dp = fromPx(q.x, q.y); if (!dp) return; showTapCrosshair(dp);
                if (S.drag) {
                    const dg = S.drag;
                    if (S.down) dg.moved = Math.max(dg.moved, Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y));
                    if (dg.d.t === 'hl') dg.d.a.price = dp.price;
                    else if (dg.d.t === 'vl') dg.d.a.time = dp.time;
                    else if (dg.d.t === 'tl') { dg.d.a = { time: dp.time - dg.offT, price: dp.price - dg.offP }; if (dg.d.b) dg.d.b = { time: dg.d.a.time + dg.dT, price: dg.d.a.price + dg.dP }; }
                    S.sig = ''; draw(); showTapCrosshair(dp); return;
                }
                if (!S.first) return; S.prev = mk(S.first, dp); draw();
            });
            cv.addEventListener('pointerup', e => {
                if (S.drag) {
                    const dg = S.drag; S.drag = null;
                    const mv = S.down ? Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y) : 0; S.down = null;
                    S.sig = ''; draw();
                    if (Math.max(dg.moved, mv) >= 8) persist();
                    clearTapCrosshairSoon(); return;
                }
                if (S.tool === 'hand' || S.tool === 'erase' || !S.first || !S.down) return;
                const moved = Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y), q = pt(e), dp = fromPx(q.x, q.y);
                S.down = null;
                if (S.tool === 'tx') {
                    if (dp) { const txt = prompt('Catatan di chart:', ''); if (txt) { const d = mk(S.first, dp); d.txt = String(txt).slice(0, 60); S.dr.push(d); persist(); } }
                    S.first = null; S.prev = null; S.sig = ''; setTool('hand'); clearTapCrosshairSoon(); return;
                }
                if (S.tool !== 'hl' && S.tool !== 'vl' && S.tool !== 'avwap' && S.fresh && moved < 8) { S.prev = null; draw(); status('Tap titik kedua…', '#38bdf8'); return; }
                if (dp) { const _nd = mk(S.first, dp); S.dr.push(_nd); persist(); const _lb = _nd.t === 'hl' ? 'Harga ' + fmtP(_nd.a.price) : _nd.t === 'vl' ? 'Waktu ' + fmtT(_nd.a.time) : (_nd.t === 'tl' ? 'Garis tren' : 'Gambar'); entryToast('Garis ditandai', _lb + ' · tersimpan di akun.', { onUndo: () => { const _ix = S.dr.indexOf(_nd); if (_ix >= 0) { S.dr.splice(_ix, 1); persist(); S.sig = ''; draw(); } } }); }
                S.first = null; S.prev = null; S.sig = '';
                // v4.6: tool garis horizontal/vertikal TETAP AKTIF setelah 1
                // garis terpasang — ketuk berikutnya langsung menandai level
                // berikutnya (sebelumnya tool auto-reset ke tangan, jadi
                // hanya 1 garis yang pernah terpasang). Tool 2-titik tetap
                // kembali ke tangan setelah bentuk selesai.
                if (S.tool === 'hl' || S.tool === 'vl' || S.tool === 'avwap') { draw(); } else { setTool('hand'); }
                clearTapCrosshairSoon();
            });
            cv.addEventListener('pointercancel', () => { S.first = null; S.prev = null; S.down = null; S.drag = null; draw(); clearTapCrosshairNow(); });
        }

        // ---- Sanity guard quote live (anti "batang raksasa") ----
        // Satu quote yang menyimpang jauh dari close candle terakhir hampir
        // pasti BUKAN pergerakan nyata, melainkan: cache sumber basi vs
        // quote segar, sumber tidak cocok (TD vs Binance/PAXG), simbol salah
        // saat ganti pair, tick buruk, atau gap buka pasar. Kalau quote itu
        // langsung digabungkan ke candle berjalan (close/high/low ditarik ke
        // harga quote), candle terakhir jadi batang raksasa DAN data historis
        // S.D rusak (MA/volume yang dihitung dari S.D ikut rusak).
        // Karena itu mergeQuote() TIDAK PERNAH menarik candle berjalan ke
        // harga yang menyimpang: candle berjalan DIGANTI candle segar di
        // harga quote (open=high=low=close=q.p, ukuran normal, harga tetap
        // terkini). OHLC bucket itu dipulihkan fetch klines berikutnya, dan
        // candle-candle sebelumnya tidak pernah disentuh.
        // Ambang: 2% untuk forex/emas/indeks, 5% untuk crypto (crypto memang
        // lebih volatil; gerakan 1 jam >5% hampir selalu butuh konfirmasi
        // data). Ambang dihitung dari close candle terakhir, bukan dari
        // harga absolut, supaya berlaku untuk semua pair.
        function isCryptoSym(sym) {
            // sym di sini simbol "mentah" (TD/Exness: 'EUR/USD', 'XAU/USD',
            // 'BTC/USD') — BUKAN hasil toBin() yang meng-USDT-kan semuanya.
            const s = String(sym || '').toUpperCase().replace(/[^A-Z]/g, '');
            return /^(XBT|BTC|ETH|SOL|XRP|DOGE|BNB|ADA|LINK|AVAX|LTC|TRX|PAXG)/.test(s);
        }
        function quoteIsSane(price, lastClose, isCrypto) {
            if (!(price > 0) || !(lastClose > 0)) return false;
            const lim = isCrypto ? 0.05 : 0.02;
            return Math.abs(price - lastClose) / lastClose <= lim;
        }
        // Gabungkan satu quote ke deret candle D. Mengembalikan candle yang
        // harus di-update ke series (atau null bila tidak ada perubahan).
        // Dipakai chart utama (liveQuoteUpdate) dan panel multi
        // (multiPollTick) supaya perlakuannya identik.
        function mergeQuote(D, q, isCrypto) {
            const L = D[D.length - 1]; if (!L || !q || !(q.p > 0)) return null;
            const cur = Math.floor(Date.now() / 1000 / iv()) * iv();
            if (cur > L.time) { const c = { time: cur, open: q.p, high: q.p, low: q.p, close: q.p, volume: 0, takerBuyVol: 0 }; D.push(c); return c; }
            if (!quoteIsSane(q.p, L.close, isCrypto)) {
                const c = { time: L.time, open: q.p, high: q.p, low: q.p, close: q.p, volume: 0, takerBuyVol: 0 };
                D[D.length - 1] = c; return c;
            }
            L.close = q.p; if (q.p > L.high) L.high = q.p; if (q.p < L.low) L.low = q.p; return L;
        }
        // Perbarui candle terakhir dari satu quote live (TD / Exness / Yahoo
        // polanya sama: gulir candle baru bila waktunya lewat, kalau tidak
        // perbarui close/high/low candle berjalan — lewat mergeQuote yang
        // sudah dijaga ambang di atas).
        function liveQuoteUpdate(q) {
            if (!S.D.length || !q || !(q.p > 0)) return;
            const c = mergeQuote(S.D, q, isCryptoSym(S.cb || S.kr || S.td || S.ex || '')); if (!c) return;
            S.tick = q; checkAlerts(q.p); entryTick();
            S._updAt = Date.now();
            if (prefs.chartType === 'heikin') S.series.setData(dispCandles(heikinData(S.D)));
            else { const _dc = dispCandle(c); const u = (prefs.chartType === 'candle' || prefs.chartType === 'bars') ? _dc : { time: c.time, value: _dc.close }; S.series.update(u); }
            applyIndicators();
        }

        // ---- buka / tutup chart ----
        function close() {
            S.alive = false; S.id++; clearInterval(S.poll); clearInterval(S.multiPoll); S.multiPoll = null; stopCd(); stopReplay(true);
            if (S.chart) { try { S.chart.remove(); } catch (e) {} S.chart = null; }
            if (S.rsiChart) { try { S.rsiChart.remove(); } catch (e) {} S.rsiChart = null; }
            if (S.oscChart) { try { S.oscChart.remove(); } catch (e) {} S.oscChart = null; }
            if (S.multi) S.multi.forEach(m => { try { if (m.chart) m.chart.remove(); } catch (e) {} if (m.el) m.el.remove(); }); S.multi = [];
            const area = document.getElementById('fsc-chartarea'); if (area) area.classList.remove('fsc-l2', 'fsc-l4');
            S.maS = S.emaS = S.volS = S.rsiS = null; S.bbU = S.bbM = S.bbL = S.ema21S = S.sma100S = S.sma200S = S.vwapS = null; S.ma5S = S.ma10S = S.ma30S = S.ma60S = null; S.vpLines = []; S.oscS = S.oscS2 = S.oscH = null; S.oscKind = null; S.rsiEl = null; S.oscEl = null; S.head = null; S.tick = null; S.td = null; S.ex = null; S.cb = null; S.kr = null; S.vsrc = null; S.yh = false; S._feedFallback = null; S._feedSrcLabel = null; S._feedFbDetail = null; S.bsEl = null; S.fpEl = null; S.disp = null; S.proxy = null; S.srcLabel = null; S._updAt = null; S._clamped = false; S._xhManual = false; S.entry = null; S.entryLines = []; if (S.entryCard) { try { S.entryCard.remove(); } catch (e) {} S.entryCard = null; }
            const bar = $('#fsc-bar'); if (bar) bar.classList.remove('mine');
            closeDrawSheet(); closeIndMenu();
        }
        async function open(box, pair, tfKey) {
            close(); const id = S.id; const sym = toBin(pair); const T = tfOf(tfKey);
            if (document.getElementById('chart-tab') && document.getElementById('chart-tab').classList.contains('fsc-full')) { box.style.height = ''; } else { box.style.height = (window.innerWidth <= 768 ? '500px' : '520px'); } box.style.minHeight = ''; S.sym = sym; S.tool = 'hand';
            box.innerHTML = '<div style="position:relative;width:100%;height:100%;display:flex;flex-direction:column"><div class="fsc-dtools"><button type="button" class="fsc-dtoggle" data-act="drawtoggle" title="Tampilkan / sembunyikan alat gambar">✏️</button><button type="button" data-tool="hand" title="Geser">✋</button><button type="button" data-tool="tl" title="Garis Tren">╱</button><button type="button" data-tool="hl" title="Garis Horizontal">─</button><button type="button" data-tool="vl" title="Garis Vertikal">│</button><button type="button" data-fly="fib" title="Fibonacci">📈</button><button type="button" data-fly="vol" title="Anchored VWAP / Volume Profile">📊</button><button type="button" data-tool="tx" title="Teks">🔤</button><button type="button" data-tool="erase" title="Hapus gambar">🧽</button><button type="button" data-act="undo" title="Undo">↶</button><button type="button" data-act="drawsheet" title="Semua alat gambar">✏️</button></div><div class="fsc-flyout" id="fsc-fly-fib" style="top:154px"><div class="fsc-fly-h">FIBONACCI</div><button type="button" data-tool="fb">📈 Retracement</button><button type="button" data-tool="fbe">📈 Extension</button><button type="button" data-tool="fbf">🪭 Fan</button><button type="button" data-tool="fbt">🕐 Time Zone</button><button type="button" data-tool="fbc">⭕ Circles</button><button type="button" data-tool="fbs">🌀 Spiral</button><button type="button" data-tool="fbw">🔻 Wedge</button></div><div class="fsc-flyout" id="fsc-fly-vol" style="top:200px"><div class="fsc-fly-h">VWAP / VOLUME</div><button type="button" data-tool="avwap">〰️ Anchored VWAP</button><button type="button" data-tool="fvrp">📊 Volume Profile</button></div><div class="fsc-head" style="display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;padding:6px 10px;background:#0b1220;border-bottom:1px solid #1e293b;font-size:12px;color:#e5e7eb">' + FSFeed.pillHtml('chart') + '</div><div class="fsc-bs" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:5px 10px;background:#0b1220;border-bottom:1px solid #1e293b;font-size:12px;color:#e5e7eb"><span>Bid <b class="fsc-bs-bid" style="color:#ef5350">—</b></span><span>Ask <b class="fsc-bs-ask" style="color:#26a69a">—</b></span><span>Spread <b class="fsc-bs-spr">—</b></span><span style="color:#9ca3af;font-size:12px">Simulasi pencatatan, bukan order MT5</span><span style="flex:1"></span><button type="button" class="fsc-bs-sell" style="background:#3f1d1d;border:1px solid #ef5350;color:#fca5a5;border-radius:8px;padding:6px 16px;font-size:12px;font-weight:700;cursor:pointer;min-height:40px;font-family:Poppins,sans-serif">Jual</button><button type="button" class="fsc-bs-buy" style="background:#12351f;border:1px solid #22c55e;color:#86efac;border-radius:8px;padding:6px 16px;font-size:12px;font-weight:700;cursor:pointer;min-height:40px;font-family:Poppins,sans-serif">Beli</button></div><div class="fsc-wrap" style="position:relative;flex:1;min-height:0;overflow:hidden"><div class="fsc-chart" style="position:absolute;inset:0"></div><canvas class="fsc-cv" style="position:absolute;left:0;top:0;z-index:3;pointer-events:none;touch-action:none"></canvas><div class="fsc-msg" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px;color:#9ca3af;font-size:12px;pointer-events:none"><div><div class="fsc-spin"></div><div>Memuat chart…</div><div class="fsc-msg-sub" style="font-size:12px;color:#9ca3af;margin-top:6px">Feed: memeriksa sumber data…</div></div></div><div id="fsc-indlabels"></div><button type="button" class="fsc-xh-close" id="fsc-xh-close" title="Tutup crosshair">✕ crosshair</button><div class="fsc-replaybar" id="fsc-replaybar" style="display:none"><span class="fsc-rp-lbl" id="fsc-rp-lbl">Replay 0/0</span><button type="button" data-rp="restart" title="Kembali ke titik mulai">⏮</button><button type="button" data-rp="toggle" title="Play / Pause">▶</button><button type="button" data-rp="step" title="Maju 1 candle">⏭</button><button type="button" data-rp="speed" title="Kecepatan">1×</button><button type="button" data-rp="exit" title="Keluar dari Replay">✕</button></div></div><div class="fsc-rsi" style="height:96px;flex:none;display:none;border-top:1px solid #1e293b"></div><div class="fsc-osc" style="height:110px;flex:none;display:none;border-top:1px solid #1e293b"></div><div class="fsc-fp" style="flex:none;display:none;border-top:1px solid #1e293b;padding:6px 10px;background:#0b1220;font-size:12px;color:#e5e7eb;max-height:190px;overflow-y:auto"></div></div>';
            const bar = $('#fsc-bar'); if (bar) bar.classList.add('mine');
            const bsBuy = $('.fsc-bs-buy', box), bsSell = $('.fsc-bs-sell', box);
            if (bsBuy) bsBuy.addEventListener('click', () => tradeInfo('buy'));
            if (bsSell) bsSell.addEventListener('click', () => tradeInfo('sell'));
            const xcb = box.querySelector('#fsc-xh-close'); if (xcb) xcb.addEventListener('click', () => { clearTapCrosshairNow(); updateHeader(); });
            const _dt = box.querySelector('.fsc-dtools'); if (_dt) { const _open = lsGet('fs_dtools_open_v1', false); _dt.classList.toggle('fsc-collapsed', !_open); const _tg = _dt.querySelector('.fsc-dtoggle'); if (_tg) _tg.classList.toggle('on', _open); const _bt = document.getElementById('fsc-drawtoggle'); if (_bt) _bt.classList.toggle('on', _open); }
            const msg = $('.fsc-msg', box);
            // v51 P0-01: skeleton memuat tidak pernah telanjang — tampilkan
            // harga terakhir dari cache + stempel waktu selagi feed diperiksa.
            FSFeed.setStatus('chart', 'loading', '', '', pair);
            const _fc0 = FSFeed.get(pair); if (_fc0) { const _sub = msg.querySelector('.fsc-msg-sub'); if (_sub) _sub.textContent = 'Harga terakhir ' + fmtP(_fc0.p) + ' · ' + FSFeed.wib(_fc0.at) + ' WIB (' + FSFeed.ago(_fc0.at) + ')'; }
            const fail = (t, keepFeed) => { msg.style.pointerEvents = 'auto'; const _fc = FSFeed.get(pair); msg.innerHTML = '<div>⚠️ ' + t + (_fc ? '<br><span style="color:#9ca3af;font-size:12px">Harga terakhir ' + fmtP(_fc.p) + ' · ' + FSFeed.wib(_fc.at) + ' WIB (' + FSFeed.ago(_fc.at) + ')</span>' : '<br><span style="color:#9ca3af;font-size:12px">Belum ada harga tersimpan untuk pair ini.</span>') + '<br><br><button class="fsc-b on" onclick="updateChart(true)">Coba lagi</button></div>'; if (!keepFeed) FSFeed.setStatus('chart', 'dead', S._feedSrcLabel || '', '', pair); };
            try {
                if (!(await ensureLWC())) return fail('Library chart gagal dimuat (diblokir jaringan/VPN).', true);
                // Alur sumber data (prefs.src: 'td' | 'ex' | 'bin') — v51 P0-01
                // berlapis Exness -> Twelve Data -> Binance PAXG untuk
                // XAUUSD/forex; gagal di satu lapis = lanjut lapis berikut,
                // bukan layar kosong. Status tiap lapis jujur di pill feed.
                // - IHSG: (1) TD JKSE (perlu Worker redeploy), (2) Worker
                //   /yh/chart, (3) Yahoo langsung. Ketiganya gagal -> pesan
                //   jujur, JANGAN harga palsu.
                // - Exness: /ex/candles + /ex/quote via Worker. Bila Worker
                //   menjawab belum terpasang (503/not-configured) -> toast
                //   jujur + OTOMATIS kembali ke Twelve Data.
                // - Twelve Data: coba Exness dulu, lalu TD, gagal -> Binance
                //   (PAXG untuk emas) supaya chart tidak pernah kosong.
                // - Binance: paksa Binance, lewati TD.
                const ihsg = isIhsg(pair);
                const wantSrc = prefs.src || 'td';
                const src = resolveSrc(pair, wantSrc);
                let data, tk, td = null, exSym = null, yh = false, exWarn = '';
                let cbP = null, krP = null, feedFallback = null, exFailed = false;
                if (src !== wantSrc) { prefs.src = src; savePrefs({}); exWarn = 'Sumber ' + (SRC_LABEL[wantSrc] || wantSrc) + ' tidak menyediakan ' + dispOfPair(pair) + ' — kembali ke ' + (SRC_LABEL[src] || src) + '.'; }
                if (ihsg) {
                    try { const r = await Promise.all([tdKlines('JKSE', tfKey), tdQuote('JKSE')]); data = r[0]; tk = r[1]; td = 'JKSE'; setSrcNote('td', 'IHSG'); } catch (e) {}
                    if (!td) {
                        try { data = await yhKlines('^JKSE', tfKey); tk = await yhQuote('^JKSE'); yh = true; setSrcNote('yh', 'IHSG'); } catch (e) {}
                    }
                    if (!td && !yh) return fail('Data IHSG belum tersedia — Worker belum di-update');
                } else if (src === 'cb') {
                    cbP = cbSym(pair);
                    if (cbP) {
                        try { const r = await Promise.all([cbKlines(cbP, tfKey), cbQuote(cbP)]); data = r[0]; tk = r[1]; setSrcNote('cb', dispOfPair(pair)); } catch (e) {
                            prefs.src = 'td'; savePrefs({}); sync(); cbP = null; feedFallback = 'Coinbase';
                            exWarn = 'Feed Coinbase gagal (' + (e.message || 'error') + ') — kembali ke Twelve Data.';
                        }
                    } else { prefs.src = 'td'; savePrefs({}); sync(); exWarn = 'Coinbase tidak menyediakan ' + pair + ' — kembali ke Twelve Data.'; }
                } else if (src === 'kr') {
                    krP = krSym(pair);
                    if (krP) {
                        try { const r = await Promise.all([krKlines(krP, tfKey), krQuote(krP)]); data = r[0]; tk = r[1]; setSrcNote('kr', dispOfPair(pair)); } catch (e) {
                            prefs.src = 'td'; savePrefs({}); sync(); krP = null; feedFallback = 'Kraken';
                            exWarn = 'Feed Kraken gagal (' + (e.message || 'error') + ') — kembali ke Twelve Data.';
                        }
                    } else { prefs.src = 'td'; savePrefs({}); sync(); exWarn = 'Kraken tidak menyediakan ' + pair + ' — kembali ke Twelve Data.'; }
                } else if (src === 'ex') {
                    exSym = exSymbol(pair);
                    if (exSym) {
                        try { const r = await Promise.all([exCandles(exSym, tfKey), exQuote(exSym)]); data = r[0]; tk = r[1]; setSrcNote('ex', pair); } catch (e) {
                            const nc = !!(e && e.notConfigured);
                            prefs.src = 'td'; savePrefs({}); sync(); exSym = null; exFailed = true; feedFallback = 'Exness';
                            if (nc) { toastHonest('Feed Exness', 'Feed Exness belum terpasang — butuh API key Exness'); exWarn = 'Feed Exness belum terpasang — butuh API key Exness. Kembali ke Twelve Data.'; }
                            else exWarn = 'Feed Exness gagal (' + (e.message || 'error') + ') — kembali ke Twelve Data.';
                        }
                    } else { prefs.src = 'td'; savePrefs({}); sync(); exWarn = 'Exness tidak menyediakan ' + pair + ' — kembali ke Twelve Data.'; }
                }
                if (!ihsg && !exSym && !cbP && !krP) {
                    const t2 = tdSym(pair);
                    if (t2 && src !== 'bin') {
                        // v51 P0-01: Exness dulu (jalur utama XAUUSD/forex),
                        // lalu Twelve Data, lalu Binance PAXG — bukan TD
                        // langsung ke Binance. Exness yang menang = sumber
                        // aktif (prefs ikut, supaya poll + pill konsisten).
                        const exS = exFailed ? null : exSymbol(pair);
                        if (exS) { try { const r = await Promise.all([exCandles(exS, tfKey), exQuote(exS)]); data = r[0]; tk = r[1]; exSym = exS; setSrcNote('ex', pair); prefs.src = 'ex'; savePrefs({}); sync(); } catch (e) {} }
                        if (!exSym) { try { const r = await Promise.all([tdKlines(t2, tfKey), tdQuote(t2)]); data = r[0]; tk = r[1]; td = t2; setSrcNote('td', pair); } catch (e) {} }
                    }
                    if (!td && !exSym) {
                        const r = await Promise.all([kl(sym, T[1], '&limit=1000'), tick24(sym)]);
                        data = r[0]; tk = r[1];
                        if (t2 && src !== 'bin') { setSrcNote('td-fallback', pair); feedFallback = 'Twelve Data'; } else setSrcNote('bin', pair);
                    }
                }
                const dr = await loadDrawings(sym);
                if (exWarn) status(exWarn, '#eab308');
                if (id !== S.id) return;
                if (!data.length) return fail('Tidak ada data untuk ' + sym);
                // v51 P0-01: sumber aktif + harga terakhir dicatat — pill
                // feed jujur (OK / fallback + sumber pengganti) + cache.
                const _srcLabel = exSym ? 'Exness' : cbP ? 'Coinbase' : krP ? 'Kraken' : yh ? 'Yahoo Finance' : td ? 'Twelve Data' : 'Binance';
                S._feedFallback = feedFallback; S._feedSrcLabel = _srcLabel;
                S._feedFbDetail = _srcLabel === 'Binance' && sym === 'PAXGUSDT' ? 'Binance PAXG' : _srcLabel;
                if (tk) FSFeed.set(pair, tk, _srcLabel);
                if (feedFallback) FSFeed.setStatus('chart', 'fallback', feedFallback, S._feedFbDetail, pair);
                else FSFeed.setStatus('chart', 'ok', _srcLabel, '', pair);
                S.D = data; S.dr = dr; S.tick = tk; S.td = td; S.ex = exSym; S.cb = cbP; S.kr = krP; S.vsrc = variantSrc(pair); S.yh = yh; S.disp = ihsg ? 'IHSG' : dispOfPair(pair); S.proxy = (!td && !exSym && !cbP && !krP && !yh && !!tdSym(pair)) ? 'via PAXG · Binance' : null; S.srcLabel = td ? 'Twelve Data' : exSym ? 'Exness' : cbP ? 'Coinbase' : krP ? 'Kraken' : yh ? 'Yahoo Finance' : 'Binance'; S._updAt = Date.now(); S.el = $('.fsc-chart', box); S.cv = $('.fsc-cv', box); S.head = $('.fsc-head', box); S.bsEl = $('.fsc-bs', box); S.fpEl = $('.fsc-fp', box); S.rsiEl = $('.fsc-rsi', box); S.oscEl = $('.fsc-osc', box);
                S.chart = LightweightCharts.createChart(S.el, { width: S.el.clientWidth, height: S.el.clientHeight, layout: { background: { color: '#0b1220' }, textColor: '#9ca3af' }, grid: { vertLines: { color: '#161e2e' }, horzLines: { color: '#161e2e' } }, rightPriceScale: { borderColor: '#1e293b' }, timeScale: { borderColor: '#1e293b', timeVisible: true, rightOffset: 10, tickMarkFormatter: fmtTick }, crosshair: { mode: 0, vertLine: { color: 'rgba(56,189,248,0.45)', labelBackgroundColor: '#0284c7' }, horzLine: { color: 'rgba(56,189,248,0.45)', labelBackgroundColor: '#0284c7' } } });
                makeMainSeries(); applyIndicators(); S._xhBound = false; bindXhOhlc();
                S.chart.timeScale().setVisibleLogicalRange({ from: data.length - 90, to: data.length + 10 });
                try { S.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (!r) return; S.multi.forEach(mp => { try { if (mp.chart) mp.chart.timeScale().setVisibleLogicalRange(r); } catch (e) {} }); }); } catch (e) {}
                try { const r = S.chart.timeScale().getVisibleLogicalRange(); if (r && S.rsiChart) S.rsiChart.timeScale().setVisibleLogicalRange(r); } catch (e) {}
                msg.remove(); bindCanvas(); S.alive = true; /* v4g: applyIndicators() ran above while S.alive was still false, so renderIndLabels() cleared the labels and updateTopbar() showed '—'. Re-run both now that the chart is alive, otherwise every pair/TF switch (and reload) leaves a blank topbar + no indicator labels until the 5s poll tick. */ renderIndLabels(); updateHeader(); restoreEntry(); S.sig = ''; applyTheme(); renderMulti();
                if (window.ResizeObserver) { let __roW = -1, __roH = -1; new ResizeObserver(() => { if (!S.chart || !S.el.isConnected) return; const __w = S.el.clientWidth, __h = S.el.clientHeight; if (Math.abs(__w - __roW) < 1 && Math.abs(__h - __roH) < 1) return; __roW = __w; __roH = __h; S.chart.applyOptions({ width: __w, height: __h }); if (S.rsiChart && S.rsiEl && S.rsiEl.isConnected) S.rsiChart.applyOptions({ width: S.rsiEl.clientWidth, height: 96 }); if (S.oscChart && S.oscEl && S.oscEl.isConnected) S.oscChart.applyOptions({ width: S.oscEl.clientWidth, height: 110 }); (S.multi || []).forEach(mp => { if (mp.chart && mp.el && mp.el.isConnected) { const cel = mp.el.querySelector('.fsc-mp-c'); if (cel) { try { mp.chart.applyOptions({ width: cel.clientWidth, height: cel.clientHeight || 200 }); } catch (e) {} } } }); S.sig = ''; }).observe(S.el); }
                setTool('hand'); requestAnimationFrame(loop); refreshBS();
                clearInterval(S.poll);
                // v4.2-b3 (BUG 3): tick live jadi fungsi bernama — bisa dipanggil
                // segera saat tab kembali terlihat, dan interval bisa dipastikan
                // hidup lagi. Interval tetap 5 detik seperti semula.
                const pollTick = async () => {
                    if (id !== S.id || !S.el.isConnected) { clearInterval(S.poll); S.poll = null; return; }
                    if (S.replay && S.replay.on) return;
                    try {
                        let qFresh = null; // v51 P0-01: quote segar tick ini
                        if (S.cb) {
                            const q = await cbQuote(S.cb); if (!q) throw new Error('Coinbase: quote kosong');
                            liveQuoteUpdate(q); qFresh = q;
                        } else if (S.kr) {
                            const q = await krQuote(S.kr); if (!q) throw new Error('Kraken: quote kosong');
                            liveQuoteUpdate(q); qFresh = q;
                        } else if (S.ex) {
                            const q = await exQuote(S.ex); if (!q) throw new Error('Exness: quote kosong');
                            liveQuoteUpdate(q); qFresh = q;
                        } else if (S.td) {
                            // Pair Twelve Data: harga live dari /td/quote (di-cache
                            // Worker 30 detik), candle terakhir diperbarui/digulir.
                            const q = await tdQuote(S.td); if (!q) throw new Error('Twelve Data: quote kosong (rate limit 8/menit?)');
                            liveQuoteUpdate(q); qFresh = q;
                        } else if (S.yh) {
                            const q = await yhQuote('^JKSE'); if (!q) throw new Error('Yahoo: quote kosong');
                            liveQuoteUpdate(q); qFresh = q;
                        } else {
                            // v4.2-b3 (BUG 3 — AKAR): klines limit=2 mengembalikan
                            // [candle-sebelumnya, candle-berjalan]. Update()
                            // candle yang waktunya LEBIH TUA dari bar terakhir
                            // melempar 'Cannot update oldest data' di
                            // Lightweight Charts — forEach gugur di iterasi
                            // pertama, candle berjalan tidak pernah diterapkan,
                            // S.D + topbar beku selamanya. Lewati candle lama.
                            (await kl(sym, T[1], '&limit=2')).forEach(c => { const L = S.D[S.D.length - 1]; if (L && c.time < L.time) return; if (L && L.time === c.time) S.D[S.D.length - 1] = c; else if (!L || c.time > L.time) S.D.push(c); if (prefs.chartType !== 'heikin') { const _dc = dispCandle(c); const u = (prefs.chartType === 'candle' || prefs.chartType === 'bars') ? _dc : { time: c.time, value: _dc.close }; try { S.series.update(u); } catch (e2) {} } }); if (prefs.chartType === 'heikin') S.series.setData(dispCandles(heikinData(S.D))); const _Lb = S.D[S.D.length - 1]; if (_Lb) checkAlerts(_Lb.close); applyIndicators(); entryTick(); if (_Lb) qFresh = { p: _Lb.close, pc: S.tick ? S.tick.pc : null };
                        }
                        // v51 P0-01: tick segar dicache + pill feed diperbarui.
                        if (qFresh) FSFeed.set(pair, qFresh, S._feedSrcLabel || '');
                        FSFeed.setStatus('chart', S._feedFallback ? 'fallback' : 'ok', S._feedFallback || (S._feedSrcLabel || ''), S._feedFallback ? (S._feedFbDetail || '') : '', pair);
                        S._updAt = Date.now(); refreshBS();
                        // Pulih dari kegagalan sebelumnya: bersihkan peringatan.
                        if (S._pollErr) { S._pollErr = null; status('', ''); }
                    } catch (e) {
                        // v4.2-b3: SATU tick gagal tidak boleh membunuh interval
                        // (interval tetap jalan, tick berikut retry) dan TIDAK
                        // BOLEH diam — tampilkan jujur di UI.
                        S._pollErr = (e && e.message) || 'Gagal update live';
                        status('⚠ Live update gagal (' + S._pollErr + ') — coba lagi 5 detik.', '#eab308');
                        // v51 P0-01: tick gagal = pill feed mati + harga terakhir
                        // (cache) tetap tampil, bukan "…" tanpa penjelasan.
                        FSFeed.setStatus('chart', 'dead', S._feedSrcLabel || '', '', pair);
                    }
                    // v4.2-b3: topbar + harga pantau pair aktif SELALU disegarkan
                    // tiap tick — walau applyIndicators di tengah jalan melempar.
                    try { updateTopbar(); refreshCurrentPriceDom(); } catch (e2) {}
                };
                S.pollTick = pollTick;
                S.poll = setInterval(pollTick, 5000);
                // v4.5: hitung mundur close candle — mulai lagi tiap buka chart
                // (ganti pair/TF memanggil open()->close() dulu) selama mode penuh.
                if (document.body.classList.contains('fsc-fullmode')) startCd();
                // v4.2-b3: pulihkan updater saat tab kembali terlihat — browser
                // me-throttle interval saat tab hidden; jalankan satu tick
                // segera + pastikan interval hidup lagi.
                if (S.visHandler) document.removeEventListener('visibilitychange', S.visHandler);
                S.visHandler = () => { if (!document.hidden && S.alive && S.pollTick) { S.pollTick(); if (!S.poll) S.poll = setInterval(S.pollTick, 5000); } };
                document.addEventListener('visibilitychange', S.visHandler);
            } catch (e) { if (id === S.id) fail(e.message || 'Gagal memuat data'); }
        }

        // ---- menu indikator + panel gambar (ditempel ke body, bukan ke bar) ----
        function closeIndMenu() { const p = $('#fsc-indpop'); if (p) p.classList.remove('open'); }
        function closeSheets() { document.querySelectorAll('.fsc-sheet').forEach(s => s.classList.remove('open')); const d = $('#fsc-backdrop'); if (d) d.classList.remove('open'); }
        function closeDrawSheet() { closeSheets(); }
        function openSheet(id) { const s = document.getElementById(id); if (!s) return; closeIndMenu(); closeSheets(); s.classList.add('open'); const d = $('#fsc-backdrop'); if (d) d.classList.add('open'); }
        function openDrawSheet() { openSheet('fsc-sheet'); }
        function toggleIndMenu() {
            const pop = $('#fsc-indpop'); if (!pop) return;
            const willOpen = !pop.classList.contains('open');
            closeDrawSheet(); pop.classList.toggle('open', willOpen);
            if (willOpen) { const b = $('#fsc-indbtn'); if (b) { const r = b.getBoundingClientRect(); let top = r.bottom + 6; if (top + pop.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - pop.offsetHeight - 6); pop.style.top = top + 'px'; pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth)) + 'px'; } }
        }
        // Satu handler untuk semua tombol kontrol chart, dipakai toolbar, menu indikator, dan panel gambar.
        function handleCtl(b) {
            if (b.dataset.layout) { setLayout(+b.dataset.layout); return true; }
            if (b.dataset.act === 'drawsheet') { openDrawSheet(); return true; }
            if (b.dataset.act === 'drawtoggle') { toggleDrawTools(); return true; }
            if (b.dataset.act === 'resetscale') { resetScale(); return true; }
            if (b.dataset.act === 'entry-buy') { showEntryForm(1); return true; }
            if (b.dataset.act === 'entry-sell') { showEntryForm(-1); return true; }
            if (b.dataset.act === 'entry-confirm') { confirmEntry(); return true; }
            if (b.dataset.act === 'entry-cancel') { hideEntryForm(); return true; }
            if (b.dataset.act === 'buy') { tradeInfo('buy'); return true; }
            if (b.dataset.act === 'sell') { tradeInfo('sell'); return true; }
            if (b.dataset.act === 'replay') { toggleReplay(); return true; }
            if (b.dataset.act === 'shot') { shotPNG(); return true; }
            if (b.dataset.act === 'theme') { toggleTheme(); return true; }
            if (b.dataset.act === 'alert') { openAlertSheet(); return true; }
            if (b.dataset.ctype) { setChartType(b.dataset.ctype); closeSheets(); return true; }
            if (b.dataset.ind) { toggleInd(b.dataset.ind); return true; }
            if (b.dataset.inddel) { toggleInd(b.dataset.inddel); renderAnaActive(); return true; }
            if (b.dataset.src) { setSrc(b.dataset.src); return true; }
            if (b.dataset.tf) { savePrefs({ tf: b.dataset.tf }); sync(); updateChart(true); closeSheets(); return true; }
            if (b.dataset.tool) { setTool(S.tool === b.dataset.tool && b.dataset.tool !== 'hand' ? 'hand' : b.dataset.tool); closeDrawSheet(); return true; }
            if (b.dataset.act === 'undo') { if (S.dr.length) { S.dr.pop(); persist(); S.sig = ''; draw(); } closeDrawSheet(); return true; }
            if (b.dataset.act === 'clear') { if (S.dr.length && confirm('Hapus SEMUA gambar di ' + S.sym + '?')) { S.dr = []; persist(); S.sig = ''; draw(); } closeDrawSheet(); return true; }
            return false;
        }

        // ---- Daftar Pantau (list bersih) ----
        const WL_GROUPS = [
            { g: 'EMAS', items: [['XAUUSD', 'XAU/USD', 'Emas / Dollar A.S.', '🥇', 'emas gold'], ['XAGUSD', 'XAG/USD', 'Perak / Dollar A.S.', '🥈', 'perak silver']] },
            { g: 'SAHAM', items: [['IHSG', 'IHSG', 'Indeks Harga Saham Gabungan', '🇮🇩']] },
            { g: 'FOREX', items: [['EURUSD', 'EUR/USD', 'Euro / Dollar A.S.', '€'], ['GBPUSD', 'GBP/USD', 'Pound / Dollar A.S.', '£'], ['USDJPY', 'USD/JPY', 'Dollar A.S. / Yen Jepang', '¥'], ['AUDUSD', 'AUD/USD', 'Dolar Australia / Dollar A.S.', '$'], ['USDCAD', 'USD/CAD', 'Dollar A.S. / Dolar Kanada', '$'], ['USDCHF', 'USD/CHF', 'Dollar A.S. / Franc Swiss', '₣'], ['NZDUSD', 'NZD/USD', 'Dolar NZ / Dollar A.S.', '$'], ['EURJPY', 'EUR/JPY', 'Euro / Yen Jepang', '€'], ['GBPJPY', 'GBP/JPY', 'Pound / Yen Jepang', '£']] },
            { g: 'CRYPTO', items: [['BTC', 'BTC', 'Bitcoin', '₿'], ['ETH', 'ETH', 'Ethereum', 'Ξ'], ['SOL', 'SOL', 'Solana', '◎'], ['BNB', 'BNB', 'BNB', '◆'], ['XRP', 'XRP', 'XRP', '✕'], ['DOGE', 'DOGE', 'Dogecoin', 'Ð'], ['ADA', 'ADA', 'Cardano', '₳'], ['LINK', 'LINK', 'Chainlink', '⬡'], ['AVAX', 'AVAX', 'Avalanche', '▲'], ['LTC', 'LTC', 'Litecoin', 'Ł'], ['PAXG', 'PAXG', 'PAX Gold', '🥇', 'xau emas gold'], ['TRX', 'TRX', 'TRON', '◈']] }
        ];
        async function wlPrice(key) {
            const vs = variantSrc(key);
            if (vs) {
                try {
                    if (vs === 'ex') { const q = await exQuote(exSymbol(key)); if (q) return Object.assign({ src: 'Exness' }, q); }
                    else if (vs === 'cb') { const q = await cbQuote(cbSym(key)); if (q) return Object.assign({ src: 'Coinbase' }, q); }
                    else if (vs === 'kr') { const q = await krQuote(krSym(key)); if (q) return Object.assign({ src: 'Kraken' }, q); }
                } catch (e) {}
                return null;
            }
            const td = tdSym(key);
            if (td) {
                // v51 P0-01: Exness dulu untuk forex/emas, lalu Twelve Data.
                const exS = exSymbol(key);
                if (exS) { try { const q = await exQuote(exS); if (q) return Object.assign({ src: 'Exness' }, q); } catch (e) {} }
                try { const q = await tdQuote(td); if (q) return Object.assign({ src: 'Twelve Data' }, q); } catch (e) {}
            }
            if (isIhsg(key)) { try { const q = await yhQuote('^JKSE'); if (q) return Object.assign({ src: 'Yahoo Finance' }, q); } catch (e) {} }
            try { const t = await tick24(toBin(key)); if (t) return Object.assign({ src: 'Binance' }, t); } catch (e) {}
            return null;
        }
        function wlRowHtml(key, disp, name, ic) {
            const on = toBin(prefs.pair || 'XAUUSD') === toBin(key);
            const _c = cachedPxHtml(key);
            return '<button type="button" class="fsc-wl' + (on ? ' on' : '') + '" data-pair="' + key + '"><span class="ic">' + ic + '</span><span class="nm"><b>' + disp + '</b><span>' + name + '</span></span><span class="pr"><b data-wlp' + _c.attr + '>' + _c.px + '</b><span data-wlc>' + _c.sub + '</span></span></button>';
        }
        function renderWatchlist() {
            const list = $('#fsc-wl-list'); if (!list) return;
            const q = ($('#fsc-wl-search').value || '').toLowerCase();
            list.innerHTML = wlListHtml(q);
            fillWlPrices(list);
        }
        function openWatchlist() { renderWatchlist(); openSheet('fsc-wlsheet'); }
        // ---- Daftar Pantau samping chart (desktop) + Pencarian Simbol ----
        function wlListHtml(q) {
            return WL_GROUPS.map(gr => {
                const items = gr.items.filter(it => !q || it[0].toLowerCase().includes(q) || it[1].toLowerCase().includes(q) || it[2].toLowerCase().includes(q) || (it[4] && it[4].toLowerCase().includes(q)));
                if (!items.length) return '';
                return '<div class="fsc-grp"><h4>' + gr.g + '</h4>' + items.map(it => wlRowHtml(it[0], it[1], it[2], it[3])).join('') + '</div>';
            }).join('') || '<div class="fsc-note" style="text-align:center;padding:14px 0">Tidak ada pair yang cocok.</div>';
        }
        // v51 P0-01: isi harga satu baris watchlist/strip/search — TIDAK
        // PERNAH "…" telanjang: gagal fetch = harga terakhir dari cache +
        // umur ("terakhir 13:42"), tanpa cache sama sekali = "— feed mati".
        // Harga segar mencantumkan sumbernya di title (label jujur).
        function fillPriceEls(pEl, cEl, t, key) {
            if (!pEl) return;
            if (t && t.p) {
                pEl.textContent = fmtP(t.p); pEl.style.color = ''; pEl.style.opacity = '';
                if (t.src) pEl.title = 'Sumber: ' + t.src;
                if (cEl && t.pc) { const c = (t.p / t.pc - 1) * 100; cEl.textContent = (c >= 0 ? '+' : '') + c.toFixed(2) + '%'; cEl.style.color = c >= 0 ? '#22c55e' : '#ef4444'; }
                return;
            }
            const c = FSFeed.get(key);
            if (c) {
                pEl.textContent = fmtP(c.p); pEl.style.color = '#9ca3af';
                pEl.title = 'Harga terakhir ' + FSFeed.wib(c.at) + ' WIB — feed mati (' + (c.src || 'cache') + ')';
                if (cEl) { cEl.textContent = 'terakhir ' + FSFeed.wib(c.at).slice(0, 5); cEl.style.color = '#9ca3af'; }
                return;
            }
            pEl.textContent = '—'; pEl.style.color = ''; pEl.title = 'Feed mati — belum ada harga tersimpan';
            if (cEl) { cEl.textContent = 'feed mati'; cEl.style.color = '#9ca3af'; }
        }
        // v51 P0-01: harga awal baris = cache terakhir (bukan "…") bila ada.
        function cachedPxHtml(key) {
            const c = FSFeed.get(key);
            if (!c) return { px: '…', sub: '', attr: '' };
            return { px: fmtP(c.p), sub: 'terakhir ' + FSFeed.wib(c.at).slice(0, 5), attr: ' style="color:#9ca3af" title="Harga terakhir ' + FSFeed.wib(c.at) + ' WIB — feed mati"' };
        }
        function fillWlPrices(listEl) {
            if (!listEl) return;
            listEl.querySelectorAll('.fsc-wl').forEach(async btn => {
                const t = await wlPrice(btn.dataset.pair); if (!btn.isConnected) return;
                fillPriceEls(btn.querySelector('[data-wlp]'), btn.querySelector('[data-wlc]'), t, btn.dataset.pair);
            });
        }
        function renderWatch() {
            const list = document.getElementById('fsc-watch-list'); if (!list) return;
            const q = ((document.getElementById('fsc-watch-search') || {}).value || '').toLowerCase();
            list.innerHTML = wlListHtml(q);
            fillWlPrices(list);
        }
        // Pencarian simbol ala FS TradeView (Update 4): kategori di atas,
        // hasil terperinci (pair + sumber/broker + harga) di bawah. Hanya
        // kategori yang memang didukung (Forex/Crypto/Indices) — tanpa
        // kategori kosong.
        const SEARCH_SRC = { forex: 'Twelve Data · Exness', crypto: 'Binance', indices: 'Yahoo Finance' };
        function searchItems(cat) {
            const out = [];
            WL_GROUPS.forEach(gr => {
                const c = gr.g === 'CRYPTO' ? 'crypto' : gr.g === 'SAHAM' ? 'indices' : 'forex';
                if (cat && cat !== 'all' && c !== cat) return;
                gr.items.forEach(it => {
                    const base = it[0], kw = it[4] || '';
                    out.push({ key: base, disp: it[1], name: it[2], ic: it[3], cat: c, src: SEARCH_SRC[c], kw: kw });
                    if (c === 'crypto') {
                        if (CB_SYM[base]) out.push({ key: base + '.CB', disp: base + '/USD', name: it[2] + ' — Coinbase', ic: it[3], cat: c, src: 'Coinbase', kw: kw + ' coinbase' });
                        if (KR_SYM[base]) out.push({ key: base + '.KR', disp: base + '/USD', name: it[2] + ' — Kraken', ic: it[3], cat: c, src: 'Kraken', kw: kw + ' kraken' });
                    } else if (c === 'forex') {
                        if (EX_SYM[base]) out.push({ key: base + '.EX', disp: it[1], name: it[2] + ' — Exness', ic: it[3], cat: c, src: 'Exness', kw: kw + ' exness' });
                    }
                });
            });
            return out;
        }
        function renderSearch() {
            const list = document.getElementById('fsc-search-list'); if (!list) return;
            const tab = document.querySelector('#fsc-search-tabs .fsc-tab.on');
            const cat = tab ? tab.dataset.scat : 'all';
            const q = ((document.getElementById('fsc-search-input') || {}).value || '').toLowerCase().trim();
            const items = searchItems(cat).filter(it => !q || it.key.toLowerCase().includes(q) || it.disp.toLowerCase().includes(q) || it.name.toLowerCase().includes(q) || (it.kw && it.kw.toLowerCase().includes(q)));
            if (!items.length) { list.innerHTML = '<div class="fsc-note" style="text-align:center;padding:14px 0">' + (q ? 'Tidak ada pair "' + q + '" di sumber yang didukung.' : 'Tidak ada pair di kategori ini.') + '</div>'; return; }
            list.innerHTML = items.map(it => { const _c = cachedPxHtml(it.key); return '<button type="button" class="fsc-srow" data-pair="' + it.key + '"><span class="ic">' + it.ic + '</span><span class="nm"><b>' + it.disp + '</b><span>' + it.name + ' · <span class="fsc-src">' + it.src + '</span></span></span><span class="pr"><b data-wlp' + _c.attr + '>' + _c.px + '</b><span data-wlc>' + _c.sub + '</span></span></button>'; }).join('');
            list.querySelectorAll('.fsc-srow').forEach(async btn => {
                const t = await wlPrice(btn.dataset.pair); if (!btn.isConnected) return;
                fillPriceEls(btn.querySelector('[data-wlp]'), btn.querySelector('[data-wlc]'), t, btn.dataset.pair);
            });
        }
        function openSymbolSearch() { renderSearch(); openSheet('fsc-searchsheet'); const inp = document.getElementById('fsc-search-input'); if (inp) setTimeout(() => inp.focus(), 250); }
        function openIntervalSheet() { openSheet('fsc-intsheet'); }
        function openAnalysisSheet() { renderAnaDetail(); renderAnaActive(); openSheet('fsc-anasheet'); }
        function renderAnaActive() {
            const el = document.getElementById('fsc-ana-active'); if (!el) return;
            const active = IND_ORDER.filter(k => prefs.ind && prefs.ind[k]);
            if (!active.length) { el.innerHTML = '<div class="fsc-note">Belum ada indikator aktif. Ketuk "Indikator" di atas untuk memasang.</div>'; return; }
            el.innerHTML = '<div class="fsc-note" style="margin-bottom:4px">Indikator aktif — ✕ untuk hapus, 👁 di label chart untuk sembunyikan:</div>' + active.map(k => '<div class="fsc-arow" style="cursor:default">' + IND_LABELS[k] + (isIndHidden(k) ? ' <span style="color:#9ca3af">(tersembunyi)</span>' : '') + ' <span style="color:#9ca3af">' + indLastValue(k) + '</span><button type="button" data-inddel="' + k + '" style="background:none;border:none;color:#ef4444;font-size:14px;cursor:pointer" title="Hapus indikator">✕</button></div>').join('');
        }
        function renderAnaDetail() {
            const el = $('#fsc-ana-detail'); if (!el) return;
            if (!S.alive || !S.D.length) { el.innerHTML = '<div class="fsc-note">Buka chart dulu untuk melihat detail simbol.</div>'; return; }
            const L = S.D[S.D.length - 1];
            let chg = null; if (S.tick && S.tick.pc) chg = (S.tick.p / S.tick.pc - 1) * 100;
            el.innerHTML = '<div class="fsc-note">Pair: <b style="color:#f5c542">' + (S.disp || S.sym) + '</b><br>Sumber data: ' + (S.cb ? 'Coinbase (live, tanpa key)' : S.kr ? 'Kraken (live, tanpa key)' : S.ex ? 'Exness (live, via Worker)' : S.yh ? 'Yahoo Finance (IHSG)' : S.td ? 'Twelve Data (live, via Worker)' : (S.proxy ? 'Binance — via PAXG (proxy emas)' : 'Binance')) + '<br>Harga: <b>' + fmtP(L.close) + '</b>' + (chg === null ? '' : ' · <span style="color:' + (chg >= 0 ? '#22c55e' : '#ef4444') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '% 24j</span>') + '<br>Interval: ' + tfOf(prefs.tf)[2] + ' · Tipe: ' + prefs.chartType + '<br>Volume: ' + (S.td ? '0 — Twelve Data tidak memberi volume pada candle (Volume & VWAP tidak bermakna untuk pair ini)' : S.yh ? 'dari Yahoo Finance (volume harian)' : S.ex ? 'tick volume Exness' : S.cb ? 'live dari Coinbase' : S.kr ? 'live dari Kraken' : 'live dari Binance') + '</div>' +
                '<div class="fsc-grp"><h4>LIKUIDASI BTC — MINGGUAN (ESTIMASI)</h4><div id="fsc-ctx-btc" class="fsc-note">Memuat…</div><div class="fsc-note" style="margin-top:4px">Agregat per minggu dari 1000 order likuidasi terakhir Binance — estimasi, bukan total minggu penuh.</div></div>' +
                '<div class="fsc-grp"><h4>ZONA LIKUIDITAS — ESTIMASI</h4><div id="fsc-ctx-liq" class="fsc-note">Menghitung…</div><div class="fsc-note" style="margin-top:4px">Estimasi dari swing high/low candle yang dimuat — bukan data bursa.</div></div>';
            renderCtx();
        }
        function filterDraw() {
            const q = ($('#fsc-draw-search') ? $('#fsc-draw-search').value : '').toLowerCase();
            const tab = document.querySelector('#fsc-draw-tabs .fsc-tab.on');
            const cat = tab ? tab.dataset.dtab : 'all';
            let any = false;
            document.querySelectorAll('#fsc-sheet .fsc-grp').forEach(g => {
                let gAny = false;
                g.querySelectorAll('.fsc-b').forEach(b => { const ok = (!q || b.textContent.toLowerCase().includes(q)) && (cat === 'all' || g.dataset.dgrp === cat); b.style.display = ok ? '' : 'none'; if (ok) gAny = true; });
                g.style.display = gAny ? '' : 'none'; if (gAny) any = true;
            });
            const em = $('#fsc-draw-empty'); if (em) em.style.display = any ? 'none' : 'block';
        }

        // ---- FS TradeView: alert, replay, screenshot, tema, multi-chart, konteks ----
        function beep() { try { const Ctx = window.AudioContext || window.webkitAudioContext; const ctx = beep._c || (beep._c = new Ctx()); if (ctx.state === 'suspended') ctx.resume(); const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = 0.12; o.connect(g); g.connect(ctx.destination); o.start(); setTimeout(() => o.stop(), 350); } catch (e) {} }
        function loadAlerts() { S.alerts = lsGet('fs_alerts_v1', []); if (!Array.isArray(S.alerts)) S.alerts = []; }
        function saveAlerts() { lsSet('fs_alerts_v1', S.alerts); }
        function renderAlerts() {
            const el = document.getElementById('fsc-alert-list'); if (!el) return;
            if (!S.alerts || !S.alerts.length) { el.innerHTML = '<div class="fsc-note">Belum ada alert terpasang.</div>'; return; }
            el.innerHTML = S.alerts.map((a, i) => '<div class="fsc-arow" style="cursor:default">' + a.sym + ' ' + (a.dir >= 0 ? '▲ ≥' : '▼ ≤') + ' <b style="color:#f5c542">' + fmtP(a.price) + '</b><button type="button" data-ai="' + i + '" style="background:none;border:none;color:#ef4444;font-size:14px;cursor:pointer">✕</button></div>').join('');
        }
        function openAlertSheet() { renderAlerts(); const inp = document.getElementById('fsc-alert-price'); if (inp && S.D && S.D.length) inp.placeholder = 'Harga target… (terakhir ' + fmtP(S.D[S.D.length - 1].close) + ')'; openSheet('fsc-alertsheet'); }
        function checkAlerts(p) {
            if (!S.alerts || !S.alerts.length || !isFinite(p)) return;
            const sym = S.sym;
            S.alerts = S.alerts.filter(a => {
                if (a.sym !== sym) return true;
                const hit = a.dir >= 0 ? p >= a.price : p <= a.price;
                if (!hit) return true;
                beep();
                const msg = '🔔 Alert ' + sym + ' menyentuh ' + fmtP(a.price) + ' (harga ' + fmtP(p) + ')';
                status(msg, '#f5c542');
                try { if (window.showToast) window.showToast('Alert harga', msg, 'ok'); } catch (e) {}
                return false;
            });
            saveAlerts(); renderAlerts();
        }
        function syncReplayBtn() { const b = document.querySelector('[data-act="replay"]'); if (b) { b.classList.toggle('on', !!(S.replay && S.replay.on)); b.textContent = (S.replay && S.replay.on) ? '⏹ Replay' : '▶ Replay'; } }
        function syncReplayBar() {
            const bar = document.getElementById('fsc-replaybar'); if (!bar) return;
            const on = !!(S.replay && S.replay.on);
            bar.style.display = on ? 'flex' : 'none';
            if (!on) return;
            const lbl = document.getElementById('fsc-rp-lbl'); if (lbl) lbl.textContent = 'Replay ' + S.replay.idx + '/' + S.replay.total;
            const tg = bar.querySelector('[data-rp="toggle"]'); if (tg) tg.textContent = S.replay.playing ? '⏸' : '▶';
            const sp = bar.querySelector('[data-rp="speed"]'); if (sp) sp.textContent = S.replay.speed + '×';
        }
        // ---- Bar Replay ala OpenCharts (state machine eksplisit):
        // IDLE -> PAUSED (diam di titik pilihan) -> PLAYING (maju pelan, bisa
        // dijeda) -> STOPPED. Tidak pernah jalan sendiri: timer hanya hidup
        // saat PLAYING; saat dijeda, chart diam total dan menggambar tetap
        // bisa (bindCanvas tidak peduli replay). Titik mulai = ujung kanan
        // area yang sedang terlihat (user sudah geser chart dulu); kalau
        // tidak digeser, mulai dari 50% data. Minimal 30 candle (warmup)
        // supaya chart tidak jadi satu garis datar seperti video San (h04).
        function replayRender() {
            if (!S.replay || !S.fullD) return;
            S.D = S.fullD.slice(0, S.replay.idx);
            makeMainSeries(); applyIndicators();
            drawEntryLines(); entryTick();
            try { S.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, S.replay.idx - 89), to: S.replay.idx + 5 }); } catch (e) {}
            syncReplayBar();
        }
        function toggleReplay() {
            if (!S.alive || !S.D.length) { status('Buka chart dulu untuk Replay.', '#eab308'); return; }
            if (S.replay && S.replay.on) { stopReplay(); return; }
            S.fullD = S.D.slice();
            const total = S.fullD.length;
            let start = Math.max(30, Math.floor(total * 0.5));
            try {
                const r = S.chart.timeScale().getVisibleLogicalRange();
                if (r && isFinite(r.to) && r.to < total - 5) start = Math.max(30, Math.min(total, Math.floor(r.to)));
            } catch (e) {}
            S.replay = { on: true, playing: false, idx: start, total: total, speed: 1, startIdx: start, timer: null };
            replayRender();
            status('⏸ Replay siap di candle ' + start + '/' + total + ' — tekan ▶ untuk jalan pelan, ⏭ untuk maju 1 candle, gambar tetap bisa dipakai.', '#38bdf8');
            syncReplayBtn(); syncReplayBar();
        }
        function replayStep() {
            if (!S.replay || !S.replay.on) return;
            if (S.replay.idx >= S.replay.total) { stopReplay(); status('⏹ Replay selesai — data penuh kembali.', '#4ade80'); return; }
            S.replay.idx += 1; replayRender();
        }
        function replayPlay() {
            if (!S.replay || !S.replay.on || S.replay.playing) return;
            S.replay.playing = true; syncReplayBar(); syncReplayBtn();
            const tick = () => {
                if (!S.replay || !S.replay.on || !S.replay.playing) return;
                if (S.replay.idx >= S.replay.total) { stopReplay(); status('⏹ Replay selesai — data penuh kembali.', '#4ade80'); return; }
                S.replay.idx += 1; replayRender();
                S.replay.timer = setTimeout(tick, Math.round(1500 / S.replay.speed));
            };
            S.replay.timer = setTimeout(tick, Math.round(1500 / S.replay.speed));
        }
        function replayPause() {
            if (!S.replay) return;
            S.replay.playing = false;
            if (S.replay.timer) { clearTimeout(S.replay.timer); clearInterval(S.replay.timer); S.replay.timer = null; }
            syncReplayBar(); syncReplayBtn();
        }
        function replayRestart() {
            if (!S.replay || !S.replay.on) return;
            replayPause(); S.replay.idx = S.replay.startIdx; replayRender();
            status('⏸ Replay kembali ke candle ' + S.replay.startIdx + '/' + S.replay.total + '.', '#38bdf8');
        }
        function replaySpeed() {
            if (!S.replay) return;
            const speeds = [0.5, 1, 2, 4];
            const i = speeds.indexOf(S.replay.speed);
            S.replay.speed = speeds[(i + 1) % speeds.length];
            syncReplayBar();
            status('Kecepatan replay: ' + S.replay.speed + '× (1 candle per ' + (1500 / S.replay.speed / 1000) + ' detik).', '#38bdf8');
        }
        // Test seam (dipakai harness headless): mulai replay dari candle ke-N.
        function replayAt(n) {
            if (!S.alive || !S.D.length) return false;
            if (S.replay && S.replay.on) stopReplay(true);
            S.fullD = S.D.slice();
            const total = S.fullD.length;
            const start = Math.max(30, Math.min(total, Math.floor(n) || 0));
            S.replay = { on: true, playing: false, idx: start, total: total, speed: 1, startIdx: start, timer: null };
            replayRender(); syncReplayBtn(); syncReplayBar();
            return true;
        }
        function stopReplay(silent) {
            if (S.replay) { if (S.replay.timer) { clearTimeout(S.replay.timer); clearInterval(S.replay.timer); S.replay.timer = null; } if (S.fullD && S.fullD.length) { S.D = S.fullD; S.fullD = null; if (S.alive) { makeMainSeries(); applyIndicators(); drawEntryLines(); try { S.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, S.D.length - 90), to: S.D.length + 10 }); } catch (e) {} } } S.replay = null; }
            syncReplayBtn(); syncReplayBar();
            if (!silent) status('⏹ Replay berhenti — data penuh kembali.', '#9ca3af');
        }
        function shotPNG() {
            if (!S.alive || !S.chart) { status('Buka chart dulu untuk screenshot.', '#eab308'); return; }
            try {
                const box = S.el; const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
                const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
                g.fillStyle = prefs.theme === 'light' ? '#ffffff' : '#0b1220'; g.fillRect(0, 0, w, h);
                const lwc = box.querySelector('canvas'); if (lwc) g.drawImage(lwc, 0, 0, w, h);
                if (S.cv) g.drawImage(S.cv, 0, 0, w, h);
                const a = document.createElement('a'); a.download = 'fs-tradeview-' + (S.sym || 'chart') + '-' + (tfOf(prefs.tf)[2] || '') + '.png'; a.href = cv.toDataURL('image/png'); a.click();
                status('📷 Screenshot tersimpan.', '#4ade80');
            } catch (e) { status('Screenshot gagal: ' + (e.message || e), '#ef4444'); }
        }
        function themeColors() { return prefs.theme === 'light' ? { bg: '#ffffff', text: '#131722', grid: '#e0e3eb', border: '#e0e3eb', headBg: '#ffffff', headTx: '#131722' } : { bg: '#0b1220', text: '#9ca3af', grid: '#161e2e', border: '#1e293b', headBg: '#0b1220', headTx: '#e5e7eb' }; }
        function applyTheme() {
            if (!S.chart) return; const tc = themeColors();
            try { S.chart.applyOptions({ layout: { background: { color: tc.bg }, textColor: tc.text }, grid: { vertLines: { color: tc.grid }, horzLines: { color: tc.grid } }, rightPriceScale: { borderColor: tc.border }, timeScale: { borderColor: tc.border } }); } catch (e) {}
            try { if (S.rsiChart) S.rsiChart.applyOptions({ layout: { background: { color: tc.bg }, textColor: tc.text }, grid: { vertLines: { color: tc.grid }, horzLines: { color: tc.grid } }, rightPriceScale: { borderColor: tc.border }, timeScale: { borderColor: tc.border } }); } catch (e) {}
            try { if (S.oscChart) S.oscChart.applyOptions({ layout: { background: { color: tc.bg }, textColor: tc.text }, grid: { vertLines: { color: tc.grid }, horzLines: { color: tc.grid } }, rightPriceScale: { borderColor: tc.border } }); } catch (e) {}
            try { if (S.head) { S.head.style.background = tc.headBg; S.head.style.color = tc.headTx; } if (S.bsEl) { S.bsEl.style.background = tc.headBg; S.bsEl.style.color = tc.headTx; } if (S.fpEl) { S.fpEl.style.background = tc.bg; S.fpEl.style.color = tc.headTx; } } catch (e) {}
            try { if (S.rsiEl) S.rsiEl.style.background = tc.bg; if (S.oscEl) S.oscEl.style.background = tc.bg; } catch (e) {}
        }


        // ---- v4.1 PASANG ENTRY — SIMULASI (live + replay) -> Tab Monitor ----
        // Entry BUKAN order MT5: hanya pencatatan simulasi dari harga chart.
        // Satu chart memantau satu entry; entry pair lain tersimpan dan
        // dipulihkan saat chart pair itu dibuka. Pemantauan jeda saat chart
        // pair-nya tidak terbuka (lihat juga catatan di kartu + sheet).
        // P&L: $ bila ada pengali (FSEntry.multOf), kalau tidak: pips/poin
        // mentah (selisih harga / pip, TANPA dikali lot — bukan uang, jadi
        // tidak boleh dikarang jadi $; lot ditampilkan terpisah di kartu).
        const ENTRY_PIP = { PAXGUSDT: 0.1, BTCUSDT: 1, ETHUSDT: 0.1, SOLUSDT: 0.01, BNBUSDT: 0.1 };
        function entryPip(sym) {
            const p = ENTRY_PIP[String(sym || '').toUpperCase()];
            if (p != null) return p;
            const FE = window.FSEntry;
            return FE ? FE.pipInfo(sym).pip : 0.0001;
        }
        function entryCalc(E, price) {
            const FE = window.FSEntry;
            const mult = FE ? FE.multOf(E.sym) : null;
            if (mult != null) return { val: Math.round((price - E.entry) * E.dir * E.lots * mult * 100) / 100, unit: '$' };
            const info = FE ? FE.pipInfo(E.sym) : { pip: 0.0001, unit: 'pips' };
            return { val: Math.round((price - E.entry) * E.dir / info.pip * 100) / 100, unit: info.unit };
        }
        function entryToast(t, m, opts) { try { if (window.showToast) { window.showToast(t, m, 'ok', opts); return; } } catch (e) {} status(m, '#38bdf8'); }
        function entryPnlTxt(c) {
            if (c.unit === '$') return (c.val >= 0 ? '+$' : '-$') + Math.abs(c.val).toFixed(2);
            return (c.val >= 0 ? '+' : '') + c.val.toFixed(2) + ' ' + c.unit;
        }
        function persistEntries(removePair) {
            const FE = window.FSEntry; if (!FE) return;
            const map = FE.loadOpenEntries();
            if (S.entry) map[S.entry.pair] = S.entry;
            if (removePair) delete map[removePair];
            FE.saveOpenEntries(map);
        }
        function drawEntryLines() {
            clearEntryLines();
            const E = S.entry; if (!E || !S.chart || !S.series) return;
            if (typeof S.series.createPriceLine !== 'function') return; // chart cadangan (canvas) tidak punya price line
            const mk = (price, color, title) => { try { return S.series.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title }); } catch (e) { return null; } };
            const lines = [];
            const le = mk(E.entry, '#38bdf8', 'Entry ' + fmtP(E.entry)); if (le) lines.push(le);
            if (E.sl) { const l = mk(E.sl, '#ef4444', 'SL ' + fmtP(E.sl)); if (l) lines.push(l); }
            if (E.tp) { const l = mk(E.tp, '#22c55e', 'TP ' + fmtP(E.tp)); if (l) lines.push(l); }
            S.entryLines = lines;
        }
        function clearEntryLines() {
            if (S.series && S.entryLines && S.entryLines.length) {
                S.entryLines.forEach(l => { try { S.series.removePriceLine(l); } catch (e) {} });
            }
            S.entryLines = [];
        }
        function removeEntryCard() { if (S.entryCard) { try { S.entryCard.remove(); } catch (e) {} S.entryCard = null; } }
        function renderEntryCard() {
            const E = S.entry; if (!E) return;
            let card = S.entryCard;
            if (!card || !card.isConnected) {
                const wrap = (S.el && S.el.closest) ? S.el.closest('.fsc-wrap') : null;
                const host = wrap || (S.el && S.el.parentNode) || document.body;
                card = document.createElement('div');
                card.className = 'fsc-entry-card';
                card.innerHTML = '<b class="fsc-en-t"></b><span class="fsc-en-pnl"></span><span class="fsc-en-px"></span><div style="display:flex;gap:6px"><input type="number" class="fsc-en-in fsc-en-sl" placeholder="SL (opsional)" step="any" style="min-height:34px;padding:6px 8px;font-size:12px"><input type="number" class="fsc-en-in fsc-en-tp" placeholder="TP (opsional)" step="any" style="min-height:34px;padding:6px 8px;font-size:12px"></div><button type="button" data-en-save style="background:#0b2a4a;border-color:#0284c7;color:#7dd3fc">Simpan SL/TP</button><button type="button" data-entry-close>Tutup Manual</button><span class="fsc-en-note">Simulasi pencatatan, bukan order MT5. Entry hanya dipantau saat chart pair ini terbuka.</span>';
                card.addEventListener('click', ev => { if (ev.target.closest('[data-entry-close]')) closeEntryManual(); if (ev.target.closest('[data-en-save]')) saveEntryRisk(); });
                host.appendChild(card);
                S.entryCard = card;
            }
            const t = card.querySelector('.fsc-en-t');
            if (t) t.textContent = (E.dir > 0 ? '📈 BUY ' : '📉 SELL ') + E.pair + ' · ' + E.lots + ' lot · ' + E.mode;
            const slIn = card.querySelector('.fsc-en-sl'), tpIn = card.querySelector('.fsc-en-tp');
            if (slIn && document.activeElement !== slIn) slIn.value = E.sl ? String(E.sl) : '';
            if (tpIn && document.activeElement !== tpIn) tpIn.value = E.tp ? String(E.tp) : '';
            updateEntryCard(S.D && S.D.length ? S.D[S.D.length - 1].close : E.entry);
        }
        function updateEntryCard(price) {
            const E = S.entry, card = S.entryCard;
            if (!E || !card || !card.isConnected || price == null) return;
            const c = entryCalc(E, price);
            const pnlEl = card.querySelector('.fsc-en-pnl'), pxEl = card.querySelector('.fsc-en-px');
            if (pnlEl) { pnlEl.textContent = entryPnlTxt(c); pnlEl.style.color = c.val > 0 ? '#22c55e' : c.val < 0 ? '#ef4444' : '#9ca3af'; }
            if (pxEl) pxEl.textContent = 'Harga: ' + fmtP(price) + ' · Entry: ' + fmtP(E.entry);
        }
        function showEntryForm(dir) {
            if (window.__fsGuest) { entryToast('Login dengan Google untuk menyimpan', 'Mode tamu hanya baca-saja — entry tidak bisa dipasang tanpa login.'); return; }
            if (!S.alive || !S.D.length) { entryToast('Buka chart dulu', 'Pilih pair lalu pasang entry.'); return; }
            if (S.entry) { entryToast('Tutup dulu entry yang terbuka', 'Satu chart hanya memantau satu entry.'); return; }
            const form = document.getElementById('fsc-en-form'); if (!form) return;
            const last = S.D[S.D.length - 1];
            S.entryDir = dir;
            const pe = document.getElementById('fsc-en-price'); if (pe) pe.value = String(last.close);
            const sl = document.getElementById('fsc-en-sl'); if (sl) sl.value = '';
            const tp = document.getElementById('fsc-en-tp'); if (tp) tp.value = '';
            const lt = document.getElementById('fsc-en-lot'); if (lt && !lt.value) lt.value = '0.01';
            const nt = document.getElementById('fsc-en-note'); if (nt) nt.value = '';
            const cf = document.getElementById('fsc-en-confirm'); if (cf) cf.textContent = '✓ Konfirmasi ' + (dir > 0 ? 'BUY' : 'SELL');
            form.style.display = 'block';
        }
        function hideEntryForm() { const f = document.getElementById('fsc-en-form'); if (f) f.style.display = 'none'; }
        // v4.6: inti pasang entry — dipakai form "Pasang Entry" DAN tombol
        // BUY/SELL instan. SL/TP boleh 0 (diisi belakangan dari kartu entry).
        function placeEntry(dir, entry, sl, tp, lots, note) {
            if (window.__fsGuest) { entryToast('Login dengan Google untuk menyimpan', 'Mode tamu hanya baca-saja — entry tidak bisa dipasang tanpa login.'); return null; }
            const FE = window.FSEntry;
            if (!FE) { entryToast('Monitor tidak tersedia', 'Coba muat ulang halaman.'); return null; }
            if (!S.alive || !S.D.length) { entryToast('Buka chart dulu', 'Pilih pair lalu pasang entry.'); return null; }
            if (S.entry) { entryToast('Tutup dulu entry yang terbuka', 'Satu chart hanya memantau satu entry.'); return null; }
            if (!(entry > 0)) { entryToast('Harga entry tidak valid', 'Buka chart dulu lalu tekan Pasang Entry lagi.'); return null; }
            if (!(lots > 0)) { entryToast('Lot harus lebih dari 0', 'Isi lot, contoh 0.01.'); return null; }
            sl = (isFinite(sl) && sl > 0) ? sl : 0; tp = (isFinite(tp) && tp > 0) ? tp : 0;
            if (dir > 0) {
                if (sl && sl >= entry) { entryToast('SL tidak valid', 'Untuk BUY, SL harus di bawah harga entry.'); return null; }
                if (tp && tp <= entry) { entryToast('TP tidak valid', 'Untuk BUY, TP harus di atas harga entry.'); return null; }
            } else {
                if (sl && sl <= entry) { entryToast('SL tidak valid', 'Untuk SELL, SL harus di atas harga entry.'); return null; }
                if (tp && tp >= entry) { entryToast('TP tidak valid', 'Untuk SELL, TP harus di bawah harga entry.'); return null; }
            }
            const last = S.D[S.D.length - 1];
            const E = { id: 'e' + Date.now(), dir, pair: FE.pairOf(S.sym), sym: S.sym, entry, sl, tp, lots, note: (note || '').trim(), mode: (S.replay && S.replay.on) ? 'Backtest' : 'Live', openedAt: FE.candleDT(last.time), entryTime: last.time };
            S.entry = E;
            drawEntryLines(); renderEntryCard(); persistEntries();
            return E;
        }
        function saveEntryRisk() {
            const E = S.entry, card = S.entryCard; if (!E || !card) return;
            const slV = parseFloat((card.querySelector('.fsc-en-sl') || {}).value);
            const tpV = parseFloat((card.querySelector('.fsc-en-tp') || {}).value);
            const sl = (isFinite(slV) && slV > 0) ? slV : 0, tp = (isFinite(tpV) && tpV > 0) ? tpV : 0;
            if (E.dir > 0) {
                if (sl && sl >= E.entry) { entryToast('SL tidak valid', 'Untuk BUY, SL harus di bawah harga entry.'); return; }
                if (tp && tp <= E.entry) { entryToast('TP tidak valid', 'Untuk BUY, TP harus di atas harga entry.'); return; }
            } else {
                if (sl && sl <= E.entry) { entryToast('SL tidak valid', 'Untuk SELL, SL harus di atas harga entry.'); return; }
                if (tp && tp >= E.entry) { entryToast('TP tidak valid', 'Untuk SELL, TP harus di bawah harga entry.'); return; }
            }
            E.sl = sl; E.tp = tp; drawEntryLines(); persistEntries();
            entryToast('SL/TP disimpan', (sl ? 'SL ' + fmtP(sl) : 'SL —') + ' · ' + (tp ? 'TP ' + fmtP(tp) : 'TP —'));
        }
        function confirmEntry() {
            const dir = S.entryDir || 1;
            const entry = parseFloat((document.getElementById('fsc-en-price') || {}).value);
            const slV = parseFloat((document.getElementById('fsc-en-sl') || {}).value);
            const tpV = parseFloat((document.getElementById('fsc-en-tp') || {}).value);
            const lots = parseFloat((document.getElementById('fsc-en-lot') || {}).value);
            const note = ((document.getElementById('fsc-en-note') || {}).value || '').trim();
            const E = placeEntry(dir, entry, slV, tpV, lots, note);
            if (!E) return;
            hideEntryForm();
            entryToast('Entry ' + (dir > 0 ? 'BUY' : 'SELL') + ' ' + E.pair + ' tercatat', 'Entry @ ' + fmtP(E.entry) + ' · ' + E.lots + ' lot (' + E.mode + ') — dipantau di chart ini, tercatat ke Monitor saat ditutup.', { onUndo: () => cancelEntry(E) });
        }
        function closeEntryManual() {
            if (!S.entry) { entryToast('Tidak ada entry terbuka', 'Pasang entry dulu dari sheet ⋯.'); return Promise.resolve(null); }
            const last = S.D && S.D.length ? S.D[S.D.length - 1].close : S.entry.entry;
            return closeEntry(last, 'Manual');
        }
        function closeEntry(price, why) {
            const E = S.entry; if (!E) return Promise.resolve(null);
            const FE = window.FSEntry;
            const calc = entryCalc(E, price);
            const pnl = calc.val, unit = calc.unit;
            const res = FE ? FE.resOf(why, pnl) : (why === 'TP' ? 'TP' : why === 'SL' ? 'SL' : (pnl > 0 ? 'TP' : pnl < 0 ? 'SL' : 'BE'));
            const last = S.D && S.D.length ? S.D[S.D.length - 1] : null;
            const dt = FE ? FE.candleDT(last ? last.time : Math.floor(Date.now() / 1000)) : { date: '', time: '' };
            const pip = entryPip(E.sym);
            const tpP = E.tp ? Math.round(Math.abs(E.tp - E.entry) / pip) : 0;
            const slP = E.sl ? Math.round(Math.abs(E.sl - E.entry) / pip) : 0;
            const rec = { date: dt.date, time: dt.time, pair: E.pair, session: FE ? FE.sessionOf(dt.date, dt.time) : 'N/A', poi: [], entry_style: E.mode, reason: (E.mode === 'Backtest' ? 'Backtest ' : 'Live ') + (E.dir > 0 ? 'BUY' : 'SELL') + ' ' + E.lots + ' lot' + (E.note ? ' — ' + E.note : ''), rr: (E.tp && E.sl) ? (tpP + '/' + slP) : '-', pnl: pnl, res: res, margin: 0, bef: '', aft: '' };
            if (unit !== '$') rec.pnlUnit = unit;
            const pair = E.pair;
            S.entry = null; clearEntryLines(); removeEntryCard(); persistEntries(pair);
            const pnlTxt = entryPnlTxt(calc);
            if (!FE) { entryToast('Entry ditutup ' + res + ' ' + pnlTxt, 'Monitor tidak tersedia.'); return Promise.resolve({ queued: false, rec }); }
            return FE.pushTrade(rec).then(r => {
                const queued = !!(r && r.queued);
                entryToast('Entry ditutup ' + res + ' ' + pnlTxt, (r && r.guest) ? 'Mode tamu: tidak tercatat — login dengan Google untuk menyimpan.' : queued ? 'Antre — akan dikirim ke Monitor saat login.' : 'Tercatat di Tab Monitor.');
                return { queued, rec };
            }).catch(() => { entryToast('Entry ditutup ' + res + ' ' + pnlTxt, 'Antre — akan dikirim ke Monitor saat login.'); return { queued: true, rec }; });
        }
        // Cek TP/SL entry terbuka pada candle terakhir S.D. Guard dobel-tutup:
        // closeEntry meng-nol-kan S.entry, dan tiap cabang return langsung.
        // Close candle selalu dicek; high/low hanya untuk candle SESUDAH
        // candle saat entry dipasang (low/high candle pemasangan sudah terjadi
        // sebelum entry ada — kalau ikut dicek, entry langsung kena SL/TP
        // palsu). Di replay, candle sebelum entryTime dilewati total.
        function entryTick() {
            const E = S.entry; if (!E || !S.D.length) return;
            const c = S.D[S.D.length - 1]; if (!c) return;
            updateEntryCard(c.close);
            if (S.replay && S.replay.on && c.time < E.entryTime) return;
            if (E.dir > 0) {
                if (E.sl && c.close <= E.sl) return closeEntry(E.sl, 'SL');
                if (E.tp && c.close >= E.tp) return closeEntry(E.tp, 'TP');
                if (c.time > E.entryTime) {
                    if (E.sl && c.low <= E.sl) return closeEntry(E.sl, 'SL');
                    if (E.tp && c.high >= E.tp) return closeEntry(E.tp, 'TP');
                }
            } else {
                if (E.sl && c.close >= E.sl) return closeEntry(E.sl, 'SL');
                if (E.tp && c.close <= E.tp) return closeEntry(E.tp, 'TP');
                if (c.time > E.entryTime) {
                    if (E.sl && c.high >= E.sl) return closeEntry(E.sl, 'SL');
                    if (E.tp && c.low <= E.tp) return closeEntry(E.tp, 'TP');
                }
            }
        }
        function restoreEntry() {
            const FE = window.FSEntry; if (!FE || !S.alive || S.entry) return;
            const map = FE.loadOpenEntries();
            const pair = FE.pairOf(S.sym);
            const E = map && map[pair];
            if (!E || E.pair !== pair) return;
            S.entry = E;
            drawEntryLines(); renderEntryCard();
            status('Entry ' + (E.dir > 0 ? 'BUY' : 'SELL') + ' ' + E.pair + ' dipulihkan — pemantauan dilanjutkan di chart ini.', '#38bdf8');
        }
        function entryState() {
            const E = S.entry; if (!E) return null;
            const last = S.D && S.D.length ? S.D[S.D.length - 1].close : null;
            const c = last == null ? null : entryCalc(E, last);
            return { dir: E.dir, pair: E.pair, entry: E.entry, sl: E.sl, tp: E.tp, lots: E.lots, mode: E.mode, floating: c ? c.val : null, floatingUnit: c ? c.unit : null };
        }
        function entries() { return S.entry ? [Object.assign({}, S.entry)] : []; }

        // ---- sumber data + panel Jual/Beli (v3) ----
        function setSrc(s) {
            if (['td', 'ex', 'bin', 'cb', 'kr'].indexOf(s) < 0) s = 'td';
            prefs.src = s; savePrefs({}); sync();
            // updateChart() membaca #chart-pair; samakan dulu dengan simbol
            // chart yang sedang tampil (S.disp) supaya ganti sumber tidak
            // membuka ulang pair lama yang tersimpan di input.
            const inp = document.getElementById('chart-pair');
            if (inp && prefs.pair) inp.value = prefs.pair;
            updateChart(true);
        }
        function toastHonest(t, m) { try { if (window.showToast) { window.showToast(t, m, 'warn'); return; } } catch (e) {} status(m, '#eab308'); }
        async function copyText(t) {
            window.__fsLastCopied = t;
            try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
            try { const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); return true; } catch (e) { return false; }
        }
        // Panel Jual/Beli di bawah header: SIMULASI PENCATATAN — tombol
        // memasang entry simulasi (BUKAN order MT5). Bid/ask dari sumber
        // aktif (TD quote / Exness / Binance bookTicker).
        async function refreshBS() {
            // v4: panel Jual/Beli ada dua (di box chart + di sheet ⋯) — panel
            // di box disembunyikan di mode chart penuh, panel di sheet yang
            // tampil. Perbarui SEMUA elemen .fsc-bs-* di dokumen.
            if (!S.alive) return;
            let bid = null, ask = null;
            if (S.tick && (S.tick.bid != null || S.tick.ask != null)) { bid = S.tick.bid; ask = S.tick.ask; }
            if ((bid == null || ask == null) && !S.td && !S.yh && !S.ex && !S.cb && !S.kr && S.sym) { try { const b = await bookTicker(S.sym); if (b) { bid = b.bid; ask = b.ask; } } catch (e) {} }
            const last = S.D && S.D.length ? S.D[S.D.length - 1].close : (S.tick ? S.tick.p : null);
            if (bid == null) bid = last; if (ask == null) ask = last;
            const bidTxt = bid != null ? fmtP(bid) : '—';
            const askTxt = ask != null ? fmtP(ask) : '—';
            const sp = (bid != null && ask != null) ? ask - bid : null;
            const sprTxt = (sp != null && sp > 0) ? (sp >= 100 ? sp.toFixed(1) : sp >= 1 ? sp.toFixed(2) : sp >= 0.01 ? sp.toFixed(4) : sp.toFixed(5)) : '—';
            document.querySelectorAll('.fsc-bs-bid').forEach(e => { e.textContent = bidTxt; });
            document.querySelectorAll('.fsc-bs-ask').forEach(e => { e.textContent = askTxt; });
            document.querySelectorAll('.fsc-bs-spr').forEach(e => { e.textContent = sprTxt; });
        }
        // v4.6-anim: batalkan entry yang BARU dipasang (undo toast). Entry belum
        // tercatat ke Monitor (trade baru tercatat saat ditutup), jadi batal =
        // hapus kartu + garis entry + simpanan lokal, tanpa menyentuh trade lama.
        function cancelEntry(E) {
            if (!E || !S.entry || S.entry.id !== E.id) return;
            const _p = E.pair;
            S.entry = null; clearEntryLines(); removeEntryCard(); persistEntries(_p);
            entryToast('Entry dibatalkan', 'Entry ' + _p + ' dibatalkan sebelum tercatat ke Monitor.');
        }
        async function tradeInfo(side) {
            // v4.6: ketuk BUY/SELL = LANGSUNG pasang entry simulasi di harga
            // saat itu (tanpa dialog SL/TP/lot). SL/TP bisa diisi belakangan
            // dari kartu entry. SATU toast saja (auto-hilang 3 detik);
            // TIDAK ADA banner status yang menempel.
            const last = S.D && S.D.length ? S.D[S.D.length - 1].close : (S.tick ? S.tick.p : null);
            const price = side === 'buy' ? (S.tick && S.tick.ask != null ? S.tick.ask : last) : (S.tick && S.tick.bid != null ? S.tick.bid : last);
            if (price == null) { status('Belum ada harga untuk entry.', '#eab308'); return; }
            const dir = side === 'buy' ? 1 : -1;
            const E = placeEntry(dir, price, 0, 0, 0.01, '');
            if (!E) return;
            entryToast((dir > 0 ? 'BUY ' : 'SELL ') + E.pair + ' @ ' + fmtP(price) + ' tercatat di Jurnal', 'Simulasi pencatatan, bukan order MT5 · SL/TP bisa diisi dari kartu entry.', { onUndo: () => cancelEntry(E) });
        }
        function toggleTheme() { prefs.theme = prefs.theme === 'light' ? 'dark' : 'light'; savePrefs({}); applyTheme(); sync(); }
        function setLayout(n) {
            prefs.layout = [1, 2, 4].indexOf(n) >= 0 ? n : 1; savePrefs({}); sync();
            renderMulti();
        }
        // ---- Multi-chart v4b: layout N = N chart TOTAL (chart utama +
        // N-1 panel tambahan, BUKAN duplikat chart utama). 2 = berdampingan
        // kiri-kanan, 4 = grid 2x2 (pola workspace TradeCanvas). Panel
        // tambahan TIDAK PERNAH duplikat pair utama dan dibuat hanya setelah
        // datanya berhasil diambil — panel kosong tidak pernah tampil.
        async function renderMulti() {
            const m = document.getElementById('fsc-multi'); if (!m) return;
            const area = document.getElementById('fsc-chartarea');
            const layout = prefs.layout || 1;
            if (area) { area.classList.toggle('fsc-l2', layout === 2); area.classList.toggle('fsc-l4', layout === 4); }
            if (layout === 1) {
                m.style.display = 'none'; m.classList.remove('open');
                S.multi.forEach(mp => { try { if (mp.chart) mp.chart.remove(); } catch (e) {} if (mp.el) mp.el.remove(); });
                S.multi = [];
                clearInterval(S.multiPoll); S.multiPoll = null;
                return;
            }
            m.style.display = ''; m.classList.add('open');
            // Pair tambahan: urutan prioritas, lewati pair utama (dedup
            // berdasarkan simbol Binance — BTCUSDT vs BTC itu SATU simbol).
            const want = ['BTC', 'ETH', 'EURUSD', 'XAUUSD', 'SOL', 'GBPUSD', 'XRP'];
            const pairs = [];
            want.forEach(p => { if (pairs.length >= layout - 1) return; if (toBin(p) === toBin(prefs.pair || 'XAUUSD')) return; if (!pairs.some(x => toBin(x) === toBin(p))) pairs.push(p); });
            S.multi = S.multi.filter(mp => { if (pairs.indexOf(mp.pair) < 0) { try { if (mp.chart) mp.chart.remove(); } catch (e) {} if (mp.el) mp.el.remove(); return false; } return true; });
            for (const pair of pairs) {
                const key = pair + '|' + prefs.tf;
                let mp = S.multi.find(x => x.key === key);
                if (!mp) {
                    // v4: ambil data DULU, baru buat panel — panel tidak pernah
                    // tampil kosong; kalau fetch gagal, panel berisi pesan jujur.
                    const td = tdSym(pair); let data = null, errMsg = '';
                    try {
                        if (td) { try { data = await tdKlines(td, prefs.tf); } catch (e) { data = await kl(toBin(pair), tfOf(prefs.tf)[1], '&limit=500'); } }
                        else data = await kl(toBin(pair), tfOf(prefs.tf)[1], '&limit=500');
                    } catch (e) { errMsg = e.message || 'gagal muat'; }
                    const pane = document.createElement('div'); pane.className = 'fsc-mp';
                    pane.innerHTML = '<div class="fsc-mp-h"><span>' + pair + ' · ' + tfOf(prefs.tf)[2] + '</span><button type="button">Fokus</button></div><div class="fsc-mp-c"></div>';
                    pane.querySelector('button').addEventListener('click', () => { pickPair(pair); });
                    m.appendChild(pane);
                    mp = { key, pair, el: pane, chart: null, series: null, D: [], td: td || null, sym: toBin(pair) };
                    S.multi.push(mp);
                    if (!data || !data.length) { const cc = pane.querySelector('.fsc-mp-c'); if (cc) cc.innerHTML = '<div style="padding:14px;color:#9ca3af;font-size:12px">⚠️ ' + pair + ': ' + (errMsg || 'tidak ada data') + '</div>'; continue; }
                    if (!mp.el.isConnected) { try { if (mp.chart) mp.chart.remove(); } catch (e) {} S.multi = S.multi.filter(x => x !== mp); continue; }
                    mp.D = data;
                    const cel = pane.querySelector('.fsc-mp-c');
                    mp.chart = LightweightCharts.createChart(cel, { width: cel.clientWidth || 300, height: cel.clientHeight || 200, layout: { background: { color: '#0b1220' }, textColor: '#9ca3af' }, grid: { vertLines: { color: '#161e2e' }, horzLines: { color: '#161e2e' } }, rightPriceScale: { borderColor: '#1e293b' }, timeScale: { borderColor: '#1e293b', timeVisible: true } });
                    mp.series = mp.chart.addCandlestickSeries({ upColor: '#26a69a', downColor: '#ef5350', wickUpColor: '#26a69a', wickDownColor: '#ef5350', borderVisible: false, lastValueVisible: true });
                    mp.series.setData(data);
                    const ma = mp.chart.addLineSeries({ color: '#f5c542', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
                    ma.setData(smaDataFor(data, 20));
                    try { mp.chart.timeScale().setVisibleLogicalRange({ from: data.length - 90, to: data.length + 10 }); } catch (e) {}
                }
            }
            try { const r = S.chart ? S.chart.timeScale().getVisibleLogicalRange() : null; if (r) S.multi.forEach(mp => { try { if (mp.chart) mp.chart.timeScale().setVisibleLogicalRange(r); } catch (e) {} }); } catch (e) {}
            clearInterval(S.multiPoll);
            S.multiPoll = setInterval(multiPollTick, 30000);
            fitChart();
        }
        async function multiPollTick() {
            if (!S.multi.length || !S.alive) return;
            for (const mp of S.multi) {
                try {
                    if (mp.td) { const q = await tdQuote(mp.td); if (!q || !q.p || !mp.D.length) continue; const c = mergeQuote(mp.D, q, isCryptoSym(mp.td)); if (c && mp.series) mp.series.update(c); }
                    else { const arr = await kl(mp.sym, tfOf(prefs.tf)[1], '&limit=2'); arr.forEach(c => { const L = mp.D[mp.D.length - 1]; if (L && c.time < L.time) return; /* v4.2-b3: lewati candle lama — update() candle lebih tua melempar 'Cannot update oldest data' dan membunuh tick panel (sama seperti poll utama) */ if (L && L.time === c.time) mp.D[mp.D.length - 1] = c; else if (!L || c.time > L.time) mp.D.push(c); if (mp.series) { try { mp.series.update(c); } catch (e2) {} } }); }
                } catch (e) {}
            }
        }
        function swingLevels() {
            const D = S.D || []; if (D.length < 30) return [];
            const out = []; const last = D[D.length - 1].close;
            const highs = [], lows = [];
            for (let i = 5; i < D.length - 5; i++) { let h = true, l = true; for (let j = 1; j <= 5; j++) { if (D[i].high < D[i - j].high || D[i].high < D[i + j].high) h = false; if (D[i].low > D[i - j].low || D[i].low > D[i + j].low) l = false; } if (h) highs.push(D[i].high); if (l) lows.push(D[i].low); }
            highs.filter(h => h > last).sort((a, b) => a - b).slice(0, 2).forEach(h => out.push({ label: 'Likuiditas atas (estimasi)', price: h, note: 'swing high — stop buy di atas sini' }));
            lows.filter(l => l < last).sort((a, b) => b - a).slice(0, 2).forEach(l => out.push({ label: 'Likuiditas bawah (estimasi)', price: l, note: 'swing low — stop sell di bawah sini' }));
            return out;
        }
        async function renderCtx() {
            const btcEl = document.getElementById('fsc-ctx-btc'), liqEl = document.getElementById('fsc-ctx-liq');
            if (!btcEl && !liqEl) return;
            if (liqEl) {
                const lv = swingLevels();
                liqEl.innerHTML = lv.length ? lv.map(l => '<div>• ' + l.label + ' <b style="color:#f5c542">' + fmtP(l.price) + '</b> <span style="color:#9ca3af">(' + l.note + ')</span></div>').join('') : '<div>Tidak cukup candle untuk menghitung zona.</div>';
            }
            if (btcEl) {
                if (Date.now() - (S.liqAt || 0) < 300000 && S.liqCache) { btcEl.innerHTML = S.liqCache; return; }
                btcEl.innerHTML = '<div>Memuat data likuidasi Binance…</div>';
                try {
                    const r = await fetch('https://fapi.binance.com/fapi/v1/allForceOrders?symbol=BTCUSDT&limit=1000');
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    const arr = await r.json();
                    const byWeek = {};
                    arr.forEach(o => { const dt = new Date(o.time); const day = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - day); const wk = dt.toISOString().slice(0, 10); byWeek[wk] = (byWeek[wk] || 0) + (+o.origQty || 0) * (+o.price || 0); });
                    const weeks = Object.keys(byWeek).sort().slice(-2);
                    const html = weeks.length ? weeks.map(w => { const v = byWeek[w]; return '<div>• Minggu mulai ' + w + ': <b style="color:#ef5350">≈ $' + (v >= 1e9 ? (v / 1e9).toFixed(2) + ' Miliar' : (v / 1e6).toFixed(1) + ' Juta') + '</b> likuidasi (dari 1000 order terakhir)</div>'; }).join('') : '<div>Belum ada data likuidasi.</div>';
                    S.liqCache = html; S.liqAt = Date.now(); btcEl.innerHTML = html;
                } catch (e) { btcEl.innerHTML = '<div>Data likuidasi tidak bisa dimuat (' + (e.message || 'gagal') + ').</div>'; }
            }
        }

        // ---- toolbar ----
        function buildBar() {
            const tv = document.getElementById('tv_v60'); if (!tv || $('#fsc-bar')) return;
            const st = document.createElement('style');
            st.textContent = '#fsc-bar{position:relative;background:#0b1220;border-bottom:1px solid #1e293b;padding:6px 8px;display:flex;flex-direction:column;gap:6px}#fsc-bar .row{display:flex;flex-wrap:nowrap;gap:8px;align-items:center;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;-webkit-mask-image:linear-gradient(to right,#000 90%,transparent 100%);mask-image:linear-gradient(to right,#000 90%,transparent 100%);padding-right:16px}#fsc-bar .row::-webkit-scrollbar{display:none}#fsc-bar .row:last-child{flex-wrap:wrap;overflow:visible;-webkit-mask-image:none;mask-image:none;padding-right:0}.fsc-b{background:#111827;border:1px solid #1e293b;color:#9ca3af;border-radius:8px;padding:6px 10px;font-size:12px;min-height:40px;flex:none;box-sizing:border-box;white-space:nowrap;font-family:Poppins,sans-serif;cursor:pointer}.fsc-b.on{background:rgba(56,189,248,.15);border-color:rgba(56,189,248,.6);color:#38bdf8}.fsc-b.gold.on{background:rgba(212,175,55,.18);border-color:#d4af37;color:#f5c542}.fsc-b.ico{padding:4px 7px;font-size:13px;line-height:1}#fsc-bar .sep{flex:none;width:1px;height:20px;background:#1e293b}#fsc-cd{display:flex;align-items:center;gap:5px;flex:none;background:#111827;border:1px solid #1e293b;border-radius:8px;padding:6px 10px;font-size:12px;min-height:40px;box-sizing:border-box;color:#9ca3af;font-family:Poppins,sans-serif;white-space:nowrap}#fsc-cd b{color:#f5c542;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.5px}#fsc-cd .fsc-cd-ic{font-size:12px;line-height:1}.fsc-pop{position:fixed;top:0;left:0;z-index:95;display:none;min-width:160px;background:#111827;border:1px solid #1e293b;border-radius:14px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.5)}.fsc-pop.open{display:block}.fsc-pop .fsc-b{display:flex;width:100%;justify-content:space-between;align-items:center;margin:2px 0}.fsc-pop .fsc-b .ck{visibility:hidden;color:#38bdf8}.fsc-pop .fsc-b.on .ck{visibility:visible}.fsc-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:96;display:none}.fsc-backdrop.open{display:block}.fsc-sheet{position:fixed;left:0;right:0;bottom:0;z-index:97;background:#0b1220;border-top:1px solid #1e293b;border-radius:14px 14px 0 0;padding:8px 12px calc(14px + env(safe-area-inset-bottom,0px));max-height:50vh;overflow-y:auto;transform:translateY(105%);transition:transform .22s ease;box-shadow:0 -8px 30px rgba(0,0,0,.5);box-sizing:border-box}.fsc-sheet.open{transform:none}.fsc-sheet .grab{width:40px;height:4px;border-radius:2px;background:#1e293b;margin:2px auto 8px}.fsc-sheet h3{margin:0;font-size:20px;font-weight:900;text-transform:uppercase;letter-spacing:1px;color:#fff;font-family:Orbitron,sans-serif;display:flex;justify-content:space-between;align-items:center}.fsc-sheet h3 button{background:none;border:none;color:#9ca3af;font-size:18px;cursor:pointer;padding:4px 8px;min-width:40px;min-height:40px;display:inline-flex;align-items:center;justify-content:center}.fsc-grp{margin-top:12px}.fsc-grp h4{margin:0 0 6px;font-size:11px;letter-spacing:1px;color:#9ca3af;font-weight:600;font-family:Poppins,sans-serif}.fsc-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.fsc-grid .fsc-b{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:52px;padding:6px 4px;font-size:12px;line-height:1.25;text-align:center;white-space:normal}.fsc-grid .fsc-b .ti{font-size:17px;line-height:1}.fsc-grid input[type=color]{width:100%;min-height:52px;border:1px solid #1e293b;background:#111827;border-radius:8px;padding:4px;box-sizing:border-box}#fsc-status{font-size:12px}#fsc-hint{font-size:12px;color:#38bdf8}@media (max-width:768px){#fsc-bar{padding:6px 8px;gap:5px}#chart-tab.fsc-full #fsc-topbar{gap:8px;padding:calc(8px + env(safe-area-inset-top,0px)) 8px 8px}#fsc-back-journal .fsc-back-txt{display:none}#fsc-back-journal{padding:6px 10px}#fsc-top-sym{gap:6px}#fsc-top-chg{display:none}}.fsc-icbtn{min-height:40px;font-size:14px;padding:4px 12px}#fsc-bar .icrow{overflow-x:visible;-webkit-mask-image:none;mask-image:none;padding-right:0}.fsc-search{width:100%;box-sizing:border-box;background:#0a0e14;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px 10px;font-size:12px;margin:8px 0 4px;font-family:Poppins,sans-serif}.fsc-tabs{display:flex;gap:6px;margin:6px 0;overflow-x:auto;scrollbar-width:none}.fsc-tabs::-webkit-scrollbar{display:none}.fsc-tab{flex:none;background:#111827;border:1px solid #1e293b;color:#9ca3af;border-radius:16px;padding:5px 10px;font-size:12px;cursor:pointer;font-family:Poppins,sans-serif;white-space:nowrap}.fsc-tab.on{background:rgba(56,189,248,.15);border-color:rgba(56,189,248,.6);color:#38bdf8}.fsc-wl{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;background:none;border:none;border-bottom:1px solid #1e293b;color:#e5e7eb;cursor:pointer;text-align:left;font-family:Poppins,sans-serif}.fsc-wl .ic{flex:none;width:34px;height:34px;border-radius:50%;background:#111827;border:1px solid #1e293b;display:flex;align-items:center;justify-content:center;font-size:16px}.fsc-wl .nm{flex:1;min-width:0}.fsc-wl .nm b{display:block;font-size:12px;color:#f5c542}.fsc-wl .nm span{font-size:12px;color:#9ca3af}.fsc-wl .pr{text-align:right;flex:none}.fsc-wl .pr b{display:block;font-size:12px}.fsc-wl .pr span{font-size:12px}.fsc-wl.on .nm b{color:#38bdf8}.fsc-arow{display:flex;justify-content:space-between;align-items:center;width:100%;background:#111827;border:1px solid #1e293b;color:#e5e7eb;border-radius:8px;padding:10px 12px;font-size:12px;cursor:pointer;margin:4px 0;font-family:Poppins,sans-serif}.fsc-arow span{color:#9ca3af;font-size:11px}.fsc-aint{display:flex;gap:6px;margin:4px 0}.fsc-aint .fsc-b{flex:1;justify-content:center}.fsc-note{font-size:12px;color:#9ca3af;line-height:1.5}#fsc-multi{display:none}#fsc-multi.open{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#1e293b}#fsc-chartarea.fsc-l2 #fsc-multi.open,#fsc-chartarea.fsc-l4 #fsc-multi.open{display:contents}#fsc-multi .fsc-mp{background:#0b1220;min-height:0;min-width:0;display:flex;flex-direction:column}#fsc-multi .fsc-mp-h{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;font-size:12px;color:#e5e7eb;border-bottom:1px solid #1e293b;font-family:Poppins,sans-serif}#fsc-multi .fsc-mp-h button{background:#111827;border:1px solid #1e293b;color:#f5c542;border-radius:6px;padding:3px 8px;font-size:12px;cursor:pointer;font-family:Poppins,sans-serif}#fsc-multi .fsc-mp-c{flex:1;position:relative;min-height:0;min-width:0;overflow:hidden}#tv_v60{position:relative;overflow:hidden;box-sizing:border-box}#tv_v60 .fsc-wrap{overflow:hidden;box-sizing:border-box}#tv_v60 .fsc-chart{overflow:hidden}#fsc-topbar,#fsc-strip{display:none}.fsc-dtools{display:none}#chart-tab.fsc-full.active{position:fixed;top:0;left:0;right:0;bottom:0;z-index:60;display:flex;flex-direction:column;overflow:hidden !important;background:#050a14;padding:0;height:auto !important}@media (max-width:768px){#chart-tab.fsc-full.active{bottom:env(safe-area-inset-bottom,0px)}}#chart-tab.fsc-full #fsc-chart-head{display:none}#chart-tab.fsc-full #fsc-chart-widgets-wrap{display:none}#chart-tab.fsc-full .fsc-head{display:none !important}#chart-tab.fsc-full .fsc-bs{display:none !important}#chart-tab.fsc-full .fsc-fp{display:none !important}#chart-tab.fsc-full #fsc-topbar{display:flex;order:1;flex:none;flex-wrap:wrap;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top,0px)) 10px 8px;background:#0b1220;border-bottom:1px solid #1e293b;box-sizing:border-box}#fsc-topbar button{font-family:Poppins,sans-serif;cursor:pointer}#fsc-back-journal{background:#111827;border:1px solid #1e293b;color:#e5e7eb;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;flex:none;min-height:40px}#fsc-top-sym{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;background:none;border:none;color:#e5e7eb;padding:4px 2px;font-size:12px;text-align:left;overflow:hidden}#fsc-top-sym b{color:#f5c542;font-size:13px;white-space:nowrap}#fsc-top-price{font-weight:700;font-size:14px;white-space:nowrap}#fsc-top-chg{font-size:12px;white-space:nowrap}#fsc-top-search{background:#111827;border:1px solid #1e293b;color:#e5e7eb;border-radius:8px;padding:6px 10px;font-size:12px;flex:none;min-height:40px}#chart-tab.fsc-full #fsc-strip{display:block;order:2;flex:none;background:#0b1220;border-bottom:1px solid #1e293b;box-sizing:border-box}#fsc-strip-list{display:flex;gap:6px;overflow-x:auto;padding:6px 8px;scrollbar-width:none}#fsc-strip-list::-webkit-scrollbar{display:none}.fsc-chip{flex:none;display:flex;align-items:center;gap:6px;background:#111827;border:1px solid #1e293b;color:#e5e7eb;border-radius:16px;padding:6px 12px;font-size:12px;min-height:40px;font-family:Poppins,sans-serif;cursor:pointer;white-space:nowrap}.fsc-chip b{color:#f5c542;font-size:12px}.fsc-chip.on{border-color:#38bdf8;background:rgba(56,189,248,.15)}.fsc-chip.on b{color:#38bdf8}#chart-tab.fsc-full #fsc-mainrow{order:3;flex:1 1 auto;min-height:0;display:flex;flex-direction:row}#chart-tab.fsc-full #fsc-chartarea{flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;position:relative;overflow:hidden}#chart-tab.fsc-full #tv_v60{flex:1 1 auto;min-height:0;min-width:0;height:auto !important}#chart-tab.fsc-full #fsc-chartarea.fsc-l2{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr}#chart-tab.fsc-full #fsc-chartarea.fsc-l4{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}#fsc-chartarea.fsc-l2 #tv_v60,#fsc-chartarea.fsc-l4 #tv_v60{height:100% !important;min-height:0;min-width:0}@media (max-width:768px){#chart-tab.fsc-full #fsc-chartarea.fsc-l2{grid-template-columns:1fr;grid-template-rows:1fr 1fr}}#chart-tab.fsc-full #fsc-bar{order:4;flex:none}#fsc-bar .statusrow{display:none;position:static;background:#111827;border:1px solid #1e293b;border-radius:8px;padding:6px 10px;box-sizing:border-box}.fsc-dtools{position:static;display:none;flex-direction:row;gap:6px;flex:none;padding:6px 8px 0;overflow-x:auto;background:#0b1220;scrollbar-width:none}#chart-tab.fsc-full .fsc-dtools{display:flex}.fsc-dtools button{width:40px;height:40px;flex:none;background:rgba(11,18,32,.88);border:1px solid #1e293b;color:#e5e7eb;border-radius:8px;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;font-family:Poppins,sans-serif}.fsc-dtools button.on{background:rgba(56,189,248,.2);border-color:#38bdf8;color:#38bdf8}body.fsc-fullmode .ticker-wrap,body.fsc-fullmode .fixed-top,body.fsc-fullmode .menu-toggle{display:none !important}#fsc-bar .tfrow{flex-wrap:nowrap;overflow:visible;-webkit-mask-image:none;mask-image:none;padding-right:0;gap:6px}.fsc-tfseg{flex:1;min-width:0;display:flex;gap:2px;background:#111827;border:1px solid #1e293b;border-radius:10px;padding:2px;box-sizing:border-box}.fsc-tfseg .fsc-b{flex:1 1 0;min-width:0;border:none;background:transparent;border-radius:7px;padding:4px 0;font-size:12px;min-height:40px;text-align:center}.fsc-tfseg .fsc-b.on{background:rgba(56,189,248,.18);color:#38bdf8}.fsc-tfseg #fsc-tfmore{flex:none;padding:4px 10px;white-space:nowrap}@media (max-width:390px){#fsc-cd .fsc-cd-txt{display:none}}body.fsc-fullmode .fsx-bnav,body.fsc-fullmode .fs-bottomnav{display:none !important}#fsc-bs-sheet{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px;color:#e5e7eb;padding:8px 0}#fsc-bs-sheet button{flex:1}#fsc-fp-mirror{font-size:12px;color:#e5e7eb}#fsc-anasheet .fsc-b .ck{visibility:hidden}#fsc-anasheet .fsc-b.on .ck{visibility:visible}#fsc-mainrow{display:block}#fsc-chartarea{display:block}#fsc-watch{display:none}#chart-tab.fsc-full #fsc-watch{display:none}@media (min-width:769px){#chart-tab.fsc-full #fsc-watch{display:flex;flex:none;width:264px;min-width:0;border-left:1px solid #1e293b;background:#0b1220;flex-direction:column;overflow:hidden}#chart-tab.fsc-full.fsc-watch-off #fsc-watch{display:none}}#fsc-watch .fsc-watch-h{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid #1e293b;font-size:12px;color:#e5e7eb}#fsc-watch .fsc-watch-h button{background:none;border:none;color:#9ca3af;font-size:14px;cursor:pointer;padding:4px 8px;min-width:40px;min-height:40px;display:inline-flex;align-items:center;justify-content:center}#fsc-watch .fsc-search{margin:8px 10px 4px;width:calc(100% - 20px)}#fsc-watch-list{flex:1;overflow-y:auto;padding:0 10px 12px;scrollbar-width:thin}.fsc-top-trade{flex:none;min-height:44px;border-radius:8px;padding:6px 14px;font-size:12px;font-weight:700;border:1px solid}#fsc-top-sell{background:#3f1d1d;border-color:#ef5350;color:#fca5a5}#fsc-top-buy{background:#12351f;border-color:#22c55e;color:#86efac}#fsc-watch-toggle{background:#111827;border:1px solid #1e293b;color:#e5e7eb;border-radius:8px;padding:6px 10px;font-size:12px;flex:none;min-height:40px}.fsc-flyout{position:absolute;left:52px;z-index:7;display:none;flex-direction:column;gap:4px;background:rgba(11,18,32,.96);border:1px solid #1e293b;border-radius:14px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.5);min-width:150px}.fsc-flyout.open{display:flex}.fsc-flyout .fsc-fly-h{font-size:12px;letter-spacing:1px;color:#9ca3af;padding:2px 6px}.fsc-flyout button{display:flex;align-items:center;gap:8px;background:#111827;border:1px solid #1e293b;color:#e5e7eb;border-radius:8px;padding:7px 12px;font-size:12px;min-height:40px;cursor:pointer;text-align:left;font-family:Poppins,sans-serif}.fsc-flyout button.on{border-color:#38bdf8;background:rgba(56,189,248,.15);color:#38bdf8}#fsc-indlabels{position:absolute;left:8px;top:8px;z-index:5;display:none;flex-direction:column;gap:4px;pointer-events:none;max-width:62%}#chart-tab.fsc-full #fsc-indlabels{left:8px}.fsc-indlab{display:flex;align-items:center;gap:6px;background:rgba(11,18,32,.88);border:1px solid #1e293b;border-radius:6px;padding:2px 4px 2px 8px;font-size:11px;color:#e5e7eb;pointer-events:auto;white-space:nowrap;max-width:100%}.fsc-indlab.hid{opacity:.55}.fsc-indlab-nm{color:#f5c542;font-weight:700}.fsc-indlab-vl{color:#9ca3af}.fsc-indlab button{background:none;border:none;color:#9ca3af;font-size:12px;cursor:pointer;padding:2px 4px;line-height:1;min-width:28px;min-height:28px;display:inline-flex;align-items:center;justify-content:center}.fsc-indlab button:hover{color:#e5e7eb}.fsc-indlab button:last-child:hover{color:#ef5350}.fsc-b.hid{opacity:.55}.fsc-replaybar{position:absolute;left:50%;transform:translateX(-50%);bottom:8px;z-index:7;display:none;align-items:center;gap:6px;background:rgba(11,18,32,.94);border:1px solid #1e293b;border-radius:14px;padding:6px 8px;box-shadow:0 8px 24px rgba(0,0,0,.5)}.fsc-replaybar .fsc-rp-lbl{font-size:11px;color:#9ca3af;white-space:nowrap;font-family:Poppins,sans-serif}.fsc-replaybar button{background:#111827;border:1px solid #1e293b;color:#e5e7eb;border-radius:8px;min-width:40px;min-height:40px;font-size:14px;cursor:pointer;font-family:Poppins,sans-serif}.fsc-replaybar button:hover{border-color:#38bdf8;color:#38bdf8}.fsc-src{font-size:12px;color:#38bdf8;border:1px solid rgba(56,189,248,.4);border-radius:4px;padding:1px 5px;white-space:nowrap;flex:none}.fsc-srow{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;background:none;border:none;border-bottom:1px solid #1e293b;color:#e5e7eb;cursor:pointer;text-align:left;font-family:Poppins,sans-serif}.fsc-srow .ic{flex:none;width:34px;height:34px;border-radius:50%;background:#111827;border:1px solid #1e293b;display:flex;align-items:center;justify-content:center;font-size:16px}.fsc-srow .nm{flex:1;min-width:0}.fsc-srow .nm b{display:block;font-size:12px;color:#f5c542}.fsc-srow .nm span{font-size:12px;color:#9ca3af;display:block}.fsc-srow .pr{text-align:right;flex:none}.fsc-srow .pr b{display:block;font-size:12px}.fsc-srow .pr span{font-size:12px}.fsc-en-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.fsc-en-lbl{display:block;font-size:11px;color:#9ca3af;margin-bottom:3px;font-family:Poppins,sans-serif}.fsc-en-in{width:100%;box-sizing:border-box;min-height:40px;background:#0a0e14;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px 10px;font-size:13px;font-family:Poppins,sans-serif}.fsc-en-in[readonly]{color:#f5c542;font-weight:700}#fsc-anasheet .fsc-en-btn{min-height:40px}.fsc-entry-card{position:absolute;top:8px;right:68px;z-index:6;display:flex;flex-direction:column;gap:3px;background:rgba(11,18,32,.94);border:1px solid #1e293b;border-radius:14px;padding:8px 10px;font-size:12px;color:#e5e7eb;max-width:250px;box-shadow:0 8px 24px rgba(0,0,0,.5);box-sizing:border-box}.fsc-entry-card b{color:#f5c542;font-size:12px}.fsc-entry-card .fsc-en-pnl{font-weight:700;font-size:14px}.fsc-entry-card .fsc-en-px{color:#9ca3af}.fsc-entry-card button{background:#3f1d1d;border:1px solid #ef5350;color:#fca5a5;border-radius:8px;min-height:40px;font-size:12px;font-weight:700;cursor:pointer;font-family:Poppins,sans-serif}.fsc-entry-card .fsc-en-note{font-size:12px;color:#9ca3af;line-height:1.4}.history-card{box-sizing:border-box;max-width:100%}.history-card .h-detail{overflow-wrap:break-word;word-break:break-word}@media (max-width:768px){.fsc-en-grid{grid-template-columns:1fr}.fsc-entry-card{top:auto;bottom:52px;right:64px;left:54px;max-width:none;font-size:12px}.history-card{padding:12px}.history-card .h-detail{font-size:12px}}.fsc-spin{width:26px;height:26px;border:3px solid #1e293b;border-top-color:#38bdf8;border-radius:50%;animation:fscSpin .8s linear infinite;margin:0 auto 10px}@keyframes fscSpin{to{transform:rotate(360deg)}}#fsc-top-ohlc{flex-basis:100%;font-size:12px;color:#9ca3af;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fsc-xh-close{position:absolute;right:8px;top:8px;z-index:8;display:none;background:rgba(11,18,32,.94);border:1px solid #1e293b;color:#e5e7eb;border-radius:8px;padding:5px 9px;font-size:12px;cursor:pointer;font-family:Poppins,sans-serif}.fsc-dtools::-webkit-scrollbar{display:none}.fsc-dtools.fsc-collapsed{display:none !important}';
            document.head.appendChild(st);
            const bar = document.createElement('div'); bar.id = 'fsc-bar';
            // v51-D: TF di baris sendiri selebar bar — dulu sebaris dengan #fsc-cd + ⋯ + #fsc-resetscale (103px flex:none) sehingga .fsc-tfseg (satu-satunya item fleksibel, flex:1; min-width:0) menciut dan tiap pil tinggal 3px di 390px. Baris ke-2 menampung countdown + ⋯ + Reset skala + tombol ✏️ Gambar (id fsc-drawtoggle yang selama ini ditunggu handler bar tapi tidak pernah ada elemennya).
            bar.innerHTML = '<div class="row tfrow"><span class="fsc-glass" aria-hidden="true"></span><div class="fsc-tfseg">' + TF.filter(t => MAIN_TF.indexOf(t[0]) >= 0).map(t => '<button class="fsc-b" data-tf="' + t[0] + '">' + t[2] + '</button>').join('') + '<button class="fsc-b" id="fsc-tfmore" type="button" title="Interval lainnya">Lainnya ▾</button></div></div>' +
                '<div class="row"><span id="fsc-cd" title="Waktu sampai candle berjalan menutup (UTC)"><span class="fsc-cd-ic">🕐</span><span class="fsc-cd-txt">Tutup</span>&nbsp;<b id="fsc-cd-t">--:--</b></span><span class="sep"></span><button class="fsc-b" id="fsc-morebtn" type="button" title="Semua fitur">⋯</button><span class="sep"></span><button class="fsc-b" id="fsc-resetscale" type="button" data-act="resetscale" title="Reset skala chart (zoom + harga) ke awal">⟲ Reset skala</button><span class="sep"></span><button class="fsc-b" id="fsc-drawtoggle" type="button" data-act="drawtoggle" title="Tampilkan / sembunyikan alat gambar">✏️ Gambar</button></div>' +
                '<div class="row statusrow"><span id="fsc-status"></span><span id="fsc-hint"></span></div>';
            // v4.6-scroll: Glass Tabs — lensa kaca mengikuti timeframe aktif.
            (function glassTF() {
                const row = bar.querySelector('.tfrow'); if (!row) return;
                const lens = row.querySelector('.fsc-glass'); if (!lens) return;
                const move = () => {
                    const on = row.querySelector('[data-tf].on') || row.querySelector('[data-tf]');
                    if (!on) { lens.style.opacity = '0'; return; }
                    // v4.6-h: pakai selisih rect (bukan offsetLeft) — offsetLeft
                    // salah saat tab sedang bertransisi (ancestor ber-transform
                    // jadi offsetParent); selisih rect kebal terhadap itu.
                    const rb = row.getBoundingClientRect(), b = on.getBoundingClientRect();
                    if (!b.width) { lens.style.opacity = '0'; return; }
                    lens.style.left = '0px';
                    lens.style.top = (b.top - rb.top) + 'px'; lens.style.height = b.height + 'px';
                    lens.style.opacity = '1';
                    lens.style.transform = 'translateX(' + (b.left - rb.left) + 'px) scaleX(' + (b.width / 40).toFixed(3) + ')';
                };
                try { new MutationObserver(move).observe(row, { attributes: true, subtree: true, attributeFilter: ['class'] }); } catch (e) {}
                try { new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) move(); }).observe(row); } catch (e) {}
                window.addEventListener('resize', move);
                requestAnimationFrame(move); setTimeout(move, 300); setTimeout(move, 1000);
            })();
            const mainrow = document.getElementById('fsc-mainrow');
            if (mainrow && mainrow.parentNode) mainrow.parentNode.insertBefore(bar, mainrow.nextSibling);
            else tv.parentNode.insertBefore(bar, tv.nextSibling);
            let multi = document.getElementById('fsc-multi');
            if (!multi) { multi = document.createElement('div'); multi.id = 'fsc-multi'; const area = document.getElementById('fsc-chartarea'); if (area) area.appendChild(multi); else bar.parentNode.insertBefore(multi, bar.nextSibling); }
            // Menu indikator + panel gambar ditempel ke body (bukan ke bar) supaya tidak terpotong
            // animasi tab dan tidak ikut scroll isi tab; tombol-tombolnya tetap ditangani handleCtl().
            const pop = document.createElement('div'); pop.className = 'fsc-pop'; pop.id = 'fsc-indpop';
            pop.innerHTML = '<button class="fsc-b gold" data-ind="ma">MA20 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="ma5">MA5 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="ma10">MA10 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="ma30">MA30 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="ma60">MA60 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="ema">EMA50 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="ema21">EMA21 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="sma100">SMA100 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="sma200">SMA200 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="bb">Bollinger 20,2 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="rsi">RSI14 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="macd">MACD 12,26,9 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="stoch">Stochastic 14,3 <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="vwap">VWAP (crypto) <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="vp">Volume Profile (crypto) <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="fp">Footprint (crypto) <span class="ck">✓</span></button><button class="fsc-b gold" data-ind="vol">Volume <span class="ck">✓</span></button>';
            document.body.appendChild(pop);
            const bd = document.createElement('div'); bd.className = 'fsc-backdrop'; bd.id = 'fsc-backdrop'; document.body.appendChild(bd);
            const sh = document.createElement('div'); sh.className = 'fsc-sheet'; sh.id = 'fsc-sheet';
            sh.innerHTML = '<div class="grab"></div><h3>✏️ Gambar <button type="button" id="fsc-sheet-close" aria-label="Tutup">✕</button></h3>' +
                '<input class="fsc-search" id="fsc-draw-search" placeholder="Cari alat gambar…" autocomplete="off">' +
                '<div class="fsc-tabs" id="fsc-draw-tabs"><button class="fsc-tab on" data-dtab="all">Semua</button><button class="fsc-tab" data-dtab="tren">Tren</button><button class="fsc-tab" data-dtab="fib">Gann dan Fibonacci</button><button class="fsc-tab" data-dtab="vol">Volume</button><button class="fsc-tab" data-dtab="motif">Motif</button><button class="fsc-tab" data-dtab="proyeksi">Proyeksi</button><button class="fsc-tab" data-dtab="aksi">Aksi</button></div>' +
                '<div id="fsc-draw-empty" style="display:none;color:#9ca3af;font-size:12px;text-align:center;padding:14px 0">Belum ada alat di kategori ini.</div>' +
                '<div class="fsc-grp" data-dgrp="tren"><h4>TREN</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="hand"><span class="ti">✋</span>Geser</button>' +
                '<button class="fsc-b" data-tool="tl"><span class="ti">╱</span>Garis Tren</button>' +
                '<button class="fsc-b" data-tool="hl"><span class="ti">─</span>Garis Horizontal</button>' +
                '<button class="fsc-b" data-tool="vl"><span class="ti">│</span>Garis Vertikal</button>' +
                '<button class="fsc-b" data-tool="rc"><span class="ti">▭</span>Kotak</button>' +
                '<button class="fsc-b" data-tool="sd"><span class="ti">🟥</span>Supply</button>' +
                '<button class="fsc-b" data-tool="dm"><span class="ti">🟦</span>Demand</button>' +
                '<button class="fsc-b" data-tool="tx"><span class="ti">🔤</span>Teks</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="fib"><h4>GANN DAN FIBONACCI</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="fb"><span class="ti">📈</span>Fib Retracement</button>' +
                '<button class="fsc-b" data-tool="fbe"><span class="ti">📈</span>Fib Extension</button>' +
                '<button class="fsc-b" data-tool="fbf"><span class="ti">🪭</span>Fib Fan</button>' +
                '<button class="fsc-b" data-tool="fbt"><span class="ti">🕐</span>Fib Time Zone</button>' +
                '<button class="fsc-b" data-tool="fbc"><span class="ti">⭕</span>Fib Circles</button>' +
                '<button class="fsc-b" data-tool="fbs"><span class="ti">🌀</span>Fib Spiral</button>' +
                '<button class="fsc-b" data-tool="fbw"><span class="ti">🔻</span>Fib Wedge</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="vol"><h4>VWAP / VOLUME</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="avwap"><span class="ti">〰️</span>Anchored VWAP</button>' +
                '<button class="fsc-b" data-tool="fvrp"><span class="ti">📊</span>Volume Profile</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="aksi"><h4>AKSI</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="erase"><span class="ti">🧽</span>Hapus</button>' +
                '<button class="fsc-b" data-act="undo"><span class="ti">↶</span>Undo</button>' +
                '<button class="fsc-b" data-act="clear"><span class="ti">🗑</span>Hapus Semua</button>' +
                '<input type="color" id="fsc-color" value="#38bdf8" title="Warna gambar">' +
                '</div></div>';
            document.body.appendChild(sh);
            // Sheet Daftar Pantau (list bersih), sheet Interval, sheet Pusat Analisis.
            const wl = document.createElement('div'); wl.className = 'fsc-sheet'; wl.id = 'fsc-wlsheet';
            wl.innerHTML = '<div class="grab"></div><h3>☰ Daftar Pantau <button type="button" id="fsc-wl-close" aria-label="Tutup">✕</button></h3><input class="fsc-search" id="fsc-wl-search" placeholder="Cari pair…" autocomplete="off"><button type="button" class="fsc-b" id="fsc-wl-refresh" style="width:100%;margin:6px 0 2px">↻ Segarkan harga</button><div id="fsc-wl-list"></div>';
            document.body.appendChild(wl);
            // Sheet Pencarian Simbol ala FS TradeView (Update 4): kategori di
            // atas, hasil terperinci (pair + sumber/broker + harga) di bawah.
            const ss = document.createElement('div'); ss.className = 'fsc-sheet'; ss.id = 'fsc-searchsheet';
            ss.innerHTML = '<div class="grab"></div><h3>🔍 Cari Simbol <button type="button" id="fsc-search-close" aria-label="Tutup">✕</button></h3>' +
                '<input class="fsc-search" id="fsc-search-input" placeholder="Cari pair, saham, indeks…" autocomplete="off">' +
                '<div class="fsc-tabs" id="fsc-search-tabs"><button class="fsc-tab on" data-scat="all">Semua</button><button class="fsc-tab" data-scat="forex">Forex</button><button class="fsc-tab" data-scat="crypto">Crypto</button><button class="fsc-tab" data-scat="indices">Indices</button></div>' +
                '<div id="fsc-search-list"></div>' +
                '<div class="fsc-note" style="margin-top:8px">Saham & Futures belum didukung — pair yang tersedia: Forex (Twelve Data · Exness), Crypto (Binance · Coinbase · Kraken), IHSG (Yahoo Finance). Tiap pair punya varian per exchange — pilih variannya, chart + harga memakai feed exchange itu.</div>';
            document.body.appendChild(ss);
            const it = document.createElement('div'); it.className = 'fsc-sheet'; it.id = 'fsc-intsheet';
            it.innerHTML = '<div class="grab"></div><h3>Interval <button type="button" id="fsc-int-close" aria-label="Tutup">✕</button></h3><div class="fsc-grp"><h4>FAVORIT</h4><div class="fsc-grid">' + TF.map(t => `<button class="fsc-b" data-tf="${t[0]}">${t[2]}</button>`).join('') + '</div></div>';
            document.body.appendChild(it);
            const an = document.createElement('div'); an.className = 'fsc-sheet'; an.id = 'fsc-anasheet';
            an.innerHTML = '<div class="grab"></div><h3>⋯ Semua Fitur <button type="button" id="fsc-ana-close" aria-label="Tutup">✕</button></h3>' +
                '<div class="fsc-grp"><h4>SUMBER DATA</h4><div class="fsc-aint"><button class="fsc-b gold" data-src="td">Twelve Data</button><button class="fsc-b gold" data-src="ex">Exness</button><button class="fsc-b gold" data-src="bin">Binance</button><button class="fsc-b gold" data-src="cb">Coinbase</button><button class="fsc-b gold" data-src="kr">Kraken</button></div></div>' +
                '<div class="fsc-grp"><h4>TIPE CHART</h4><div class="fsc-aint"><button class="fsc-b gold" data-ctype="candle">Candle</button><button class="fsc-b gold" data-ctype="bars">Bar</button><button class="fsc-b gold" data-ctype="line">Line</button><button class="fsc-b gold" data-ctype="area">Area</button><button class="fsc-b gold" data-ctype="heikin">Heikin Ashi</button></div></div>' +
                '<div class="fsc-grp"><h4>INDIKATOR</h4><button type="button" class="fsc-arow" id="fsc-ana-ind">Indikator <span>tanpa batas ›</span></button><div id="fsc-ana-active" style="margin-top:6px"></div></div>' +
                '<div class="fsc-grp"><h4>MULTI-CHART</h4><div class="fsc-aint"><button class="fsc-b" data-layout="1">1 panel</button><button class="fsc-b" data-layout="2">2 panel</button><button class="fsc-b" data-layout="4">4 panel</button></div></div>' +
                '<div class="fsc-grp"><h4>JUAL / BELI — SIMULASI</h4><div id="fsc-bs-sheet"><span>Bid <b class="fsc-bs-bid" style="color:#ef5350">—</b></span><span>Ask <b class="fsc-bs-ask" style="color:#26a69a">—</b></span><span>Spread <b class="fsc-bs-spr">—</b></span><span style="color:#9ca3af;font-size:12px">Simulasi pencatatan, bukan order MT5</span><button type="button" class="fsc-b" data-act="sell" style="background:#3f1d1d;border-color:#ef5350;color:#fca5a5;font-weight:700">Jual</button><button type="button" class="fsc-b" data-act="buy" style="background:#12351f;border-color:#22c55e;color:#86efac;font-weight:700">Beli</button></div></div>' +
                '<div class="fsc-grp"><h4>🎯 PASANG ENTRY — SIMULASI</h4>' +
                '<div class="fsc-note" style="margin-bottom:6px">Simulasi pencatatan, bukan order MT5 — harga dari chart (TD/Binance/Exness/Coinbase/Kraken). Entry tercatat ke Tab Monitor. Entry hanya dipantau saat chart pair-nya terbuka.</div>' +
                '<div class="fsc-aint"><button type="button" class="fsc-b fsc-en-btn" data-act="entry-buy" style="background:#12351f;border-color:#22c55e;color:#86efac;font-weight:700">📈 Pasang Entry BUY</button><button type="button" class="fsc-b fsc-en-btn" data-act="entry-sell" style="background:#3f1d1d;border-color:#ef5350;color:#fca5a5;font-weight:700">📉 Pasang Entry SELL</button></div>' +
                '<div id="fsc-en-form" style="display:none;margin-top:8px"><div class="fsc-en-grid">' +
                '<div><label class="fsc-en-lbl">Harga entry</label><input id="fsc-en-price" class="fsc-en-in" readonly></div>' +
                '<div><label class="fsc-en-lbl">Lot</label><input id="fsc-en-lot" class="fsc-en-in" type="number" step="0.01" min="0.01" value="0.01"></div>' +
                '<div><label class="fsc-en-lbl">SL (harga, boleh kosong)</label><input id="fsc-en-sl" class="fsc-en-in" type="number" step="any" placeholder="—"></div>' +
                '<div><label class="fsc-en-lbl">TP (harga, boleh kosong)</label><input id="fsc-en-tp" class="fsc-en-in" type="number" step="any" placeholder="—"></div>' +
                '<div style="grid-column:1/-1"><label class="fsc-en-lbl">Catatan (opsional)</label><input id="fsc-en-note" class="fsc-en-in" type="text" placeholder="Alasan entry…" maxlength="120"></div>' +
                '</div><div class="fsc-aint" style="margin-top:8px"><button type="button" class="fsc-b fsc-en-btn" id="fsc-en-confirm" data-act="entry-confirm" style="background:#12351f;border-color:#22c55e;color:#86efac;font-weight:700">✓ Konfirmasi BUY</button><button type="button" class="fsc-b fsc-en-btn" data-act="entry-cancel">Batal</button></div></div></div>' +
                '<div class="fsc-grp"><h4>FOOTPRINT / DELTA</h4><button type="button" class="fsc-b gold" data-ind="fp" style="width:100%">Footprint (crypto) <span class="ck">✓</span></button><div id="fsc-fp-mirror" style="margin-top:6px"></div></div>' +
                '<div class="fsc-grp"><h4>ALAT</h4><div class="fsc-aint"><button class="fsc-b" data-act="replay" title="Bar Replay">▶ Replay</button><button class="fsc-b" data-act="theme" title="Tema gelap/terang">🌙</button><button class="fsc-b" data-act="shot" title="Screenshot PNG">📷</button><button class="fsc-b" data-act="alert" title="Alert harga">🔔</button></div></div>' +
                '<div class="fsc-grp"><h4>DETAIL SIMBOL</h4><div id="fsc-ana-detail"></div></div>';
            document.body.appendChild(an);
            const al = document.createElement('div'); al.className = 'fsc-sheet'; al.id = 'fsc-alertsheet';
            al.innerHTML = '<div class="grab"></div><h3>🔔 Alert Harga <button type="button" id="fsc-alert-close" aria-label="Tutup">✕</button></h3>' +
                '<div class="fsc-note" style="margin:8px 0">Bunyi + notifikasi saat harga pair aktif menyentuh target. Alert tersimpan di perangkat ini, dicek tiap 5 detik selama chart terbuka.</div>' +
                '<div style="display:flex;gap:6px"><input class="fsc-search" id="fsc-alert-price" type="number" step="any" placeholder="Harga target…" style="margin:0;flex:1"><button type="button" class="fsc-b gold" id="fsc-alert-add" style="flex:none">Pasang</button></div>' +
                '<div id="fsc-alert-list" style="margin-top:8px"></div>';
            document.body.appendChild(al);
            [sh, wl, ss, it, an, al].forEach(bindSheetSwipe);
            al.querySelector('#fsc-alert-close').addEventListener('click', closeSheets);
            al.querySelector('#fsc-alert-add').addEventListener('click', () => {
                const inp = $('#fsc-alert-price'); const v = parseFloat(inp.value); if (!isFinite(v) || v <= 0) { status('Masukkan harga target dulu.', '#eab308'); return; }
                const last = (S.D && S.D.length) ? S.D[S.D.length - 1].close : null;
                S.alerts.push({ sym: S.sym || toBin(prefs.pair || 'XAUUSD'), price: v, dir: last == null ? 1 : (v >= last ? 1 : -1) });
                saveAlerts(); renderAlerts(); inp.value = ''; status('🔔 Alert dipasang: ' + S.alerts[S.alerts.length - 1].sym + ' @ ' + fmtP(v), '#4ade80');
            });
            al.querySelector('#fsc-alert-list').addEventListener('click', e => { const b = e.target.closest('button[data-ai]'); if (!b) return; S.alerts.splice(+b.dataset.ai, 1); saveAlerts(); renderAlerts(); });
            ss.querySelector('#fsc-search-close').addEventListener('click', closeSheets);
            ss.querySelector('#fsc-search-input').addEventListener('input', () => renderSearch());
            ss.querySelector('#fsc-search-tabs').addEventListener('click', e => { const b = e.target.closest('.fsc-tab'); if (!b) return; ss.querySelectorAll('.fsc-tab').forEach(x => x.classList.toggle('on', x === b)); renderSearch(); });
            ss.querySelector('#fsc-search-list').addEventListener('click', e => { const b = e.target.closest('.fsc-srow'); if (!b) return; pickPair(b.dataset.pair); closeSheets(); renderStrip(); });
            wl.querySelector('#fsc-wl-close').addEventListener('click', closeSheets);
            wl.querySelector('#fsc-wl-search').addEventListener('input', renderWatchlist);
            const wlr = wl.querySelector('#fsc-wl-refresh'); if (wlr) wlr.addEventListener('click', renderWatchlist);
            wl.querySelector('#fsc-wl-list').addEventListener('click', e => { const b = e.target.closest('.fsc-wl'); if (!b) return; pickPair(b.dataset.pair); closeSheets(); });
            it.querySelector('#fsc-int-close').addEventListener('click', closeSheets);
            it.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.id === 'fsc-int-close') return; handleCtl(b); });
            an.querySelector('#fsc-ana-close').addEventListener('click', closeSheets);
            an.querySelector('#fsc-ana-ind').addEventListener('click', () => { closeSheets(); toggleIndMenu(); });
            an.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.id === 'fsc-ana-close' || b.id === 'fsc-ana-ind') return; handleCtl(b); });
            const ds = $('#fsc-draw-search'); if (ds) ds.addEventListener('input', filterDraw);
            const dt = $('#fsc-draw-tabs'); if (dt) dt.addEventListener('click', e => { const b = e.target.closest('.fsc-tab'); if (!b) return; dt.querySelectorAll('.fsc-tab').forEach(x => x.classList.toggle('on', x === b)); filterDraw(); });
            bar.addEventListener('click', e => {
                const b = e.target.closest('button'); if (!b) return;
                if (b.id === 'fsc-morebtn') { openAnalysisSheet(); return; }
                if (b.id === 'fsc-tfmore') { openIntervalSheet(); return; }
                if (b.id === 'fsc-drawtoggle') { toggleDrawTools(); return; }
                if (b.id === 'fsc-resetscale') { resetScale(); return; }
                handleCtl(b);
            });
            const ctl = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'fsc-sheet-close') { closeDrawSheet(); return; } handleCtl(b); };
            pop.addEventListener('click', ctl);
            sh.addEventListener('click', ctl);
            bd.addEventListener('click', closeDrawSheet);
            document.addEventListener('click', e => { if (!e.target.closest('#fsc-indbtn') && !e.target.closest('#fsc-indpop') && !e.target.closest('#fsc-ana-ind')) closeIndMenu(); });
            $('#fsc-color').addEventListener('input', e => { S.color = e.target.value; });
            // ---- v4: bar atas (kembali Journal + simbol), strip pantau, toolbar gambar ----
            const bj = document.getElementById('fsc-back-journal'); if (bj) bj.addEventListener('click', () => { exitFull(); const l = document.querySelector('.nav-link[onclick*="journal-tab"]'); if (window.openTab) openTab('journal-tab', l); });
            const tsb = document.getElementById('fsc-top-sym'); if (tsb) tsb.addEventListener('click', openSymbolSearch);
            const tsq = document.getElementById('fsc-top-search'); if (tsq) tsq.addEventListener('click', openSymbolSearch);
            const tsell = document.getElementById('fsc-top-sell'); if (tsell) tsell.addEventListener('click', () => tradeInfo('sell'));
            const tbuy = document.getElementById('fsc-top-buy'); if (tbuy) tbuy.addEventListener('click', () => tradeInfo('buy'));
            const wtg = document.getElementById('fsc-watch-toggle'); if (wtg) wtg.addEventListener('click', () => { if (window.innerWidth <= 768) { openWatchlist(); return; } const tab = document.getElementById('chart-tab'); if (!tab) return; tab.classList.toggle('fsc-watch-off'); if (!tab.classList.contains('fsc-watch-off')) renderWatch(); setTimeout(fitChart, 60); });
            const wcl = document.getElementById('fsc-watch-close'); if (wcl) wcl.addEventListener('click', () => { const tab = document.getElementById('chart-tab'); if (tab) tab.classList.add('fsc-watch-off'); setTimeout(fitChart, 60); });
            const wsr = document.getElementById('fsc-watch-search'); if (wsr) wsr.addEventListener('input', renderWatch);
            const wl2 = document.getElementById('fsc-watch-list'); if (wl2) wl2.addEventListener('click', e => { const b = e.target.closest('.fsc-wl'); if (!b) return; pickPair(b.dataset.pair); renderStrip(); renderWatch(); });
            const sl = document.getElementById('fsc-strip-list'); if (sl) sl.addEventListener('click', e => { const b = e.target.closest('.fsc-chip'); if (!b) return; pickPair(b.dataset.pair); renderStrip(); });
            document.addEventListener('click', e => {
                const b = e.target.closest('.fsc-dtools button');
                if (b) { if (b.dataset.fly) { toggleFlyout(b.dataset.fly); return; } handleCtl(b); return; }
                const f = e.target.closest('.fsc-flyout button');
                if (f) { handleCtl(f); closeFlyouts(); return; }
                const ia = e.target.closest('[data-indact]');
                if (ia) { if (ia.dataset.indact === 'del') { const _k = ia.dataset.k; const _wasOn = !!(prefs.ind && prefs.ind[_k]); toggleInd(_k); if (_wasOn) entryToast('Indikator ' + (IND_LABELS[_k] || _k) + ' dihapus', 'Ketuk Urungkan untuk mengembalikan.', { onUndo: () => toggleInd(_k) }); } else toggleIndHidden(ia.dataset.k); return; }
                const rp = e.target.closest('[data-rp]');
                if (rp) { const a = rp.dataset.rp; if (a === 'toggle') { if (S.replay && S.replay.playing) replayPause(); else replayPlay(); } else if (a === 'step') { replayPause(); replayStep(); } else if (a === 'restart') replayRestart(); else if (a === 'speed') replaySpeed(); else if (a === 'exit') stopReplay(); return; }
                if (!e.target.closest('.fsc-flyout') && !e.target.closest('[data-fly]')) closeFlyouts();
            });
            sync();
        }
        function sync() {
            document.querySelectorAll('[data-ctype]').forEach(b => b.classList.toggle('on', b.dataset.ctype === prefs.chartType));
            document.querySelectorAll('[data-ind]').forEach(b => b.classList.toggle('on', !!prefs.ind[b.dataset.ind]));
            document.querySelectorAll('[data-ind]').forEach(b => b.classList.toggle('hid', isIndHidden(b.dataset.ind)));
            // v48: tab "Lainnya" — aktif + berlabel intervalnya bila TF aktif 3m/30m.
            const tfm = $('#fsc-tfmore');
            if (tfm) { const other = TF_OTHER.indexOf(prefs.tf) >= 0; if (other) tfm.setAttribute('data-tf', prefs.tf); else tfm.removeAttribute('data-tf'); tfm.classList.toggle('on', other); tfm.textContent = (other ? tfOf(prefs.tf)[2] : 'Lainnya') + ' ▾'; }
            document.querySelectorAll('[data-tf]').forEach(b => b.classList.toggle('on', b.dataset.tf === prefs.tf));
            document.querySelectorAll('[data-layout]').forEach(b => b.classList.toggle('on', +b.dataset.layout === (prefs.layout || 1)));
            const thb = document.querySelector('[data-act="theme"]'); if (thb) thb.textContent = prefs.theme === 'light' ? '☀️' : '🌙';
            const rpb = document.querySelector('[data-act="replay"]'); if (rpb) { rpb.classList.toggle('on', !!(S.replay && S.replay.on)); rpb.textContent = (S.replay && S.replay.on) ? '⏸ Replay' : '▶ Replay'; }
            document.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === (prefs.src || 'td')));
            const ib = $('#fsc-intbtn'); if (ib) ib.textContent = tfOf(prefs.tf)[2];
            document.querySelectorAll('#fsc-strip-list .fsc-chip').forEach(b => b.classList.toggle('on', toBin(b.dataset.pair) === toBin(prefs.pair || 'XAUUSD')));
            const inp = $('#chart-pair'); if (inp && prefs.pair) inp.value = prefs.pair;
            const bar = $('#fsc-bar'); if (bar) bar.classList.toggle('mine', true);
            syncReplayBar();
            cdTick(); // v4.5: hitung mundur langsung ikut interval baru
            status('', '');
        }

        // ---- FS TradeView v4: Mode Chart Penuh ----
        let stripTimer = null;
        function renderStrip() {
            const list = document.getElementById('fsc-strip-list'); if (!list) return;
            const items = [['XAUUSD', 'XAU/USD'], ['IHSG', 'IHSG'], ['EURUSD', 'EUR/USD'], ['GBPUSD', 'GBP/USD'], ['BTC', 'BTC'], ['ETH', 'ETH'], ['SOL', 'SOL'], ['XRP', 'XRP'], ['USDJPY', 'USD/JPY'], ['AUDUSD', 'AUD/USD']];
            list.innerHTML = items.map(it => { const _c = cachedPxHtml(it[0]); return '<button type="button" class="fsc-chip' + (toBin(prefs.pair || 'XAUUSD') === toBin(it[0]) ? ' on' : '') + '" data-pair="' + it[0] + '"><b>' + it[1] + '</b><span class="fsc-chip-p" data-sp' + _c.attr + '>' + _c.px + '</span><span class="fsc-chip-c" data-sc>' + _c.sub + '</span></button>'; }).join('');
            list.querySelectorAll('.fsc-chip').forEach(async btn => {
                const t = await wlPrice(btn.dataset.pair); if (!btn.isConnected) return;
                fillPriceEls(btn.querySelector('[data-sp]'), btn.querySelector('[data-sc]'), t, btn.dataset.pair);
            });
        }
        // Ukur chart dari lebar container sebenarnya (bukan window) — dipanggil
        // saat resize/orientasi berubah dan saat masuk/keluar mode chart penuh.
        // Offset bawah mode chart penuh diukur dari tinggi tab bawah yang
        // BENAR-BENAR terlihat (bukan angka mati 70px) — sebelumnya tinggi
        // tab .tab-content membuat bottom:70px diabaikan dan bar chart
        // tertutup tab bawah.
        function fitBottom() {
            const tab = document.getElementById('chart-tab'); if (!tab) return;
            if (!tab.classList.contains('fsc-full')) { tab.style.bottom = ''; return; }
            // v48: mode chart penuh menyembunyikan kedua nav bawah
            // (body.fsc-fullmode -> display:none) — chart mendapat
            // seluruh tinggi layar, cadangan bawah = 0; safe-area
            // ditangani CSS (#chart-tab.fsc-full.active).
            if (document.body.classList.contains('fsc-fullmode')) { tab.style.bottom = ''; return; }
            // v4.2 BUG 1 — AKAR: ada DUA nav bawah yang sama-sama
            // position:fixed; bottom:0:
            // .fsx-bnav (52px, z-index 9000, tampil di SEMUA lebar —
            // tidak ada media query yang menyembunyikannya di desktop)
            // dan .fs-bottomnav (79px, z-index 10002, hanya <=768px,
            // Beranda/Trading/Movie/Live TV/Chat Ai).
            // Yang menutupi layar adalah yang PALING ATAS (z tertinggi).
            // v4.1 mengukur .fsx-bnav saja (querySelector pertama) dan
            // malah mengosongkan bottom di desktop (>768px) — padahal
            // .fsx-bnav tetap tampil di desktop -> bar interval
            // (#fsc-bar, 43px) tertutup 27px di HP dan ~52px di desktop.
            // Ukur SEMUA kandidat nav bawah yang terlihat, di lebar
            // berapa pun, pakai yang tertinggi dari viewport.
            // Fallback bila tidak ada nav terlihat: 80px di HP (= tinggi
            // .fs-bottomnav terukur 79px dibulatkan ke atas), 0 di desktop
            // (sesuai CSS bottom:0) supaya tidak ada celah kosong.
            let h = 0;
            const vh = window.innerHeight;
            document.querySelectorAll('.fsx-bnav, .fs-bottomnav').forEach(nav => {
                if (!nav || getComputedStyle(nav).display === 'none') return;
                const r = nav.getBoundingClientRect();
                if (r.height <= 0 || r.bottom < vh - 2) return;
                h = Math.max(h, Math.ceil(vh - r.top));
            });
            if (h <= 0) h = window.innerWidth <= 768 ? 80 : 0;
            tab.style.bottom = h > 0 ? h + 'px' : '';
        }
        function fitChart() {
            fitBottom();
            if (S.chart && S.el && S.el.isConnected) { try { S.chart.applyOptions({ width: S.el.clientWidth, height: S.el.clientHeight }); } catch (e) {} }
            if (S.rsiChart && S.rsiEl && S.rsiEl.isConnected) { try { S.rsiChart.applyOptions({ width: S.rsiEl.clientWidth, height: 96 }); } catch (e) {} }
            if (S.oscChart && S.oscEl && S.oscEl.isConnected) { try { S.oscChart.applyOptions({ width: S.oscEl.clientWidth, height: 110 }); } catch (e) {} }
            (S.multi || []).forEach(mp => { if (mp.chart && mp.el && mp.el.isConnected) { const cel = mp.el.querySelector('.fsc-mp-c'); if (cel) { try { mp.chart.applyOptions({ width: cel.clientWidth, height: cel.clientHeight || 200 }); } catch (e) {} } } });
            S.sig = '';
        }
        function enterFull() {
            const tab = document.getElementById('chart-tab'); if (!tab) return;
            tab.classList.add('fsc-full'); document.body.classList.add('fsc-fullmode');
            startCd(); // v4.5: hitung mundur close candle (1 detik; berhenti di exitFull/close)
            renderStrip(); renderWatch(); updateTopbar();
            clearInterval(stripTimer); stripTimer = setInterval(() => { if (document.body.classList.contains('fsc-fullmode')) renderStrip(); }, 15000);
            requestAnimationFrame(() => { fitChart(); setTimeout(fitChart, 120); });
            // v4.2 BUG 1: tinggi nav bawah bisa berubah SETELAH masuk full
            // mode — font/emoji selesai dimuat, safe-area (gesture bar)
            // berubah — jadi ukur ulang saat nav berubah ukuran, sekali saja.
            try {
                if (!enterFull._ro && 'ResizeObserver' in window) {
                    enterFull._ro = new ResizeObserver(() => { if (document.body.classList.contains('fsc-fullmode')) fitChart(); });
                    document.querySelectorAll('.fsx-bnav, .fs-bottomnav').forEach(n => enterFull._ro.observe(n));
                }
                if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (document.body.classList.contains('fsc-fullmode')) fitChart(); }).catch(() => {});
            } catch (e) {}
        }
        function exitFull() {
            // v4.6: tutup sheet chart saat keluar dari tab chart — sheet yang
            // dibiarkan .open menutupi tombol di tab lain (Chat Ai tertutup
            // H4 "JUAL / BELI — SIMULASI", klik tidak sampai).
            try { if (typeof closeSheets === 'function') closeSheets(); } catch (e) {}
            const tab = document.getElementById('chart-tab'); if (tab) tab.classList.remove('fsc-full');
            document.body.classList.remove('fsc-fullmode');
            clearInterval(stripTimer); stripTimer = null;
            stopCd(); // v4.5: hitung mundur berhenti saat keluar mode penuh
            requestAnimationFrame(() => fitChart());
        }
        function setMode(m) { prefs.mode = 'mine'; savePrefs({}); sync(); updateChart(true); }

        window.FSChart = { prefs: () => prefs, savePrefs, open, close, setMode, setSrc, enterFull, exitFull, renderStrip, fitChart, tvInterval: k => tfOf(k)[0], tvSymbol, openWatchlist, openInterval: openIntervalSheet, openAnalysis: openAnalysisSheet, openSymbolSearch, renderWatch, renderIndLabels, toggleIndHidden, replayState: () => S.replay ? { on: S.replay.on, playing: S.replay.playing, idx: S.replay.idx, total: S.replay.total, speed: S.replay.speed, startIdx: S.replay.startIdx } : null, replayAt, replayPlay, replayPause, replayStep, drawCount: () => S.dr.length, drawings: () => JSON.parse(JSON.stringify(S.dr || [])), setDrawTool: t => setTool(t), indHidden: () => Object.assign({}, prefs.indHidden || {}), lastCandles: n => S.D.slice(-(n || 1)), multiLast: () => (S.multi || []).map(mp => ({ pair: mp.pair, last: mp.D && mp.D.length ? mp.D[mp.D.length - 1] : null })), pollMulti: () => multiPollTick(), mergeQuote, entryState, entries, closeEntryManual, entryTick };

        function init() {
            loadAlerts(); buildBar();
            // v4: sekali saja, paksa multi-chart kembali ke 1 panel (dulu bisa
            // tersimpan 2/4 dan menampilkan panel duplikat/kosong).
            try { if (!localStorage.getItem('fs_chart_v4_layout1')) { prefs.layout = 1; savePrefs({}); localStorage.setItem('fs_chart_v4_layout1', '1'); } } catch (e) {}
            window.addEventListener('resize', fitChart);
            window.addEventListener('orientationchange', () => setTimeout(fitChart, 150));
            try {
                auth.onAuthStateChanged(u => {
                    if (!u) return;
                    rtdb.ref('users/' + u.uid + '/chartPrefs').once('value').then(sn => {
                        const v = sn.val(); if (!v) return;
                        Object.assign(prefs, v); prefs.mode = 'mine'; if (!prefs.ind) prefs.ind = Object.assign({}, DEFIND); normInd(); try { if (!localStorage.getItem('fs_chart_v4_layout1')) { prefs.layout = 1; localStorage.setItem('fs_chart_v4_layout1', '1'); } } catch (e) {} lsSet(PK, prefs); sync();
                        const tab = document.getElementById('chart-tab');
                        if (tab && tab.classList.contains('active')) updateChart(true);
                    }).catch(() => {});
                });
            } catch (e) {}
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    })();
