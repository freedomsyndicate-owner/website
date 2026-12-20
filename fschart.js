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
        // v52: Vision dulu — api.binance.com 451 geo-block (PROBE 2 Des 2026).
        const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];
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
        const defaultSrcFor = k => { const v = variantSrc(k); if (v) return v; if (exSymbol(k)) return 'ex'; const b = _v45base(k); if (b === 'IHSG' || b === 'JKSE' || TD_FX[b]) return 'td'; return 'bin'; };
        // Sumber efektif: varian selalu menang; sumber manual yang tidak
        // menyediakan pair itu jatuh kembali (TD untuk forex, Binance crypto).
        const resolveSrc = (pair, want) => { const v = variantSrc(pair); if (v) return v; const b = _v45base(pair); if (want === 'cb' && !cbSym(pair)) return TD_FX[b] ? 'td' : 'bin'; if (want === 'kr' && !krSym(pair)) return TD_FX[b] ? 'td' : 'bin'; if (want === 'ex' && !exSymbol(pair)) return 'td'; return want; };
        // Pilih pair + ikat sumbernya sekaligus (dipakai semua klik pair).
        function pickPair(key) { savePrefs({ pair: key, src: defaultSrcFor(key) }); sync(); updateChart(true); }
        const TD_FX = { 'XAUUSD': 'XAU/USD', 'XAGUSD': 'XAG/USD', 'XPTUSD': 'XPT/USD', 'XPDUSD': 'XPD/USD', 'EURUSD': 'EUR/USD', 'GBPUSD': 'GBP/USD', 'USDJPY': 'USD/JPY', 'AUDUSD': 'AUD/USD', 'USDCAD': 'USD/CAD', 'USDCHF': 'USD/CHF', 'NZDUSD': 'NZD/USD', 'EURJPY': 'EUR/JPY', 'GBPJPY': 'GBP/JPY', 'EURGBP': 'EUR/GBP', 'EURAUD': 'EUR/AUD', 'EURCHF': 'EUR/CHF', 'EURCAD': 'EUR/CAD', 'EURNZD': 'EUR/NZD', 'GBPCHF': 'GBP/CHF', 'GBPAUD': 'GBP/AUD', 'GBPCAD': 'GBP/CAD', 'GBPNZD': 'GBP/NZD', 'AUDJPY': 'AUD/JPY', 'AUDCHF': 'AUD/CHF', 'AUDCAD': 'AUD/CAD', 'AUDNZD': 'AUD/NZD', 'CADJPY': 'CAD/JPY', 'CHFJPY': 'CHF/JPY', 'NZDJPY': 'NZD/JPY', 'NZDCAD': 'NZD/CAD', 'NZDCHF': 'NZD/CHF', 'USDSGD': 'USD/SGD', 'USDHKD': 'USD/HKD', 'USDMXN': 'USD/MXN', 'USDZAR': 'USD/ZAR', 'USDTRY': 'USD/TRY', 'USDPLN': 'USD/PLN', 'USDCNH': 'USD/CNH', 'US30': 'US30', 'US100': 'US100', 'US500': 'US500', 'DE40': 'DE40', 'UK100': 'UK100', 'JP225': 'JP225', 'AU200': 'AU200', 'FR40': 'FR40', 'EUSTX50': 'EUSTX50', 'HK50': 'HK50', 'USOIL': 'USOIL', 'UKOIL': 'UKOIL', 'NGAS': 'NGAS', 'IHSG': 'JKSE' };
        const TD_IV = { '1': '1min', '3': '3min', '5': '5min', '15': '15min', '30': '30min', '60': '1h', '240': '4h', 'D': '1day' };
        const tdSym = p => { const k = variantBase(p).toUpperCase().replace(/[^A-Z0-9]/g, ''); return TD_FX[k] || null; };
        // Twelve Data: datetime "2026-11-25 04:30:00" (UTC untuk forex/emas),
        // atau "2026-11-25" untuk interval 1day.
        const tdTime = d => { const s = String(d || ''); const iso = s.length === 10 ? s + 'T00:00:00Z' : s.replace(' ', 'T') + 'Z'; return Math.floor(new Date(iso).getTime() / 1000); };
        // v52: circuit breaker Twelve Data — sekali 429, client BERHENTI
        // memanggil TD sampai hari UTC berikutnya (bukan retry buta).
        // TD 2 Des: 429, 2827/800 kredit terpakai.
        const TD_CB = { until: 0 };
        function tdAllowed() { return Date.now() >= TD_CB.until; }
        function tripTD() { const d = new Date(); d.setUTCHours(24, 0, 0, 0); TD_CB.until = d.getTime(); }
        async function tdKlines(tdSymbol, tfKey) {
            if (!tdAllowed()) throw new Error('Twelve Data dimatikan sementara (429 — kredit harian habis)');
            const iv = TD_IV[tfKey] || '15min';
            const r = await fetch(FS_AI + '/td/time_series?symbol=' + encodeURIComponent(tdSymbol) + '&interval=' + iv + '&outputsize=500');
            if (r.status === 429) { tripTD(); throw new Error('Twelve Data 429 — kredit harian habis'); }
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
            if (!tdAllowed()) return null; // v52: circuit breaker TD (429 -> mati s.d. UTC besok)
            const now = Date.now(); const c = _tdQCache[tdSymbol];
            if (c && c.q && c.at + 10000 > now) return c.q;
            if (c && c.p) return c.p;
            const p = (async () => {
                const r = await fetch(FS_AI + '/td/quote?symbol=' + encodeURIComponent(tdSymbol));
                if (r.status === 429) { tripTD(); return null; }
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
        const EX_SYM = { 'XAUUSD': 'XAUUSDc', 'XAGUSD': 'XAGUSDc', 'XPTUSD': 'XPTUSDc', 'XPDUSD': 'XPDUSDc', 'EURUSD': 'EURUSDc', 'GBPUSD': 'GBPUSDc', 'USDJPY': 'USDJPYc', 'AUDUSD': 'AUDUSDc', 'USDCAD': 'USDCADc', 'USDCHF': 'USDCHFc', 'NZDUSD': 'NZDUSDc', 'EURJPY': 'EURJPYc', 'GBPJPY': 'GBPJPYc', 'EURGBP': 'EURGBPc', 'EURAUD': 'EURAUDc', 'EURCHF': 'EURCHFc', 'EURCAD': 'EURCADc', 'EURNZD': 'EURNZDc', 'GBPCHF': 'GBPCHFc', 'GBPAUD': 'GBPAUDc', 'GBPCAD': 'GBPCADc', 'GBPNZD': 'GBPNZDc', 'AUDJPY': 'AUDJPYc', 'AUDCHF': 'AUDCHFc', 'AUDCAD': 'AUDCADc', 'AUDNZD': 'AUDNZDc', 'CADJPY': 'CADJPYc', 'CHFJPY': 'CHFJPYc', 'NZDJPY': 'NZDJPYc', 'NZDCAD': 'NZDCADc', 'NZDCHF': 'NZDCHFc', 'USDSGD': 'USDSGDc', 'USDHKD': 'USDHKDc', 'USDMXN': 'USDMXNc', 'USDZAR': 'USDZARc', 'USDTRY': 'USDTRYc', 'USDPLN': 'USDPLNc', 'USDCNH': 'USDCNHc', 'BTC': 'BTCUSDc', 'BTCUSD': 'BTCUSDc', 'ETH': 'ETHUSDc', 'ETHUSD': 'ETHUSDc', 'SOL': 'SOLUSDc', 'SOLUSD': 'SOLUSDc', 'XRP': 'XRPUSDc', 'XRPUSD': 'XRPUSDc', 'LTC': 'LTCUSDc', 'LTCUSD': 'LTCUSDc', 'DOGE': 'DOGEUSDc', 'DOGEUSD': 'DOGEUSDc', 'BNBUSD': 'BNBUSDc', 'ADAUSD': 'ADAUSDc', 'LINKUSD': 'LINKUSDc', 'AVAXUSD': 'AVAXUSDc', 'DOTUSD': 'DOTUSDc', 'MATICUSD': 'MATICUSDc', 'TRXUSD': 'TRXUSDc', 'ATOMUSD': 'ATOMUSDc', 'NEARUSD': 'NEARUSDc', 'UNIUSD': 'UNIUSDc', 'US30': 'US30', 'US100': 'US100', 'US500': 'US500', 'DE40': 'DE40', 'UK100': 'UK100', 'JP225': 'JP225', 'AU200': 'AU200', 'FR40': 'FR40', 'EUSTX50': 'EUSTX50', 'HK50': 'HK50', 'USOIL': 'USOIL', 'UKOIL': 'UKOIL', 'NGAS': 'NGAS' };
        const exSymbol = p => { let k = variantBase(p).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (k.endsWith('USDT')) k = k.slice(0, -4); return EX_SYM[k] || EX_SYM[k.replace(/USD$/, '')] || null; };
        const EX_IV = { '1': '1m', '3': '3m', '5': '5m', '15': '15m', '30': '30m', '60': '1h', '240': '4h', 'D': '1d' };
        // v52: indeks TIDAK bisa di-order (Trading API Exness tidak mencakup
        // indeks/saham — server menolak); SOL/DOGE tidak ada di akun demo
        // (502 MARKET_INSTRUMENT_NOT_FOUND) — jangan retry Exness untuknya.
        const EXO_NO_TRADE = new Set(['US30', 'US100', 'US500', 'DE40', 'UK100', 'JP225', 'AU200', 'FR40', 'EUSTX50', 'HK50']);
        const EX_DEMO_MISSING = new Set(['SOLUSDc', 'DOGEUSDc']);
        const isExPair = p => !!exSymbol(p);
        // v52: retry backoff untuk upstream Exness yang kadang tidak stabil
        // (502/401 sesaat lalu 200 — PROBE 2 Des). 400/404/not-configured /
        // MARKET_INSTRUMENT_NOT_FOUND TIDAK di-retry (bukan transient).
        async function exFetch(u) {
            let lastErr = null;
            for (let a = 0; a < 3; a++) {
                try {
                    const r = await fetch(u);
                    const j = await r.json().catch(() => null);
                    if (r.ok) return j;
                    const e = new Error((j && j.error) || ('Exness HTTP ' + r.status));
                    if (r.status === 503 || (j && j.error === 'exness_not_configured')) e.notConfigured = true;
                    if (r.status === 400 || r.status === 404 || e.notConfigured || /MARKET_INSTRUMENT_NOT_FOUND/.test((j && j.error) || '')) throw e;
                    lastErr = e;
                } catch (e) { if (e && (e.notConfigured || /HTTP 40[04]/.test(e.message || '') || /MARKET_INSTRUMENT_NOT_FOUND/.test(e.message || ''))) throw e; lastErr = e; }
                if (a < 2) await new Promise(r => setTimeout(r, a === 0 ? 600 : 1500));
            }
            throw lastErr || new Error('Exness: gagal');
        }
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
                const j = await exFetch(FS_AI + '/ex/quote?symbol=' + encodeURIComponent(exSym));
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
            const j = await exFetch(FS_AI + '/ex/candles?symbol=' + encodeURIComponent(exSym) + '&interval=' + iv + '&count=500');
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
        // v53.41 (perintah Asep 15 Des 2026): chart mulai BERSIH tanpa indikator
        // aktif — MA20/Volume tidak lagi menyala sendiri. Yang mau pakai tinggal
        // klik tombol Indikator lalu pilih. Migrasi sekali di bawah membersihkan
        // pilihan lama yang tersimpan (localStorage + RTDB) supaya semua bersih.
        // v54.25 Bagian A: indikator tambahan, semua dihitung dari candle
        // termuat (indCalc). kind: overlay = di chart utama, osc = panel
        // osilator sendiri (bertumpuk, tidak saling menghapus).
        // param = periode bawaan; overlay ber-param bisa dipasang >1 instans.
        const IND_NEW = [
            ['wma','WMA 20','Tren','overlay','#facc15',20],['hma','HMA 20','Tren','overlay','#4ade80',20],
            ['dema','DEMA 20','Tren','overlay','#f472b6',20],['tema','TEMA 20','Tren','overlay','#c084fc',20],
            ['ichimoku','Ichimoku 9,26,52','Tren','overlay','#e5e7eb',0],['supertrend','Supertrend 10,3','Tren','overlay','#22c55e',10],
            ['psar','Parabolic SAR','Tren','overlay','#f5c542',0],['donchian','Donchian 20','Volatilitas','overlay','#38bdf8',20],
            ['keltner','Keltner 20,2','Volatilitas','overlay','#fb923c',20],['pivot','Pivot Points','Struktur','overlay','#f5c542',0],
            ['fvg','FVG (Fair Value Gap)','ICT/SMC','overlay','#4ade80',0],['ob','Order Block','ICT/SMC','overlay','#f472b6',0],
            ['bos','BOS / CHoCH','ICT/SMC','overlay','#ffffff',0],
            ['atr','ATR 14','Volatilitas','osc','#fb923c',14],['adx','ADX 14','Tren','osc','#f5c542',14],
            ['cci','CCI 20','Momentum','osc','#38bdf8',20],['willr','Williams %R 14','Momentum','osc','#c084fc',14],
            ['roc','ROC 12','Momentum','osc','#4ade80',12],['mom','Momentum 10','Momentum','osc','#f472b6',10],
            ['mfi','MFI 14','Volume','osc','#facc15',14],['obv','OBV','Volume','osc','#38bdf8',0],
            ['cmf','CMF 20','Volume','osc','#4ade80',20],['aroon','Aroon 25','Tren','osc','#22c55e',25],
            ['uo','Ultimate Oscillator','Momentum','osc','#e5e7eb',0],['trix','TRIX 15','Momentum','osc','#fb923c',15],
            ['ppo','PPO 12,26,9','Momentum','osc','#2962ff',0],['kst','KST','Momentum','osc','#f472b6',0],
            ['elder','Elder Ray 13','Momentum','osc','#22c55e',13],
            // v54.26 Bagian A: +43 indikator terhitung dari candle (88/109).
            ['vwma','VWMA 20','Volume','overlay','#f59e0b',20],['alma','ALMA 20','Tren','overlay','#38bdf8',20],
            ['lsma','LSMA 25','Tren','overlay','#a78bfa',25],['smma','SMMA/RMA 20','Tren','overlay','#34d399',20],
            ['mcginley','McGinley 14','Tren','overlay','#f472b6',14],['kama','KAMA 10','Tren','overlay','#facc15',10],
            ['zlema','ZLEMA 20','Tren','overlay','#4ade80',20],['frama','FRAMA 16','Tren','overlay','#fb923c',16],
            ['supersmoother','Super Smoother 10','Tren','overlay','#e5e7eb',10],['heikinsmooth','Heikin Ashi Halus 10','Tren','overlay','#22c55e',10],
            ['envelope','Envelope 20,2%','Volatilitas','overlay','#38bdf8',20],['starc','STARC 6','Volatilitas','overlay','#c084fc',6],
            ['alligator','Alligator','Tren','overlay','#22c55e',0],['ssl','SSL Channel 10','Tren','overlay','#2962ff',10],
            ['gannhilo','Gann HiLo 10','Tren','overlay','#f5c542',10],['zigzag','ZigZag 1%','Struktur','overlay','#ffffff',1],
            ['fractals','Fractals','Struktur','overlay','#f472b6',0],['pivotfib','Pivot Fibonacci','Struktur','overlay','#facc15',0],
            ['pivotcamarilla','Pivot Camarilla','Struktur','overlay','#38bdf8',0],['vwapbands','VWAP Bands','Volume','overlay','#ff9800',0],
            ['bbpctb','Bollinger %B 20','Volatilitas','osc','#a78bfa',20],['bbbw','Bollinger Bandwidth 20','Volatilitas','osc','#c084fc',20],
            ['stochrsi','Stochastic RSI 14','Momentum','osc','#2962ff',14],['tsi','TSI 25,13','Momentum','osc','#4ade80',25],
            ['fisher','Fisher Transform 9','Momentum','osc','#f472b6',9],['dpo','DPO 20','Momentum','osc','#38bdf8',20],
            ['coppock','Coppock','Momentum','osc','#facc15',0],['kdj','KDJ 9','Momentum','osc','#2962ff',9],
            ['rvi','RVI 10','Momentum','osc','#22c55e',10],['vortex','Vortex 14','Tren','osc','#4ade80',14],
            ['cmo','CMO 14','Momentum','osc','#fb923c',14],['choppiness','Choppiness 14','Volatilitas','osc','#e5e7eb',14],
            ['massindex','Mass Index 25','Volatilitas','osc','#f472b6',25],['ulcer','Ulcer Index 14','Volatilitas','osc','#ef5350',14],
            ['stddev','StdDev 20','Volatilitas','osc','#38bdf8',20],['chaikinosc','Chaikin Oscillator','Volume','osc','#f59e0b',0],
            ['adl','Accum/Dist (ADL)','Volume','osc','#38bdf8',0],['nvi','NVI','Volume','osc','#a78bfa',0],
            ['pvi','PVI','Volume','osc','#f472b6',0],['eom','Ease of Movement 14','Volume','osc','#4ade80',14],
            ['forceindex','Force Index 13','Volume','osc','#facc15',13],['ao','Awesome Oscillator','Momentum','osc','#22c55e',0],
            ['demarker','DeMarker 14','Momentum','osc','#fb923c',14],
            // v54.30 Bagian A: +21 indikator terhitung dari candle (109/109).
            ['vidya','VIDYA 9','Tren','overlay','#38bdf8',9],['halftrend','HalfTrend','Tren','overlay','#22c55e',0],
            ['murray','Murray Math Lines','Volatilitas','overlay','#f5c542',0],
            ['pivotwoodie','Pivot Woodie','ICT/SMC','overlay','#fb923c',0],['pivotdemark','Pivot DeMark','ICT/SMC','overlay','#c084fc',0],
            ['po3','PO3 (Power of Three)','ICT/SMC','overlay','#facc15',0],['quarterly','Quarterly Theory','ICT/SMC','overlay','#38bdf8',0],
            ['silverbullet','Silver Bullet','ICT/SMC','overlay','#e5e7eb',0],['mss','MSS (Market Structure Shift)','ICT/SMC','overlay','#ef5350',0],
            ['liqsweep','Liquidity Sweep','ICT/SMC','overlay','#f472b6',0],['premdiscount','Premium / Discount','ICT/SMC','overlay','#a78bfa',0],
            ['killzone','Killzone Sessions','ICT/SMC','overlay','#34d399',0],
            ['schaff','Schaff Trend Cycle','Momentum','osc','#2962ff',0],['smi','SMI (Stochastic Momentum)','Momentum','osc','#38bdf8',0],
            ['qqe','QQE','Momentum','osc','#4ade80',0],['wavetrend','WaveTrend','Momentum','osc','#22c55e',0],
            ['squeeze','Squeeze Momentum','Momentum','osc','#facc15',0],['laguerre','Laguerre RSI','Momentum','osc','#f472b6',0],
            ['connors','Connors RSI','Momentum','osc','#fb923c',0],['rmi','RMI','Momentum','osc','#c084fc',0],
            ['qstick','Qstick 14','Momentum','osc','#e5e7eb',14]
        ];
        const IND_NEW_MAP = {}; IND_NEW.forEach(x => { IND_NEW_MAP[x[0]] = { label: x[1], cat: x[2], kind: x[3], color: x[4], param: x[5] }; });
        const DEFIND = { ma: false, ema: false, rsi: false, vol: false, ema21: false, sma100: false, sma200: false, bb: false, macd: false, stoch: false, vwap: false, vp: false, ma5: false, ma10: false, ma30: false, ma60: false, fp: false };
        IND_NEW.forEach(x => { DEFIND[x[0]] = false; });
        const prefs = Object.assign({ mode: 'mine', tf: '15', pair: 'XAUUSD', chartType: 'candle', layout: 1, theme: 'dark', src: 'ex', ind: Object.assign({}, DEFIND) }, lsGet(PK, {}));
        function normInd() { if (!prefs.ind || typeof prefs.ind !== 'object' || Array.isArray(prefs.ind)) prefs.ind = {}; if (!prefs.indHidden || typeof prefs.indHidden !== 'object') prefs.indHidden = {}; Object.keys(DEFIND).forEach(k => { if (typeof prefs.ind[k] !== 'boolean') prefs.ind[k] = DEFIND[k]; }); if ([1, 2, 4].indexOf(prefs.layout) < 0) prefs.layout = 1; if (prefs.theme !== 'light') prefs.theme = 'dark'; if (['candle','heikin','hollow','line','area','baseline','bars','renko','kagi','linebreak','pf'].indexOf(prefs.chartType) < 0) prefs.chartType = 'candle'; if (['td', 'ex', 'bin', 'cb', 'kr'].indexOf(prefs.src) < 0) prefs.src = 'td'; if (!Array.isArray(prefs.indExtra)) prefs.indExtra = []; prefs.indExtra = prefs.indExtra.filter(x => x && IND_NEW_MAP[x.key] && IND_NEW_MAP[x.key].kind === 'overlay' && IND_NEW_MAP[x.key].param > 0 && isFinite(+x.period) && +x.period >= 2 && +x.period <= 500).slice(0, 12); }
        normInd();
        prefs.mode = 'mine';
        if (!prefs.ind) prefs.ind = Object.assign({}, DEFIND); normInd();
        // v53.41: bersihkan indikator aktif sekali saja (tanda indCleanV1 ikut
        // tersimpan di prefs lokal + RTDB, jadi pilihan klik pengguna sesudahnya
        // tidak dibersihkan lagi).
        function cleanIndOnce() {
            if (prefs.indCleanV1) return false;
            Object.keys(DEFIND).forEach(k => { prefs.ind[k] = false; });
            prefs.indHidden = {};
            prefs.indCleanV1 = true;
            return true;
        }
        if (cleanIndOnce()) lsSet(PK, prefs);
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

        const S = { id: 0, alive: false, tool: 'hand', dr: [], D: [], first: null, prev: null, fresh: false, down: null, color: '#38bdf8', sig: '', saveT: null, maS: null, emaS: null, volS: null, bbU: null, bbM: null, bbL: null, ema21S: null, sma100S: null, sma200S: null, ma5S: null, ma10S: null, ma30S: null, ma60S: null, vwapS: null, vpLines: [], rsiChart: null, rsiS: null, rsiEl: null, oscChart: null, oscS: null, oscS2: null, oscH: null, oscEl: null, oscKind: null, head: null, tick: null, bsEl: null, fpEl: null, ex: null, cb: null, kr: null, vsrc: null, yh: false, alerts: [], undoStack: [], redoStack: [], replay: null, fullD: null, multi: [], multiPoll: null, liqCache: null, liqAt: 0 };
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
                } catch (e) { status('Tersimpan di perangkat (cloud tidak terjangkau)', '#eab308'); }
            } else status('Tersimpan di perangkat (belum login)', '#eab308');
            return arr;
        }
        function persist() {
            const sym = S.sym; lsSet(dkey(sym), S.dr);
            clearTimeout(S.saveT);
            S.saveT = setTimeout(() => {
                const path = rpath(sym); if (!path) return status('Tersimpan di perangkat', '#eab308');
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
        // v54.25: 26 alat gambar (17 lama + 9 baru). Alat multi-titik
        // menyimpan pts[]; a/b tetap titik pertama/kedua demi kompatibilitas.
        const TOOL_LABELS = { hand:'Geser', tl:'Garis Tren', hl:'Garis Horizontal', vl:'Garis Vertikal', rc:'Kotak', sd:'Supply', dm:'Demand', tx:'Teks', fb:'Fib Retracement', fbe:'Fib Extension', fbf:'Fib Fan', fbt:'Fib Time Zone', fbc:'Fib Circles', fbs:'Fib Spiral', fbw:'Fib Wedge', avwap:'Anchored VWAP', fvrp:'Volume Profile', pos:'Posisi Long/Short', chan:'Kanal Paralel', pitch:'Pitchfork', ruler:'Penggaris', elliott:'Elliott Wave', harmonic:'Harmonic XABCD', tri:'Motif Segitiga', arc:'Busur', path:'Kurva Bebas', arrow:'Panah', erase:'Hapus' };
        const DRAW_TOOLS = ['tl','hl','vl','rc','sd','dm','tx','fb','fbe','fbf','fbt','fbc','fbs','fbw','avwap','fvrp','pos','chan','pitch','ruler','elliott','harmonic','tri','arc','path','arrow'];
        const MULTI_PTS = { chan:3, pitch:3, tri:3, elliott:6, harmonic:5 };
        const ptsOf = d => (d.pts && d.pts.length ? d.pts : [d.a, d.b].filter(Boolean));
        function drawOne(g, d, pw) {
            const A = toPx(d.a), B = d.b ? toPx(d.b) : null; if (!A) return;
            g.strokeStyle = g.fillStyle = d.c || '#38bdf8'; g.lineWidth = d.w || 1.6; if ((S.drag && S.drag.d === d) || S.sel === d.id) g.lineWidth = (d.w || 1.6) + 1.4; g.setLineDash([]); g.font = '10px Poppins, sans-serif'; g.textBaseline = 'middle';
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
            } else if (d.t === 'pos' && B) {
                const entry = d.a.price, tp = d.b.price, long = tp >= entry, sl = (d.sl != null ? d.sl : entry - (tp - entry) / 2);
                const yE = A.y, yT = B.y, yS = S.series.priceToCoordinate(sl);
                const x1 = Math.min(A.x, B.x), x2 = Math.max(pw, x1 + 80);
                g.globalAlpha = 0.16; g.fillStyle = '#26a69a'; g.fillRect(x1, Math.min(yE, yT), x2 - x1, Math.abs(yT - yE));
                if (yS != null) { g.fillStyle = '#ef5350'; g.fillRect(x1, Math.min(yE, yS), x2 - x1, Math.abs(yS - yE)); }
                g.globalAlpha = 1; g.strokeStyle = '#ffffff'; g.beginPath(); g.moveTo(x1, yE); g.lineTo(x2, yE); g.stroke();
                g.strokeStyle = '#26a69a'; g.beginPath(); g.moveTo(x1, yT); g.lineTo(x2, yT); g.stroke();
                if (yS != null) { g.strokeStyle = '#ef5350'; g.beginPath(); g.moveTo(x1, yS); g.lineTo(x2, yS); g.stroke(); }
                const rr = Math.abs(entry - sl) > 0 ? Math.abs(tp - entry) / Math.abs(entry - sl) : 0;
                g.fillStyle = '#ffffff'; g.fillText((long ? 'LONG' : 'SHORT') + ' Entry ' + fmtP(entry) + ' · TP ' + fmtP(tp) + ' · SL ' + fmtP(sl) + ' · RR 1:' + rr.toFixed(2) + (d.status ? ' · ' + d.status : ''), x1 + 4, yE - 8);
            } else if (['chan','pitch','ruler','elliott','harmonic','tri','arc','path','arrow'].indexOf(d.t) >= 0) {
                const P = ptsOf(d).map(toPx).filter(Boolean); if (!P.length) return;
                const line = (x1,y1,x2,y2) => { g.beginPath(); g.moveTo(x1,y1); g.lineTo(x2,y2); g.stroke(); };
                const poly = pts => { g.beginPath(); pts.forEach((q,i) => { if (i===0) g.moveTo(q.x,q.y); else g.lineTo(q.x,q.y); }); g.stroke(); };
                const dots = pts => pts.forEach(q => { g.beginPath(); g.arc(q.x,q.y,3,0,7); g.fill(); });
                if (d.t === 'chan' && P.length >= 2) { // A-B garis utama, C menentukan lebar kanal
                    const C = P[2] || { x:P[0].x, y:P[0].y + 40 };
                    const dx = C.x - P[0].x, dy = C.y - P[0].y;
                    g.globalAlpha = 0.12; g.beginPath(); g.moveTo(P[0].x,P[0].y); g.lineTo(P[1].x,P[1].y); g.lineTo(P[1].x+dx,P[1].y+dy); g.lineTo(P[0].x+dx,P[0].y+dy); g.closePath(); g.fill(); g.globalAlpha = 1;
                    line(P[0].x,P[0].y,P[1].x,P[1].y); line(P[0].x+dx,P[0].y+dy,P[1].x+dx,P[1].y+dy);
                    g.setLineDash([4,4]); line(P[0].x+dx/2,P[0].y+dy/2,P[1].x+dx/2,P[1].y+dy/2); g.setLineDash([]);
                    g.fillText('Kanal Paralel', P[0].x+6, P[0].y-8); dots(P);
                } else if (d.t === 'pitch' && P.length >= 2) { // A gagang, B-C dua jangkar; median + paralel lewat B/C
                    const B2 = P[1], C2 = P[2] || { x:P[1].x+40, y:P[1].y };
                    const M = { x:(B2.x+C2.x)/2, y:(B2.y+C2.y)/2 };
                    const vx = M.x-P[0].x, vy = M.y-P[0].y;
                    line(P[0].x,P[0].y,M.x+vx,M.y+vy);
                    line(B2.x,B2.y,B2.x+2*vx,B2.y+2*vy); line(C2.x,C2.y,C2.x+2*vx,C2.y+2*vy);
                    line(B2.x,B2.y,C2.x,C2.y);
                    g.fillText('Pitchfork', P[0].x+6, P[0].y-8); dots(P);
                } else if (d.t === 'ruler' && P.length >= 2) {
                    const a = d.a, b = d.b || ptsOf(d)[1];
                    g.setLineDash([5,4]); line(P[0].x,P[0].y,P[1].x,P[1].y); g.setLineDash([]);
                    line(P[0].x,P[0].y,P[1].x,P[0].y); line(P[1].x,P[0].y,P[1].x,P[1].y);
                    const dp = b.price - a.price, pct = a.price ? dp/Math.abs(a.price)*100 : 0;
                    const bars = Math.round(Math.abs(tIdx(b.time) - tIdx(a.time)));
                    const lbl = 'Penggaris ' + (dp>=0?'+':'') + fmtP(dp) + ' (' + (pct>=0?'+':'') + pct.toFixed(2) + '%) · ' + bars + ' candle';
                    const tw = g.measureText(lbl).width + 10;
                    g.fillStyle = 'rgba(7,6,7,0.9)'; g.fillRect(Math.min(P[1].x+8, Math.max(pw-tw,0)), P[1].y-20, tw, 18);
                    g.strokeStyle = d.c || '#38bdf8'; g.strokeRect(Math.min(P[1].x+8, Math.max(pw-tw,0)), P[1].y-20, tw, 18);
                    g.fillStyle = '#e5e7eb'; g.fillText(lbl, Math.min(P[1].x+13, Math.max(pw-tw,0)+5), P[1].y-11);
                    g.fillStyle = d.c || '#38bdf8'; dots(P);
                } else if (d.t === 'elliott') {
                    poly(P); const names = ['0','1','2','3','4','5'];
                    P.forEach((q,i) => g.fillText(names[i] || String(i), q.x+5, q.y-8)); dots(P);
                    if (P.length > 1) g.fillText('Elliott Wave', P[0].x+6, P[0].y+14);
                } else if (d.t === 'harmonic') {
                    poly(P); const names = ['X','A','B','C','D'];
                    if (P.length >= 4) { g.setLineDash([4,4]); line(P[0].x,P[0].y,P[2].x,P[2].y); line(P[1].x,P[1].y,P[3].x,P[3].y); g.setLineDash([]); }
                    P.forEach((q,i) => g.fillText(names[i] || String(i), q.x+5, q.y-8)); dots(P);
                    if (P.length > 1) g.fillText('Harmonic XABCD', P[0].x+6, P[0].y+14);
                } else if (d.t === 'tri' && P.length >= 2) {
                    const C = P[2] || P[1];
                    g.globalAlpha = 0.12; g.beginPath(); g.moveTo(P[0].x,P[0].y); g.lineTo(P[1].x,P[1].y); g.lineTo(C.x,C.y); g.closePath(); g.fill(); g.globalAlpha = 1;
                    poly([P[0],P[1],C,P[0]]); g.fillText('Motif Segitiga', P[0].x+6, P[0].y-8); dots(P);
                } else if (d.t === 'arc' && P.length >= 2) { // busur setengah elips A-B
                    const cx = (P[0].x+P[1].x)/2, cy = (P[0].y+P[1].y)/2;
                    const rx = Math.max(4, Math.abs(P[1].x-P[0].x)/2), ry = Math.max(4, Math.abs(P[1].y-P[0].y)/2 || rx*0.5);
                    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, Math.PI, 0); g.stroke();
                    g.setLineDash([4,4]); line(P[0].x,P[0].y,P[1].x,P[1].y); g.setLineDash([]);
                    g.fillText('Busur', cx+6, cy-ry-8); dots(P);
                } else if (d.t === 'path') {
                    if (P.length > 1) { g.lineJoin = 'round'; g.lineCap = 'round'; poly(P); }
                    else dots(P);
                } else if (d.t === 'arrow' && P.length >= 2) {
                    line(P[0].x,P[0].y,P[1].x,P[1].y);
                    const ang = Math.atan2(P[1].y-P[0].y, P[1].x-P[0].x), hl = 14;
                    g.beginPath(); g.moveTo(P[1].x,P[1].y);
                    g.lineTo(P[1].x-hl*Math.cos(ang-0.45), P[1].y-hl*Math.sin(ang-0.45));
                    g.lineTo(P[1].x-hl*Math.cos(ang+0.45), P[1].y-hl*Math.sin(ang+0.45));
                    g.closePath(); g.fill(); dots([P[0]]);
                }
            } else if (d.t === 'tx') {
                const label = d.txt || '';
                if (!label) { g.beginPath(); g.arc(A.x, A.y, 3, 0, 7); g.fill(); }
                else { const tw = g.measureText(label).width + 10; g.fillStyle = 'rgba(7,6,7,0.88)'; g.fillRect(A.x + 6, A.y - 10, tw, 18); g.strokeStyle = d.c || '#38bdf8'; g.strokeRect(A.x + 6, A.y - 10, tw, 18); g.fillStyle = '#e5e7eb'; g.fillText(label, A.x + 11, A.y - 1); }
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
            drawEconOverlay(g, pw, h);
            g.restore();
        }

        // ---- v54.26 Bagian C: overlay kalender ekonomi di chart ----
        // Sumber TUNGGAL: localStorage fs_econ_events_v1 yang ditulis Journal
        // (event High saja). Tidak ada data = tidak ada penanda, tidak ada
        // event karangan. Toggle: fs_econ_overlay_v1 ('0' = mati, selain itu nyala).
        const ECON_LS = 'fs_econ_events_v1', ECON_TOGGLE_LS = 'fs_econ_overlay_v1';
        function econOn() { try { return localStorage.getItem(ECON_TOGGLE_LS) !== '0'; } catch (e) { return true; } }
        function setEconOn(on) { try { localStorage.setItem(ECON_TOGGLE_LS, on ? '1' : '0'); } catch (e) {} S.sig = ''; if (S.alive) draw(); syncEconToggleBtn(); }
        let _econRaw = null, _econCache = [];
        function econEvents() {
            let raw = null; try { raw = localStorage.getItem(ECON_LS); } catch (e) {}
            if (raw === _econRaw) return _econCache;
            _econRaw = raw; _econCache = [];
            if (!raw) return _econCache;
            try {
                const j = JSON.parse(raw);
                if (!j || j.version !== 1 || !Array.isArray(j.events)) return _econCache;
                _econCache = j.events.filter(ev => ev && isFinite(+ev.time) && +ev.time > 0 && String(ev.impact || '').toLowerCase() === 'high' && String(ev.title || '').trim())
                    .map(ev => ({ time: +ev.time, title: String(ev.title).trim(), country: String(ev.country || '').trim() }))
                    .sort((a, b) => a.time - b.time);
            } catch (e) { _econCache = []; }
            return _econCache;
        }
        function drawEconOverlay(g, pw, h) {
            S.econDrawn = [];
            if (!econOn() || !S.D || S.D.length < 2 || !S.chart) return;
            const t0 = S.D[0].time, t1 = S.D[S.D.length - 1].time;
            const evs = econEvents().filter(ev => ev.time >= t0 && ev.time <= t1);
            evs.forEach((ev, i) => {
                let x = null; try { x = S.chart.timeScale().logicalToCoordinate(tIdx(ev.time)); } catch (e) {}
                if (x == null || x < 0 || x > pw) return;
                g.save();
                g.setLineDash([5, 4]); g.strokeStyle = 'rgba(225,29,46,0.85)'; g.lineWidth = 1.4;
                g.beginPath(); g.moveTo(x, 26); g.lineTo(x, h - 30); g.stroke(); g.setLineDash([]);
                const short = (ev.country ? ev.country + ' ' : '') + (ev.title.length > 30 ? ev.title.slice(0, 29) + '…' : ev.title);
                g.font = '600 10px Poppins, sans-serif';
                const tw = g.measureText(short).width + 12;
                const bx = Math.max(50, Math.min(pw - tw - 2, x - tw / 2)); // 50 = hindari kolom alat gambar kiri
                const by = 28 + (i % 3) * 21;
                g.fillStyle = 'rgba(60,8,14,0.94)'; g.strokeStyle = '#E11D2E'; g.lineWidth = 1;
                g.beginPath();
                if (g.roundRect) g.roundRect(bx, by, tw, 18, 5); else g.rect(bx, by, tw, 18);
                g.fill(); g.stroke();
                g.fillStyle = '#fecdd3'; g.textBaseline = 'middle'; g.fillText(short, bx + 6, by + 9);
                g.restore();
                S.econDrawn.push({ time: ev.time, title: ev.title, country: ev.country, x: Math.round(x) });
            });
        }
        function syncEconToggleBtn() {
            const b = document.getElementById('fsc-econ-toggle'); if (!b) return;
            const n = econEvents().length;
            b.textContent = 'Penanda kalender (High): ' + (econOn() ? 'Nyala' : 'Mati');
            b.setAttribute('aria-pressed', String(econOn()));
            const note = document.getElementById('fsc-econ-note');
            if (note) note.textContent = n ? (n + ' event High tersimpan dari Journal — penanda merah tampil pada waktu event di dalam rentang candle.') : 'Belum ada data kalender tersimpan. Buka Journal → Kalender Ekonomi dulu supaya event High dimuat; chart tidak mengarang event.';
        }
        function loop() {
            if (!S.alive) return;
            if (!S.el.isConnected) { S.alive = false; return; }
            try {
                const ts = S.chart.timeScale(), last = S.D[S.D.length - 1] || { close: 1 };
                let _econSig = ''; try { _econSig = (localStorage.getItem(ECON_TOGGLE_LS) || '') + ':' + ((localStorage.getItem(ECON_LS) || '').length); } catch (e) {}
                const sig = [ts.logicalToCoordinate(0), ts.logicalToCoordinate(100), S.series.priceToCoordinate(last.close), S.series.priceToCoordinate(last.close * 1.05), S.el.clientWidth, S.el.clientHeight, S.dr.length, S.dr.map(d => d.id).join(','), _econSig].join('|');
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
            out.push({ time: S.D[p].time, value: l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l) });
            for (let i = p + 1; i < S.D.length; i++) { const d = S.D[i].close - S.D[i - 1].close; g = (g * (p - 1) + Math.max(d, 0)) / p; l = (l * (p - 1) + Math.max(-d, 0)) / p; out.push({ time: S.D[i].time, value: l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l) }); }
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

        // ---- v54.24: 11 tipe chart sama APK, semua dihitung dari candle asli ----
        const CTYPE_LABEL={candle:'Candle',heikin:'Heikin Ashi',hollow:'Hollow',line:'Garis',area:'Area',baseline:'Baseline',bars:'Batang',renko:'Renko',kagi:'Kagi',linebreak:'Line Break',pf:'Point & Figure'};
        function atrOf(data,p){p=p||14;if(!data||data.length<2)return 0;let sum=0,c=0;for(let i=Math.max(1,data.length-p);i<data.length;i++){const tr=Math.max(data[i].high-data[i].low,Math.abs(data[i].high-data[i-1].close),Math.abs(data[i].low-data[i-1].close));sum+=tr;c++;}return c?sum/c:0;}
        function seqTimes(rows){let last=-Infinity;rows.forEach(r=>{if(!(r.time>last))r.time=last+1;last=r.time;});return rows;}
        function renkoData(data){if(!data.length)return[];const box=atrOf(data)*0.5||Math.abs(data[data.length-1].close)*0.001||1;let base=data[0].close;const out=[];data.forEach(c=>{let guard=0;while(c.close>=base+box&&guard++<200){out.push({time:c.time,open:base,high:base+box,low:base,close:base+box});base+=box;}guard=0;while(c.close<=base-box&&guard++<200){out.push({time:c.time,open:base,high:base,low:base-box,close:base-box});base-=box;}});if(!out.length)out.push({time:data[data.length-1].time,open:base,high:Math.max(base,data[data.length-1].close),low:Math.min(base,data[data.length-1].close),close:data[data.length-1].close});return seqTimes(out.slice(-500));}
        function kagiData(data){if(!data.length)return[];const rev=atrOf(data)*0.5||Math.abs(data[data.length-1].close)*0.001||1;let dir=0,ext=data[0].close;const out=[{time:data[0].time,value:ext}];data.forEach(c=>{if(dir>=0){if(c.close>ext){ext=c.close;out[out.length-1]={time:c.time,value:ext};}else if(ext-c.close>=rev){out.push({time:c.time,value:c.close});dir=-1;ext=c.close;}}else{if(c.close<ext){ext=c.close;out[out.length-1]={time:c.time,value:ext};}else if(c.close-ext>=rev){out.push({time:c.time,value:c.close});dir=1;ext=c.close;}}});return seqTimes(out);}
        function lineBreakData(data){const bricks=[];data.forEach(c=>{if(!bricks.length){if(c.close!==c.open)bricks.push({time:c.time,open:c.open,high:Math.max(c.open,c.close),low:Math.min(c.open,c.close),close:c.close});return;}const last=bricks[bricks.length-1],up=last.close>last.open;const ref=bricks.slice(-3);const hi=Math.max.apply(null,ref.map(b=>Math.max(b.open,b.close))),lo=Math.min.apply(null,ref.map(b=>Math.min(b.open,b.close)));if(up&&c.close>last.close)bricks.push({time:c.time,open:last.close,high:c.close,low:last.close,close:c.close});else if(!up&&c.close<last.close)bricks.push({time:c.time,open:last.close,high:last.close,low:c.close,close:c.close});else if(up&&c.close<lo)bricks.push({time:c.time,open:last.close,high:last.close,low:c.close,close:c.close});else if(!up&&c.close>hi)bricks.push({time:c.time,open:last.close,high:c.close,low:last.close,close:c.close});});return seqTimes(bricks.slice(-500));}
        function pfData(data){if(!data.length)return[];const box=atrOf(data)*0.5||Math.abs(data[data.length-1].close)*0.001||1;let dir=0,colStart=data[0].close,ext=data[0].close;const cols=[];data.forEach(c=>{if(dir===0){if(c.close>=colStart+box){dir=1;ext=c.close;}else if(c.close<=colStart-box){dir=-1;ext=c.close;}}else if(dir>0){if(c.close>ext)ext=c.close;else if(ext-c.close>=3*box){cols.push({time:c.time,open:colStart,high:ext,low:colStart,close:ext});colStart=ext;dir=-1;ext=c.close;}}else{if(c.close<ext)ext=c.close;else if(c.close-ext>=3*box){cols.push({time:c.time,open:colStart,high:colStart,low:ext,close:ext});colStart=ext;dir=1;ext=c.close;}}});const last=data[data.length-1];cols.push({time:last.time,open:colStart,high:Math.max(colStart,ext),low:Math.min(colStart,ext),close:ext});return seqTimes(cols.slice(-500));}
        function seriesDataFor(){const t=prefs.chartType;if(t==='heikin')return dispCandles(heikinData(S.D));if(t==='renko')return renkoData(S.D);if(t==='linebreak')return lineBreakData(S.D);if(t==='pf')return pfData(S.D);if(t==='kagi')return kagiData(S.D);if(t==='line'||t==='area'||t==='baseline')return dispCandles(S.D).map(c=>({time:c.time,value:c.close}));return dispCandles(S.D);}
        function refreshMainSeries(){if(S.series&&S.D.length){try{S.series.setData(seriesDataFor());}catch(e){}}}
        function fitMainRange(){try{const n=seriesDataFor().length;if(n>5)S.chart.timeScale().setVisibleLogicalRange({from:Math.max(0,n-90),to:n+10});}catch(e){}}
        function makeMainSeries() {
            if (S.series) { try { S.chart.removeSeries(S.series); } catch (e) {} S.series = null; }
            const t = prefs.chartType;
            const _lc = S.D[S.D.length - 1]; const _plc = _lc && _lc.close >= _lc.open ? '#26a69a' : '#ef5350'; S._plCol = _plc;
            if (t === 'line' || t === 'kagi') S.series = S.chart.addLineSeries({ color: '#ffffff', lineWidth: 2, priceLineColor: '#E11D2E', priceLineStyle: 0, lastValueVisible: true });
            else if (t === 'area') S.series = S.chart.addAreaSeries({ topColor: 'rgba(225,29,46,0.35)', bottomColor: 'rgba(225,29,46,0.02)', lineColor: '#E11D2E', lineWidth: 2, priceLineColor: '#E11D2E', priceLineStyle: 0, lastValueVisible: true });
            else if (t === 'baseline') S.series = S.chart.addBaselineSeries({ baseValue: { type: 'price', price: S.D.length ? S.D[0].close : 0 }, topLineColor: '#26a69a', topFillColor1: 'rgba(38,166,154,0.28)', topFillColor2: 'rgba(38,166,154,0.02)', bottomLineColor: '#ef5350', bottomFillColor1: 'rgba(239,83,80,0.02)', bottomFillColor2: 'rgba(239,83,80,0.28)', lineWidth: 2, priceLineColor: '#E11D2E', lastValueVisible: true });
            else if (t === 'bars') S.series = S.chart.addBarSeries({ upColor: '#26a69a', downColor: '#ef5350', lastValueVisible: true, priceLineStyle: 0, priceLineColor: _plc });
            else if (t === 'hollow') S.series = S.chart.addCandlestickSeries({ upColor: 'rgba(0,0,0,0)', downColor: '#ef5350', wickUpColor: '#26a69a', wickDownColor: '#ef5350', borderVisible: true, borderUpColor: '#26a69a', borderDownColor: '#ef5350', lastValueVisible: true, priceLineStyle: 0, priceLineColor: _plc });
            else S.series = S.chart.addCandlestickSeries({ upColor: '#26a69a', downColor: '#ef5350', wickUpColor: '#26a69a', wickDownColor: '#ef5350', borderVisible: false, lastValueVisible: true, priceLineStyle: 0, priceLineColor: _plc });
            S.series.setData(seriesDataFor());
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
        function headSuffix() { const src = S.proxy ? ' · ' + S.proxy : (S.srcLabel ? ' · ' + S.srcLabel : ''); const upd = S._updAt ? ' · ' + fmtClock(S._updAt) : ''; const cl = S._clamped ? ' · skala: wick ekstrem dipangkas' : ''; const st = S._stale ? ' · data tertinggal' : ''; return src + upd + cl + st; }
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
                g.fillStyle = 'rgba(7,6,7,0.92)'; g.strokeStyle = '#eab308'; g.lineWidth = 1;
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
                    if (!S.alive || !S.D.length) return;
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
            if (!S.D.length) return;
            const L = S.D[S.D.length - 1];
            // v4.6: garis harga saat ini SOLID + warna ikut arah candle terakhir
            try { const col = L.close >= L.open ? '#26a69a' : '#ef5350'; if (S._plCol !== col && S.series) { S._plCol = col; S.series.applyOptions({ priceLineStyle: 0, priceLineColor: col }); } } catch (e) {}
            let chg = null; if (S.tick && S.tick.pc) chg = (S.tick.p / S.tick.pc - 1) * 100;
            const chgHtml = chg === null ? '' : ' <span style="color:' + (chg >= 0 ? '#22c55e' : '#ef4444') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '% 24j</span>';
            if (!S._xhHover && !S._xhManual && S.head) S.head.innerHTML = '<b style="color:' + (prefs.theme === 'light' ? '#b8860b' : '#f5c542') + '">' + (S.disp || S.sym) + '</b> <b style="font-size:15px">' + fmtP(L.close) + '</b>' + chgHtml + ' <span style="color:#9ca3af">' + ohlcText(L) + '</span><span style="color:#9ca3af">' + headSuffix() + '</span> ' + FSFeed.pillHtml('chart');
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
                    return '<div style="display:flex;align-items:center;gap:5px;padding:2px 0;border-bottom:1px solid #1C1714"><span style="color:#9ca3af;flex:none;width:34px">' + hh + '</span><span style="flex:none;width:56px;text-align:right">' + fmtP(r.close) + '</span><span style="flex:1;height:10px;background:#141110;border-radius:3px;overflow:hidden"><span style="display:block;height:100%;width:' + w + '%;background:' + col + '"></span></span><span style="flex:none;width:64px;text-align:right;color:#22c55e">▲' + r.buy.toFixed(2) + '</span><span style="flex:none;width:64px;text-align:right;color:#ef4444">▼' + r.sell.toFixed(2) + '</span><span style="flex:none;width:56px;text-align:right;color:' + col + '">' + (r.delta >= 0 ? '+' : '') + r.delta.toFixed(2) + '</span></div>';
                }).join('');
            const mir = document.getElementById('fsc-fp-mirror'); if (mir) { mir.innerHTML = el.innerHTML; mir.style.display = el.style.display; }
        }
        // ---- v54.25: mesin indikator tambahan (semua dari candle S.D) ----
        const IND_CAT = { ma5:'Tren', ma10:'Tren', ma30:'Tren', ma60:'Tren', ma:'Tren', ema:'Tren', ema21:'Tren', sma100:'Tren', sma200:'Tren', bb:'Volatilitas', vwap:'Volume', vol:'Volume', rsi:'Momentum', macd:'Momentum', stoch:'Momentum', vp:'Volume', fp:'Volume' };
        IND_NEW.forEach(x => { IND_CAT[x[0]] = x[2]; });
        const VOL_IND = ['mfi','obv','cmf','vwma','vwapbands','chaikinosc','adl','nvi','pvi','eom','forceindex'];
        function smaArr(vals, p) { const out = new Array(vals.length).fill(null); let s = 0, n = 0; for (let i = 0; i < vals.length; i++) { if (vals[i] != null) { s += vals[i]; n++; } if (i >= p && vals[i - p] != null) { s -= vals[i - p]; n--; } if (i >= p - 1 && n === p) out[i] = s / p; } return out; }
        function wmaArr(vals, p) { const out = new Array(vals.length).fill(null); const den = p * (p + 1) / 2; for (let i = p - 1; i < vals.length; i++) { let s = 0, ok = true; for (let j = 0; j < p; j++) { const v = vals[i - p + 1 + j]; if (v == null) { ok = false; break; } s += v * (j + 1); } if (ok) out[i] = s / den; } return out; }
        function trArr(D) { return D.map((c, i) => i === 0 ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - D[i - 1].close), Math.abs(c.low - D[i - 1].close))); }
        function atrArr(D, p) { const tr = trArr(D), out = new Array(D.length).fill(null); if (D.length <= p) return out; let a = 0; for (let i = 1; i <= p; i++) a += tr[i]; a /= p; out[p] = a; for (let i = p + 1; i < D.length; i++) { a = (a * (p - 1) + tr[i]) / p; out[i] = a; } return out; }
        function toPts(D, vals, shift) { const out = []; const step = D.length > 1 ? (D[D.length - 1].time - D[D.length - 2].time) : iv(); for (let i = 0; i < D.length; i++) { if (vals[i] == null || !isFinite(vals[i])) continue; const j = i + (shift || 0); const t = j >= 0 && j < D.length ? D[j].time : D[i].time + (shift || 0) * step; out.push({ time: t, value: vals[i] }); } return out; }
        function lastVal(vals) { for (let i = vals.length - 1; i >= 0; i--) if (vals[i] != null && isFinite(vals[i])) return vals[i]; return null; }
        // Mengembalikan {lines:[{data,color,width,style}], hist:[], priceLines:[{price,color,title}], value}
        function indCalc(k, D, period) {
            D = D || S.D; const empty = { lines: [], hist: [], priceLines: [], value: null };
            if (!D || D.length < 3) return empty;
            // Candle NaN/rusak dibuang dari hitungan (bukan diganti karangan):
            // garis hanya dari candle berhingga; kurang dari 3 = jujur kosong.
            D = D.filter(c => c && isFinite(c.time) && isFinite(c.open) && isFinite(c.high) && isFinite(c.low) && isFinite(c.close));
            if (D.length < 3) return empty;
            const C = D.map(c => c.close), H = D.map(c => c.high), L = D.map(c => c.low), V = D.map(c => Math.max(0, c.volume || 0));
            const meta = IND_NEW_MAP[k]; const p = period && +period >= 2 ? Math.round(+period) : (meta ? meta.param : 0);
            const line = (vals, color, width, style, shift) => ({ data: toPts(D, vals, shift), color: color || (meta && meta.color) || '#38bdf8', width: width || 1, style: style || 0 });
            const one = vals => ({ lines: [line(vals)], hist: [], priceLines: [], value: lastVal(vals) });
            const totalVol = V.reduce((a, b) => a + b, 0);
            try {
                if (k === 'ma' || k === 'ma5' || k === 'ma10' || k === 'ma30' || k === 'ma60' || k === 'sma100' || k === 'sma200') return one(smaArr(C, { ma:20, ma5:5, ma10:10, ma30:30, ma60:60, sma100:100, sma200:200 }[k]));
                if (k === 'ema' || k === 'ema21') return one(calcEMAArr(C, k === 'ema' ? 50 : 21));
                if (k === 'rsi') { const r = rsiData(14); return { lines: [{ data: r, color: '#d4af37', width: 1 }], hist: [], priceLines: [], value: r.length ? r[r.length - 1].value : null }; }
                if (k === 'macd') { const m = calcMACD(D); return { lines: [{ data: m.line, color: '#2962ff', width: 2 }, { data: m.signal, color: '#ff6d00', width: 1 }], hist: m.hist, priceLines: [], value: m.line.length ? m.line[m.line.length - 1].value : null }; }
                if (k === 'stoch') { const st = calcStoch(D, 14, 3); return { lines: [{ data: st.k, color: '#2962ff', width: 2 }, { data: st.d, color: '#ff6d00', width: 1 }], hist: [], priceLines: [], value: st.k.length ? st.k[st.k.length - 1].value : null }; }
                if (k === 'bb') { const bb = calcBB(D, 20, 2); return { lines: [{ data: bb.up, color: 'rgba(126,87,194,0.75)' }, { data: bb.mid, color: 'rgba(126,87,194,0.45)', style: 2 }, { data: bb.low, color: 'rgba(126,87,194,0.75)' }], hist: [], priceLines: [], value: bb.mid.length ? bb.mid[bb.mid.length - 1].value : null }; }
                if (k === 'vwap') { const v = calcVWAP(D); return { lines: [{ data: v, color: '#ff9800', width: 2, style: 2 }], hist: [], priceLines: [], value: v.length ? v[v.length - 1].value : null }; }
                if (k === 'vol') return { lines: [], hist: D.map(c => ({ time: c.time, value: c.volume || 0, color: c.close >= c.open ? 'rgba(38,166,154,0.5)' : 'rgba(239,83,80,0.5)' })), priceLines: [], value: V[V.length - 1] };
                if (k === 'vp') { const vp = calcVP(D); return vp ? { lines: [], hist: [], priceLines: [{ price: vp.poc, color: '#f5c542', title: 'POC' }, { price: vp.vah, color: '#38bdf8', title: 'VAH' }, { price: vp.val, color: '#38bdf8', title: 'VAL' }], value: vp.poc } : empty; }
                if (k === 'fp') { const last = D[D.length - 1]; if (last.takerBuyVol == null) return empty; const d = 2 * (+last.takerBuyVol || 0) - (+last.volume || 0); return { lines: [], hist: [], priceLines: [], value: d }; }
                if (VOL_IND.indexOf(k) >= 0 && !totalVol) return empty; // volume 0 (mis. Twelve Data): jujur kosong
                if (k === 'wma') return one(wmaArr(C, p));
                if (k === 'hma') { const half = Math.max(2, Math.round(p / 2)), sq = Math.max(2, Math.round(Math.sqrt(p))); const wHalf = wmaArr(C, half), wFull = wmaArr(C, p); const raw = C.map((_, i) => (wHalf[i] == null || wFull[i] == null) ? null : 2 * wHalf[i] - wFull[i]); return one(wmaArr(raw, sq)); }
                if (k === 'dema') { const e1 = calcEMAArr(C, p), e2 = calcEMAArr(e1, p); return one(C.map((_, i) => 2 * e1[i] - e2[i])); }
                if (k === 'tema') { const e1 = calcEMAArr(C, p), e2 = calcEMAArr(e1, p), e3 = calcEMAArr(e2, p); return one(C.map((_, i) => 3 * e1[i] - 3 * e2[i] + e3[i])); }
                if (k === 'ichimoku') {
                    const mid = (arrH, arrL, pp) => D.map((_, i) => { if (i < pp - 1) return null; let hh = -Infinity, ll = Infinity; for (let j = 0; j < pp; j++) { hh = Math.max(hh, H[i - j]); ll = Math.min(ll, L[i - j]); } return (hh + ll) / 2; });
                    const ten = mid(H, L, 9), kij = mid(H, L, 26), senB = mid(H, L, 52);
                    const senA = D.map((_, i) => (ten[i] == null || kij[i] == null) ? null : (ten[i] + kij[i]) / 2);
                    return { lines: [line(ten, '#2962ff'), line(kij, '#ef5350'), line(senA, 'rgba(38,166,154,0.8)', 1, 0, 26), line(senB, 'rgba(239,83,80,0.8)', 1, 0, 26), line(C, 'rgba(229,231,235,0.55)', 1, 2, -26)], hist: [], priceLines: [], value: lastVal(kij) };
                }
                if (k === 'supertrend') {
                    const atr = atrArr(D, p), mult = 3, up = new Array(D.length).fill(null), dn = new Array(D.length).fill(null);
                    let fUp = null, fDn = null, dir = 1;
                    for (let i = 0; i < D.length; i++) { if (atr[i] == null) continue; const hl2 = (H[i] + L[i]) / 2; let bUp = hl2 + mult * atr[i], bDn = hl2 - mult * atr[i];
                        if (fUp == null) { fUp = bUp; fDn = bDn; }
                        fUp = (bUp < fUp || C[i - 1] > fUp) ? bUp : fUp;
                        fDn = (bDn > fDn || C[i - 1] < fDn) ? bDn : fDn;
                        if (dir === 1 && C[i] < fDn) dir = -1; else if (dir === -1 && C[i] > fUp) dir = 1;
                        if (dir === 1) up[i] = fDn; else dn[i] = fUp; }
                    const vals = D.map((_, i) => up[i] != null ? up[i] : dn[i]);
                    return { lines: [line(up, '#22c55e', 2), line(dn, '#ef5350', 2)], hist: [], priceLines: [], value: lastVal(vals) };
                }
                if (k === 'psar') {
                    const out = new Array(D.length).fill(null); let upTrend = C[1] >= C[0], sar = upTrend ? L[0] : H[0], ep = upTrend ? H[0] : L[0], af = 0.02;
                    for (let i = 1; i < D.length; i++) {
                        sar = sar + af * (ep - sar);
                        if (upTrend) { sar = Math.min(sar, L[i - 1], i > 1 ? L[i - 2] : L[i - 1]); if (L[i] < sar) { upTrend = false; sar = ep; ep = L[i]; af = 0.02; } else if (H[i] > ep) { ep = H[i]; af = Math.min(0.2, af + 0.02); } }
                        else { sar = Math.max(sar, H[i - 1], i > 1 ? H[i - 2] : H[i - 1]); if (H[i] > sar) { upTrend = true; sar = ep; ep = H[i]; af = 0.02; } else if (L[i] < ep) { ep = L[i]; af = Math.min(0.2, af + 0.02); } }
                        out[i] = sar;
                    }
                    return one(out);
                }
                if (k === 'donchian') {
                    const up = [], dn = [], md = [];
                    for (let i = 0; i < D.length; i++) { if (i < p - 1) { up.push(null); dn.push(null); md.push(null); continue; } let hh = -Infinity, ll = Infinity; for (let j = 0; j < p; j++) { hh = Math.max(hh, H[i - j]); ll = Math.min(ll, L[i - j]); } up.push(hh); dn.push(ll); md.push((hh + ll) / 2); }
                    return { lines: [line(up, '#38bdf8'), line(md, 'rgba(56,189,248,0.45)', 1, 2), line(dn, '#38bdf8')], hist: [], priceLines: [], value: lastVal(md) };
                }
                if (k === 'keltner') {
                    const ema = calcEMAArr(C, p), atr = atrArr(D, 10);
                    const up = D.map((_, i) => atr[i] == null ? null : ema[i] + 2 * atr[i]);
                    const dn = D.map((_, i) => atr[i] == null ? null : ema[i] - 2 * atr[i]);
                    return { lines: [line(up, '#fb923c'), line(ema, 'rgba(251,146,60,0.5)', 1, 2), line(dn, '#fb923c')], hist: [], priceLines: [], value: lastVal(ema) };
                }
                if (k === 'pivot') {
                    const days = {}; D.forEach(c => { const d = new Date(c.time * 1000).toISOString().slice(0, 10); if (!days[d]) days[d] = { h: c.high, l: c.low, c: c.close }; const x = days[d]; x.h = Math.max(x.h, c.high); x.l = Math.min(x.l, c.low); x.c = c.close; });
                    const keys = Object.keys(days).sort(); if (keys.length < 2) return empty;
                    const pv = days[keys[keys.length - 2]], P = (pv.h + pv.l + pv.c) / 3, R1 = 2 * P - pv.l, S1 = 2 * P - pv.h, R2 = P + (pv.h - pv.l), S2 = P - (pv.h - pv.l), R3 = pv.h + 2 * (P - pv.l), S3 = pv.l - 2 * (pv.h - P);
                    return { lines: [], hist: [], priceLines: [{ price: P, color: '#f5c542', title: 'PP Klasik' }, { price: R1, color: '#ef5350', title: 'R1' }, { price: R2, color: '#ef5350', title: 'R2' }, { price: R3, color: '#ef5350', title: 'R3' }, { price: S1, color: '#22c55e', title: 'S1' }, { price: S2, color: '#22c55e', title: 'S2' }, { price: S3, color: '#22c55e', title: 'S3' }], value: P };
                }
                if (k === 'fvg') {
                    let zone = null;
                    for (let i = 2; i < D.length; i++) {
                        if (L[i] > H[i - 2]) zone = { lo: H[i - 2], hi: L[i], bull: true };
                        else if (H[i] < L[i - 2]) zone = { lo: H[i], hi: L[i - 2], bull: false };
                    }
                    if (!zone) return empty;
                    const col = zone.bull ? '#22c55e' : '#ef5350';
                    return { lines: [], hist: [], priceLines: [{ price: zone.hi, color: col, title: 'FVG ' + (zone.bull ? 'Bull' : 'Bear') }, { price: zone.lo, color: col, title: 'FVG' }], value: (zone.hi + zone.lo) / 2 };
                }
                if (k === 'ob') {
                    // Order Block sederhana terdefinisi: candle berlawanan terakhir
                    // sebelum close menembus high/low 10 candle sebelumnya (BOS).
                    let zone = null;
                    for (let i = 10; i < D.length; i++) {
                        let hh = -Infinity, ll = Infinity; for (let j = 1; j <= 10; j++) { hh = Math.max(hh, H[i - j]); ll = Math.min(ll, L[i - j]); }
                        if (C[i] > hh) { for (let j = i - 1; j >= Math.max(0, i - 10); j--) if (C[j] < D[j].open) { zone = { lo: L[j], hi: H[j], bull: true }; break; } }
                        else if (C[i] < ll) { for (let j = i - 1; j >= Math.max(0, i - 10); j--) if (C[j] > D[j].open) { zone = { lo: L[j], hi: H[j], bull: false }; break; } }
                    }
                    if (!zone) return empty;
                    const col = zone.bull ? '#22c55e' : '#ef5350';
                    return { lines: [], hist: [], priceLines: [{ price: zone.hi, color: col, title: 'OB ' + (zone.bull ? 'Bull' : 'Bear') }, { price: zone.lo, color: col, title: 'OB' }], value: (zone.hi + zone.lo) / 2 };
                }
                if (k === 'bos') {
                    let lastSH = null, lastSL = null, dir = 0, ev = null;
                    for (let i = 2; i < D.length; i++) {
                        const j = i - 2;
                        if (j >= 2 && H[j] > H[j - 1] && H[j] > H[j - 2] && H[j] > H[j + 1] && H[j] > H[j + 2]) lastSH = H[j];
                        if (j >= 2 && L[j] < L[j - 1] && L[j] < L[j - 2] && L[j] < L[j + 1] && L[j] < L[j + 2]) lastSL = L[j];
                        if (lastSH != null && C[i] > lastSH) { ev = { level: lastSH, type: dir === -1 ? 'CHoCH' : 'BOS', bull: true }; dir = 1; lastSH = null; }
                        else if (lastSL != null && C[i] < lastSL) { ev = { level: lastSL, type: dir === 1 ? 'CHoCH' : 'BOS', bull: false }; dir = -1; lastSL = null; }
                    }
                    if (!ev) return empty;
                    return { lines: [], hist: [], priceLines: [{ price: ev.level, color: ev.bull ? '#22c55e' : '#ef5350', title: ev.type + (ev.bull ? ' ↑' : ' ↓') }], value: ev.level };
                }
                if (k === 'atr') return one(atrArr(D, p));
                if (k === 'adx') {
                    const tr = trArr(D), pdm = new Array(D.length).fill(0), mdm = new Array(D.length).fill(0);
                    for (let i = 1; i < D.length; i++) { const up = H[i] - H[i - 1], dn = L[i - 1] - L[i]; pdm[i] = (up > dn && up > 0) ? up : 0; mdm[i] = (dn > up && dn > 0) ? dn : 0; }
                    const smooth = arr => { const out = new Array(D.length).fill(null); if (D.length <= p) return out; let s = 0; for (let i = 1; i <= p; i++) s += arr[i]; out[p] = s; for (let i = p + 1; i < D.length; i++) { s = s - s / p + arr[i]; out[i] = s; } return out; };
                    const sTr = smooth(tr), sP = smooth(pdm), sM = smooth(mdm);
                    const pdi = D.map((_, i) => (sTr[i] && sP[i] != null) ? 100 * sP[i] / sTr[i] : null);
                    const mdi = D.map((_, i) => (sTr[i] && sM[i] != null) ? 100 * sM[i] / sTr[i] : null);
                    const dx = D.map((_, i) => (pdi[i] == null || mdi[i] == null || (pdi[i] + mdi[i]) === 0) ? null : 100 * Math.abs(pdi[i] - mdi[i]) / (pdi[i] + mdi[i]));
                    const adx = new Array(D.length).fill(null); let seed = [];
                    for (let i = 0; i < D.length; i++) { if (dx[i] == null) continue; if (adx[i - 1] == null) { seed.push(dx[i]); if (seed.length === p) adx[i] = seed.reduce((a, b) => a + b, 0) / p; } else adx[i] = (adx[i - 1] * (p - 1) + dx[i]) / p; }
                    return { lines: [line(adx, '#f5c542', 2), line(pdi, '#22c55e'), line(mdi, '#ef5350')], hist: [], priceLines: [], value: lastVal(adx) };
                }
                if (k === 'cci') {
                    const tp = D.map(c => (c.high + c.low + c.close) / 3), ma = smaArr(tp, p);
                    const out = D.map((_, i) => { if (ma[i] == null) return null; let md = 0; for (let j = 0; j < p; j++) md += Math.abs(tp[i - j] - ma[i]); md /= p; return md === 0 ? 0 : (tp[i] - ma[i]) / (0.015 * md); });
                    return one(out);
                }
                if (k === 'willr') {
                    const out = D.map((_, i) => { if (i < p - 1) return null; let hh = -Infinity, ll = Infinity; for (let j = 0; j < p; j++) { hh = Math.max(hh, H[i - j]); ll = Math.min(ll, L[i - j]); } return hh === ll ? -50 : -100 * (hh - C[i]) / (hh - ll); });
                    return one(out);
                }
                if (k === 'roc') return one(D.map((_, i) => i < p || !C[i - p] ? null : (C[i] / C[i - p] - 1) * 100));
                if (k === 'mom') return one(D.map((_, i) => i < p ? null : C[i] - C[i - p]));
                if (k === 'mfi') {
                    const tp = D.map(c => (c.high + c.low + c.close) / 3);
                    const out = D.map((_, i) => { if (i < p) return null; let pos = 0, neg = 0; for (let j = i - p + 1; j <= i; j++) { const mf = tp[j] * V[j]; if (tp[j] > tp[j - 1]) pos += mf; else if (tp[j] < tp[j - 1]) neg += mf; } return neg === 0 ? (pos === 0 ? 50 : 100) : 100 - 100 / (1 + pos / neg); });
                    return one(out);
                }
                if (k === 'obv') { let s = 0; return one(D.map((c, i) => { if (i > 0) s += C[i] > C[i - 1] ? V[i] : C[i] < C[i - 1] ? -V[i] : 0; return s; })); }
                if (k === 'cmf') {
                    const out = D.map((_, i) => { if (i < p - 1) return null; let mf = 0, vv = 0; for (let j = 0; j < p; j++) { const x = i - j, rng = H[x] - L[x]; const mfm = rng === 0 ? 0 : ((C[x] - L[x]) - (H[x] - C[x])) / rng; mf += mfm * V[x]; vv += V[x]; } return vv ? mf / vv : null; });
                    return one(out);
                }
                if (k === 'aroon') {
                    const up = [], dn = [];
                    for (let i = 0; i < D.length; i++) { if (i < p) { up.push(null); dn.push(null); continue; } let hiI = i, loI = i; for (let j = i - p; j <= i; j++) { if (H[j] >= H[hiI]) hiI = j; if (L[j] <= L[loI]) loI = j; } up.push(100 * (p - (i - hiI)) / p); dn.push(100 * (p - (i - loI)) / p); }
                    return { lines: [line(up, '#22c55e', 2), line(dn, '#ef5350')], hist: [], priceLines: [], value: lastVal(up) };
                }
                if (k === 'uo') {
                    const bp = D.map((c, i) => i === 0 ? 0 : c.close - Math.min(c.low, D[i - 1].close));
                    const tr = trArr(D);
                    const avg = pp => D.map((_, i) => { if (i < pp) return null; let b = 0, t = 0; for (let j = 0; j < pp; j++) { b += bp[i - j]; t += tr[i - j]; } return t ? b / t : null; });
                    const a7 = avg(7), a14 = avg(14), a28 = avg(28);
                    return one(D.map((_, i) => (a7[i] == null || a14[i] == null || a28[i] == null) ? null : 100 * (4 * a7[i] + 2 * a14[i] + a28[i]) / 7));
                }
                if (k === 'trix') { const e1 = calcEMAArr(C, p), e2 = calcEMAArr(e1, p), e3 = calcEMAArr(e2, p); return one(D.map((_, i) => i === 0 || !e3[i - 1] ? null : (e3[i] / e3[i - 1] - 1) * 100)); }
                if (k === 'ppo') {
                    const e12 = calcEMAArr(C, 12), e26 = calcEMAArr(C, 26);
                    const ppo = D.map((_, i) => e26[i] ? (e12[i] - e26[i]) / e26[i] * 100 : null);
                    const sig = calcEMAArr(ppo.map(v => v == null ? 0 : v), 9);
                    const hist = D.map((c, i) => i < 25 ? null : ppo[i] - sig[i]);
                    return { lines: [line(ppo.map((v, i) => i < 25 ? null : v), '#2962ff', 2), line(sig.map((v, i) => i < 25 ? null : v), '#ff6d00')], hist: toPts(D, hist).map(q => ({ time: q.time, value: q.value, color: q.value >= 0 ? 'rgba(38,166,154,0.55)' : 'rgba(239,83,80,0.55)' })), priceLines: [], value: lastVal(ppo) };
                }
                if (k === 'kst') {
                    const rocS = (pp, sm) => smaArr(D.map((_, i) => i < pp || !C[i - pp] ? null : (C[i] / C[i - pp] - 1) * 100), sm);
                    const r1 = rocS(10, 10), r2 = rocS(15, 10), r3 = rocS(20, 10), r4 = rocS(30, 15);
                    const kst = D.map((_, i) => (r1[i] == null || r2[i] == null || r3[i] == null || r4[i] == null) ? null : r1[i] + 2 * r2[i] + 3 * r3[i] + 4 * r4[i]);
                    const sig = smaArr(kst, 9);
                    return { lines: [line(kst, '#f472b6', 2), line(sig, '#38bdf8')], hist: [], priceLines: [], value: lastVal(kst) };
                }
                if (k === 'elder') {
                    const ema = calcEMAArr(C, p);
                    const bull = D.map((_, i) => H[i] - ema[i]), bear = D.map((_, i) => L[i] - ema[i]);
                    return { lines: [line(bull, '#22c55e'), line(bear, '#ef5350')], hist: [], priceLines: [], value: lastVal(bull) };
                }
                // ---- v54.26 Bagian A: +43 indikator (rumus standar, dari candle) ----
                const smmaArr = (vals, pp) => { const out = new Array(vals.length).fill(null); if (vals.length < pp) return out; let s = 0; for (let i = 0; i < pp; i++) s += vals[i]; s /= pp; out[pp - 1] = s; for (let i = pp; i < vals.length; i++) { s = (s * (pp - 1) + vals[i]) / pp; out[i] = s; } return out; };
                const sdArr = (vals, pp) => { const ma = smaArr(vals, pp); return vals.map((_, i) => { if (ma[i] == null) return null; let v = 0; for (let j = 0; j < pp; j++) { const d = vals[i - j] - ma[i]; v += d * d; } return Math.sqrt(v / pp); }); };
                const hhll = (pp, i) => { let hh = -Infinity, ll = Infinity; for (let j = 0; j < pp; j++) { hh = Math.max(hh, H[i - j]); ll = Math.min(ll, L[i - j]); } return [hh, ll]; };
                const prevDay = () => { const days = {}; D.forEach(c => { const d = new Date(c.time * 1000).toISOString().slice(0, 10); if (!days[d]) days[d] = { h: c.high, l: c.low, c: c.close, o: c.open }; const x = days[d]; x.h = Math.max(x.h, c.high); x.l = Math.min(x.l, c.low); x.c = c.close; }); const keys = Object.keys(days).sort(); return keys.length < 2 ? null : days[keys[keys.length - 2]]; };
                if (k === 'vwma') return one(D.map((_, i) => { if (i < p - 1) return null; let pv = 0, vv = 0; for (let j = 0; j < p; j++) { pv += C[i - j] * V[i - j]; vv += V[i - j]; } return vv ? pv / vv : null; }));
                if (k === 'alma') { // ALMA offset 0.85, sigma 6 (Arnaud Legoux)
                    const m = 0.85 * (p - 1), s = p / 6, w = []; let wSum = 0;
                    for (let j = 0; j < p; j++) { const wj = Math.exp(-((j - m) * (j - m)) / (2 * s * s)); w.push(wj); wSum += wj; }
                    return one(D.map((_, i) => { if (i < p - 1) return null; let acc = 0; for (let j = 0; j < p; j++) acc += C[i - p + 1 + j] * w[j]; return acc / wSum; }));
                }
                if (k === 'lsma') return one(D.map((_, i) => { // titik ujung regresi linear p candle
                    if (i < p - 1) return null; const mx = (p - 1) / 2; let my = 0; for (let j = 0; j < p; j++) my += C[i - p + 1 + j]; my /= p;
                    let num = 0, den = 0; for (let j = 0; j < p; j++) { num += (j - mx) * (C[i - p + 1 + j] - my); den += (j - mx) * (j - mx); }
                    return my + (den ? num / den : 0) * (p - 1 - mx);
                }));
                if (k === 'smma') return one(smmaArr(C, p));
                if (k === 'mcginley') { const out = new Array(D.length).fill(null); if (D.length >= p) { let md = 0; for (let i = 0; i < p; i++) md += C[i]; md /= p; out[p - 1] = md; for (let i = p; i < D.length; i++) { md = md + (C[i] - md) / (p * Math.pow(C[i] / md, 4)); out[i] = md; } } return one(out); }
                if (k === 'kama') { // Kaufman: ER p, fast 2, slow 30; benih SMA p
                    const out = new Array(D.length).fill(null); if (D.length > p) { let ka = 0; for (let i = 0; i < p; i++) ka += C[i]; ka /= p; out[p - 1] = ka;
                        for (let i = p; i < D.length; i++) { let vol = 0; for (let j = 0; j < p; j++) vol += Math.abs(C[i - j] - C[i - j - 1]); const er = vol ? Math.abs(C[i] - C[i - p]) / vol : 0; const sc = Math.pow(er * (2 / 3 - 2 / 31) + 2 / 31, 2); ka = ka + sc * (C[i] - ka); out[i] = ka; } }
                    return one(out);
                }
                if (k === 'zlema') { const lag = Math.floor((p - 1) / 2); const adj = C.map((c, i) => 2 * c - C[Math.max(0, i - lag)]); return one(calcEMAArr(adj, p)); }
                if (k === 'frama') { // Ehlers Fractal Adaptive MA, periode genap
                    const pp = p % 2 ? p + 1 : p, half = pp / 2, out = new Array(D.length).fill(null);
                    if (D.length >= pp) { let f = C[pp - 1]; out[pp - 1] = f;
                        for (let i = pp; i < D.length; i++) { const r1 = hhll(half, i), r2 = hhll(half, i - half), r3 = hhll(pp, i);
                            const n1 = (r1[0] - r1[1]) / half, n2 = (r2[0] - r2[1]) / half, n3 = (r3[0] - r3[1]) / pp;
                            let alpha = 0.01; if (n1 + n2 > 0 && n3 > 0) { const dim = (Math.log(n1 + n2) - Math.log(n3)) / Math.log(2); alpha = Math.min(1, Math.max(0.01, Math.exp(-4.6 * (dim - 1)))); }
                            f = alpha * C[i] + (1 - alpha) * f; out[i] = f; } }
                    return one(out);
                }
                if (k === 'supersmoother') { // Ehlers Super Smoother 2-pole
                    const a1 = Math.exp(-1.414 * Math.PI / p), b1 = 2 * a1 * Math.cos(1.414 * Math.PI / p), c2 = b1, c3 = -a1 * a1, c1 = 1 - c2 - c3;
                    const out = new Array(D.length).fill(null); out[0] = C[0]; if (D.length > 1) out[1] = C[1];
                    for (let i = 2; i < D.length; i++) out[i] = c1 * (C[i] + C[i - 1]) / 2 + c2 * out[i - 1] + c3 * out[i - 2];
                    return one(out);
                }
                if (k === 'heikinsmooth') { const ha = heikinData(D); const hc = calcEMAArr(ha.map(c => c.close), p), ho = calcEMAArr(ha.map(c => c.open), p);
                    return { lines: [line(hc, '#22c55e', 2), line(ho, '#ef5350')], hist: [], priceLines: [], value: lastVal(hc) }; }
                if (k === 'envelope') { const ma = smaArr(C, p); const up = ma.map(v => v == null ? null : v * 1.02), dn = ma.map(v => v == null ? null : v * 0.98);
                    return { lines: [line(up, '#38bdf8'), line(ma, 'rgba(56,189,248,0.45)', 1, 2), line(dn, '#38bdf8')], hist: [], priceLines: [], value: lastVal(ma) }; }
                if (k === 'starc') { const ma = smaArr(C, p), atr = atrArr(D, 15); // STARC: SMA6 ± 2*ATR15
                    const up = D.map((_, i) => (ma[i] == null || atr[i] == null) ? null : ma[i] + 2 * atr[i]);
                    const dn = D.map((_, i) => (ma[i] == null || atr[i] == null) ? null : ma[i] - 2 * atr[i]);
                    return { lines: [line(up, '#c084fc'), line(ma, 'rgba(192,132,252,0.45)', 1, 2), line(dn, '#c084fc')], hist: [], priceLines: [], value: lastVal(ma) }; }
                if (k === 'alligator') { const med = D.map(c => (c.high + c.low) / 2);
                    const jaw = smmaArr(med, 13), teeth = smmaArr(med, 8), lips = smmaArr(med, 5);
                    return { lines: [line(jaw, '#2962ff', 1, 0, 8), line(teeth, '#ef5350', 1, 0, 5), line(lips, '#22c55e', 1, 0, 3)], hist: [], priceLines: [], value: lastVal(lips) }; }
                if (k === 'ssl') { const maH = smaArr(H, p), maL = smaArr(L, p); const up = new Array(D.length).fill(null), dn = new Array(D.length).fill(null); let hlv = 0;
                    for (let i = 0; i < D.length; i++) { if (maH[i] == null) continue; if (C[i] > maH[i]) hlv = 1; else if (C[i] < maL[i]) hlv = -1; if (!hlv) continue; dn[i] = hlv < 0 ? maH[i] : maL[i]; up[i] = hlv < 0 ? maL[i] : maH[i]; }
                    return { lines: [line(up, '#22c55e'), line(dn, '#ef5350')], hist: [], priceLines: [], value: lastVal(up) }; }
                if (k === 'gannhilo') { const maH = smaArr(H, p), maL = smaArr(L, p); const out = new Array(D.length).fill(null); let trend = 0;
                    for (let i = 0; i < D.length; i++) { if (maH[i] == null) continue; if (C[i] > maH[i]) trend = 1; else if (C[i] < maL[i]) trend = -1; if (trend) out[i] = trend > 0 ? maL[i] : maH[i]; }
                    return one(out); }
                if (k === 'zigzag') { // ZigZag % dari close: pivot saat berbalik >= p%
                    const pct = Math.min(p, 50) / 100, pts = []; let trend = 0, hiI = 0, loI = 0, extI = 0;
                    for (let i = 1; i < D.length; i++) {
                        if (trend === 0) { if (C[i] > C[hiI]) hiI = i; if (C[i] < C[loI]) loI = i;
                            if (C[loI] > 0 && C[i] >= C[loI] * (1 + pct)) { pts.push({ time: D[loI].time, value: C[loI] }); trend = 1; extI = i; }
                            else if (C[hiI] > 0 && C[i] <= C[hiI] * (1 - pct)) { pts.push({ time: D[hiI].time, value: C[hiI] }); trend = -1; extI = i; } }
                        else if (trend === 1) { if (C[i] > C[extI]) extI = i; else if (C[i] <= C[extI] * (1 - pct)) { pts.push({ time: D[extI].time, value: C[extI] }); trend = -1; extI = i; } }
                        else { if (C[i] < C[extI]) extI = i; else if (C[i] >= C[extI] * (1 + pct)) { pts.push({ time: D[extI].time, value: C[extI] }); trend = 1; extI = i; } }
                    }
                    if (trend !== 0 && (!pts.length || pts[pts.length - 1].time !== D[extI].time)) pts.push({ time: D[extI].time, value: C[extI] });
                    if (pts.length < 2) return empty;
                    return { lines: [{ data: pts, color: '#ffffff', width: 2, style: 0 }], hist: [], priceLines: [], value: pts[pts.length - 1].value };
                }
                if (k === 'fractals') { let upF = null, dnF = null, lastF = null;
                    for (let i = 2; i < D.length - 2; i++) {
                        if (H[i] > H[i - 1] && H[i] > H[i - 2] && H[i] > H[i + 1] && H[i] > H[i + 2]) { upF = H[i]; lastF = H[i]; }
                        if (L[i] < L[i - 1] && L[i] < L[i - 2] && L[i] < L[i + 1] && L[i] < L[i + 2]) { dnF = L[i]; lastF = L[i]; }
                    }
                    if (lastF == null) return empty;
                    const pls = []; if (upF != null) pls.push({ price: upF, color: '#ef5350', title: 'Fractal ↑' }); if (dnF != null) pls.push({ price: dnF, color: '#22c55e', title: 'Fractal ↓' });
                    return { lines: [], hist: [], priceLines: pls, value: lastF };
                }
                if (k === 'pivotfib' || k === 'pivotcamarilla') { const pv = prevDay(); if (!pv) return empty; const rng = pv.h - pv.l, pls = [];
                    if (k === 'pivotfib') { const P = (pv.h + pv.l + pv.c) / 3; pls.push({ price: P, color: '#f5c542', title: 'Pivot Fib' });
                        [0.382, 0.618, 1].forEach((f, i) => { pls.push({ price: P + f * rng, color: '#ef5350', title: 'R' + (i + 1) }); pls.push({ price: P - f * rng, color: '#22c55e', title: 'S' + (i + 1) }); });
                        return { lines: [], hist: [], priceLines: pls, value: P }; }
                    [1.1 / 12, 1.1 / 6, 1.1 / 4, 1.1 / 2].forEach((f, i) => { pls.push({ price: pv.c + f * rng, color: '#ef5350', title: 'R' + (i + 1) }); pls.push({ price: pv.c - f * rng, color: '#22c55e', title: 'S' + (i + 1) }); });
                    return { lines: [], hist: [], priceLines: pls, value: pv.c };
                }
                if (k === 'vwapbands') { const mid = new Array(D.length).fill(null), u1 = new Array(D.length).fill(null), d1 = new Array(D.length).fill(null), u2 = new Array(D.length).fill(null), d2 = new Array(D.length).fill(null);
                    let cumPV = 0, cumPV2 = 0, cumV = 0, day = null;
                    for (let i = 0; i < D.length; i++) { const dd = new Date(D[i].time * 1000).toISOString().slice(0, 10); if (day !== dd) { day = dd; cumPV = 0; cumPV2 = 0; cumV = 0; }
                        const tp = (H[i] + L[i] + C[i]) / 3; cumPV += tp * V[i]; cumPV2 += tp * tp * V[i]; cumV += V[i];
                        if (cumV > 0) { const vw = cumPV / cumV, sd = Math.sqrt(Math.max(0, cumPV2 / cumV - vw * vw)); mid[i] = vw; u1[i] = vw + sd; d1[i] = vw - sd; u2[i] = vw + 2 * sd; d2[i] = vw - 2 * sd; } }
                    return { lines: [line(u2, 'rgba(255,152,0,0.45)'), line(u1, 'rgba(255,152,0,0.75)'), line(mid, '#ff9800', 2, 2), line(d1, 'rgba(255,152,0,0.75)'), line(d2, 'rgba(255,152,0,0.45)')], hist: [], priceLines: [], value: lastVal(mid) }; }
                if (k === 'bbpctb' || k === 'bbbw') { const ma = smaArr(C, p), sd = sdArr(C, p);
                    if (k === 'bbbw') return one(D.map((_, i) => (ma[i] == null || !ma[i]) ? null : 4 * sd[i] / ma[i] * 100));
                    return one(D.map((_, i) => ma[i] == null ? null : (sd[i] === 0 ? 0.5 : (C[i] - (ma[i] - 2 * sd[i])) / (4 * sd[i])))); }
                if (k === 'stochrsi') { const rsi = new Array(D.length).fill(null);
                    if (D.length > 14) { let g = 0, l = 0; for (let i = 1; i <= 14; i++) { const d = C[i] - C[i - 1]; if (d >= 0) g += d; else l -= d; } g /= 14; l /= 14;
                        rsi[14] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
                        for (let i = 15; i < D.length; i++) { const d = C[i] - C[i - 1]; g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14; rsi[i] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); } }
                    const raw = D.map((_, i) => { if (i < 14 + p - 1) return null; let hh = -Infinity, ll = Infinity; for (let j = 0; j < p; j++) { if (rsi[i - j] == null) return null; hh = Math.max(hh, rsi[i - j]); ll = Math.min(ll, rsi[i - j]); } return hh === ll ? 50 : (rsi[i] - ll) / (hh - ll) * 100; });
                    const kk = smaArr(raw, 3), dd = smaArr(kk, 3);
                    return { lines: [line(kk, '#2962ff', 2), line(dd, '#ff6d00')], hist: [], priceLines: [], value: lastVal(kk) }; }
                if (k === 'tsi') { const m = C.map((c, i) => i === 0 ? 0 : c - C[i - 1]);
                    const num = calcEMAArr(calcEMAArr(m, p), 13), den = calcEMAArr(calcEMAArr(m.map(Math.abs), p), 13);
                    return one(D.map((_, i) => i < p ? null : (den[i] ? 100 * num[i] / den[i] : 0))); }
                if (k === 'fisher') { const out = new Array(D.length).fill(null), sig = new Array(D.length).fill(null); let v = 0, f = 0;
                    for (let i = 0; i < D.length; i++) { if (i < p - 1) continue; const r = hhll(p, i); const x = r[0] === r[1] ? 0 : 2 * ((C[i] - r[1]) / (r[0] - r[1]) - 0.5);
                        v = Math.max(-0.999, Math.min(0.999, 0.33 * x + 0.67 * v)); const fPrev = f; f = 0.5 * Math.log((1 + v) / (1 - v)) + 0.5 * f; out[i] = f; sig[i] = fPrev; }
                    return { lines: [line(out, '#f472b6', 2), line(sig, '#38bdf8')], hist: [], priceLines: [], value: lastVal(out) }; }
                if (k === 'dpo') { const ma = smaArr(C, p), shift = Math.floor(p / 2) + 1;
                    return one(D.map((_, i) => (ma[i] == null || i < shift) ? null : C[i - shift] - ma[i])); }
                if (k === 'coppock') { const rocS = pp => D.map((_, i) => i < pp || !C[i - pp] ? null : (C[i] / C[i - pp] - 1) * 100);
                    const r14 = rocS(14), r11 = rocS(11), sum = D.map((_, i) => (r14[i] == null || r11[i] == null) ? null : r14[i] + r11[i]);
                    return one(wmaArr(sum, 10)); }
                if (k === 'kdj') { const kk = new Array(D.length).fill(null), dd = new Array(D.length).fill(null), jj = new Array(D.length).fill(null); let kv = 50, dv = 50;
                    for (let i = 0; i < D.length; i++) { if (i < p - 1) continue; const r = hhll(p, i); const rsv = r[0] === r[1] ? 50 : (C[i] - r[1]) / (r[0] - r[1]) * 100;
                        kv = 2 / 3 * kv + 1 / 3 * rsv; dv = 2 / 3 * dv + 1 / 3 * kv; kk[i] = kv; dd[i] = dv; jj[i] = 3 * kv - 2 * dv; }
                    return { lines: [line(kk, '#2962ff', 2), line(dd, '#ff6d00'), line(jj, '#a78bfa')], hist: [], priceLines: [], value: lastVal(kk) }; }
                if (k === 'rvi') { const sym = vals => D.map((_, i) => i < 3 ? null : (vals[i] + 2 * vals[i - 1] + 2 * vals[i - 2] + vals[i - 3]) / 6);
                    const num = sym(D.map((c, i) => C[i] - c.open)), den = sym(D.map((_, i) => H[i] - L[i]));
                    const nMa = smaArr(num, p), dMa = smaArr(den, p);
                    const rvi = D.map((_, i) => (nMa[i] == null || dMa[i] == null || dMa[i] === 0) ? null : nMa[i] / dMa[i]);
                    const rviSig = D.map((_, i) => (i < 3 || rvi[i] == null || rvi[i - 1] == null || rvi[i - 2] == null || rvi[i - 3] == null) ? null : (rvi[i] + 2 * rvi[i - 1] + 2 * rvi[i - 2] + rvi[i - 3]) / 6);
                    return { lines: [line(rvi, '#22c55e', 2), line(rviSig, '#ef5350')], hist: [], priceLines: [], value: lastVal(rvi) }; }
                if (k === 'vortex') { const tr = trArr(D); const vip = new Array(D.length).fill(null), vim = new Array(D.length).fill(null);
                    for (let i = p; i < D.length; i++) { let sp = 0, sm = 0, st = 0; for (let j = i - p + 1; j <= i; j++) { sp += Math.abs(H[j] - L[j - 1]); sm += Math.abs(L[j] - H[j - 1]); st += tr[j]; } if (st) { vip[i] = sp / st; vim[i] = sm / st; } }
                    return { lines: [line(vip, '#22c55e', 2), line(vim, '#ef5350')], hist: [], priceLines: [], value: lastVal(vip) }; }
                if (k === 'cmo') return one(D.map((_, i) => { if (i < p) return null; let up = 0, dn = 0; for (let j = i - p + 1; j <= i; j++) { const d = C[j] - C[j - 1]; if (d > 0) up += d; else dn -= d; } return (up + dn) ? 100 * (up - dn) / (up + dn) : 0; }));
                if (k === 'choppiness') { const tr = trArr(D);
                    return one(D.map((_, i) => { if (i < p - 1) return null; let st = 0; for (let j = 0; j < p; j++) st += tr[i - j]; const r = hhll(p, i); return (r[0] === r[1] || st <= 0) ? null : 100 * Math.log10(st / (r[0] - r[1])) / Math.log10(p); })); }
                if (k === 'massindex') { const rng = D.map((_, i) => H[i] - L[i]); const e1 = calcEMAArr(rng, 9), e2 = calcEMAArr(e1, 9);
                    const ratio = D.map((_, i) => e2[i] ? e1[i] / e2[i] : null);
                    return one(D.map((_, i) => { if (i < p - 1 + 9) return null; let s = 0; for (let j = 0; j < p; j++) { if (ratio[i - j] == null) return null; s += ratio[i - j]; } return s; })); }
                if (k === 'ulcer') return one(D.map((_, i) => { if (i < p - 1) return null; let mx = -Infinity; for (let j = 0; j < p; j++) mx = Math.max(mx, C[i - j]); if (!mx) return null;
                    let s = 0; for (let j = 0; j < p; j++) { const dd = 100 * (C[i - j] - mx) / mx; s += dd * dd; } return Math.sqrt(s / p); }));
                if (k === 'stddev') return one(sdArr(C, p));
                if (k === 'adl' || k === 'chaikinosc') { let acc = 0; const adl = D.map((_, i) => { const rng = H[i] - L[i]; const mfm = rng === 0 ? 0 : ((C[i] - L[i]) - (H[i] - C[i])) / rng; acc += mfm * V[i]; return acc; });
                    if (k === 'adl') return one(adl);
                    const e3 = calcEMAArr(adl, 3), e10 = calcEMAArr(adl, 10);
                    return one(D.map((_, i) => e3[i] - e10[i])); }
                if (k === 'nvi' || k === 'pvi') { let idx = 1000; return one(D.map((_, i) => { if (i > 0 && C[i - 1]) { const chg = C[i] / C[i - 1] - 1; if (k === 'nvi' ? V[i] < V[i - 1] : V[i] > V[i - 1]) idx *= (1 + chg); } return idx; })); }
                if (k === 'eom') { const raw = D.map((_, i) => { if (i === 0 || !V[i] || H[i] === L[i]) return null; const dist = (H[i] + L[i]) / 2 - (H[i - 1] + L[i - 1]) / 2; const box = (V[i] / 10000) / (H[i] - L[i]); return box ? dist / box : null; }); // divisor 10000 ala TradingView
                    return one(smaArr(raw, p)); }
                if (k === 'forceindex') { const raw = C.map((c, i) => i === 0 ? 0 : (c - C[i - 1]) * V[i]); return one(calcEMAArr(raw, p)); }
                if (k === 'ao') { const med = D.map(c => (c.high + c.low) / 2); const s5 = smaArr(med, 5), s34 = smaArr(med, 34);
                    const vals = D.map((_, i) => (s5[i] == null || s34[i] == null) ? null : s5[i] - s34[i]);
                    return { lines: [], hist: toPts(D, vals).map((q, i, arr) => ({ time: q.time, value: q.value, color: (i === 0 || q.value >= arr[i - 1].value) ? 'rgba(38,166,154,0.65)' : 'rgba(239,83,80,0.65)' })), priceLines: [], value: lastVal(vals) }; }
                if (k === 'demarker') { const demax = D.map((_, i) => i === 0 ? 0 : Math.max(H[i] - H[i - 1], 0)), demin = D.map((_, i) => i === 0 ? 0 : Math.max(L[i - 1] - L[i], 0));
                    const aMa = smaArr(demax, p), bMa = smaArr(demin, p);
                    return one(D.map((_, i) => (aMa[i] == null || bMa[i] == null || (aMa[i] + bMa[i]) === 0) ? null : aMa[i] / (aMa[i] + bMa[i]))); }
                // ---- v54.30 Bagian A: +21 indikator (109/109), rumus baku/terdefinisi ----
                const emaN = (vals, pp) => { const a = 2 / (pp + 1), out = new Array(vals.length).fill(null); let e = null;
                    for (let i = 0; i < vals.length; i++) { if (vals[i] == null || !isFinite(vals[i])) continue; e = e == null ? vals[i] : vals[i] * a + e * (1 - a); out[i] = e; } return out; };
                const rsiArr = (vals, pp) => { const out = new Array(vals.length).fill(null); let s = 0;
                    while (s < vals.length && (vals[s] == null || !isFinite(vals[s]))) s++;
                    if (s + pp >= vals.length) return out;
                    let g = 0, l = 0;
                    for (let i = s + 1; i <= s + pp; i++) { if (vals[i] == null) return out; const d = vals[i] - vals[i - 1]; if (d >= 0) g += d; else l -= d; }
                    g /= pp; l /= pp; out[s + pp] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
                    for (let i = s + pp + 1; i < vals.length; i++) { if (vals[i] == null || vals[i - 1] == null) continue; const d = vals[i] - vals[i - 1];
                        g = (g * (pp - 1) + Math.max(d, 0)) / pp; l = (l * (pp - 1) + Math.max(-d, 0)) / pp;
                        out[i] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); }
                    return out; };
                const stochOf = (vals, pp) => vals.map((v, i) => { if (v == null || i < pp - 1) return null;
                    let hh = -Infinity, ll = Infinity;
                    for (let j = 0; j < pp; j++) { const x = vals[i - j]; if (x == null || !isFinite(x)) return null; hh = Math.max(hh, x); ll = Math.min(ll, x); }
                    return hh === ll ? null : 100 * (v - ll) / (hh - ll); }); // rentang 0: jujur null
                const halfSmooth = vals => { const out = new Array(vals.length).fill(null); let s = null;
                    for (let i = 0; i < vals.length; i++) { if (vals[i] == null) continue; s = s == null ? vals[i] : s + 0.5 * (vals[i] - s); out[i] = s; } return out; };
                const dayCandles = () => { const ymd = new Date(D[D.length - 1].time * 1000).toISOString().slice(0, 10);
                    return D.filter(c => new Date(c.time * 1000).toISOString().slice(0, 10) === ymd); }; // hari UTC candle terakhir
                const sessHL = (candles, h1, h2) => { const sel = candles.filter(c => { const hh = new Date(c.time * 1000).getUTCHours(); return hh >= h1 && hh < h2; });
                    if (!sel.length) return null;
                    return { h: Math.max.apply(null, sel.map(c => c.high)), l: Math.min.apply(null, sel.map(c => c.low)), n: sel.length }; };
                const rangePL = (hh, ll, items) => items.map(it => ({ price: ll + it[0] * (hh - ll), color: it[2], title: it[1] }));
                if (k === 'vidya') { // VIDYA (Chande): alpha=2/(p+1)*|CMO(p)|/100, benih SMA(p)
                    if (D.length <= p) return empty;
                    const out = new Array(D.length).fill(null); let v = 0;
                    for (let i = 0; i < p; i++) v += C[i]; v /= p; out[p - 1] = v;
                    for (let i = p; i < D.length; i++) { let up = 0, dn = 0;
                        for (let j = i - p + 1; j <= i; j++) { const d = C[j] - C[j - 1]; if (d > 0) up += d; else dn -= d; }
                        const cmo = (up + dn) ? 100 * (up - dn) / (up + dn) : 0;
                        const a = 2 / (p + 1) * Math.abs(cmo) / 100;
                        v = a * C[i] + (1 - a) * v; out[i] = v; }
                    return one(out);
                }
                if (k === 'halftrend') { // HalfTrend: amplitudo 2, deviasi kanal 2 x ATR(100)/2
                    const amp = 2, atr = atrArr(D, 100);
                    const highma = smaArr(H, amp), lowma = smaArr(L, amp);
                    const ht = new Array(D.length).fill(null), bandU = new Array(D.length).fill(null), bandD = new Array(D.length).fill(null);
                    const upLine = new Array(D.length).fill(null), dnLine = new Array(D.length).fill(null);
                    let trend = 0, nextTrend = 0, maxLow = L[0], minHigh = H[0], up = null, down = null, prevTrend = null;
                    for (let i = 0; i < D.length; i++) {
                        const r = hhll(Math.min(amp, i + 1), i), highPrice = r[0], lowPrice = r[1];
                        if (nextTrend === 1) { maxLow = Math.max(lowPrice, maxLow);
                            if (highma[i] != null && highma[i] < maxLow && C[i] < (i > 0 ? L[i - 1] : L[i])) { trend = 1; nextTrend = 0; minHigh = highPrice; } }
                        else { minHigh = Math.min(highPrice, minHigh);
                            if (lowma[i] != null && lowma[i] > minHigh && C[i] > (i > 0 ? H[i - 1] : H[i])) { trend = 0; nextTrend = 1; maxLow = lowPrice; } }
                        if (trend === 0) { up = (prevTrend != null && prevTrend !== 0) ? down : (up == null ? maxLow : Math.max(maxLow, up)); upLine[i] = up; }
                        else { down = (prevTrend != null && prevTrend !== 1) ? up : (down == null ? minHigh : Math.min(minHigh, down)); dnLine[i] = down; }
                        ht[i] = trend === 0 ? up : down;
                        if (atr[i] != null) { bandU[i] = ht[i] + atr[i]; bandD[i] = ht[i] - atr[i]; } // dev = 2 * ATR(100)/2
                        prevTrend = trend;
                    }
                    return { lines: [line(upLine, '#22c55e', 2), line(dnLine, '#ef5350', 2), line(bandU, 'rgba(34,197,94,0.4)'), line(bandD, 'rgba(239,83,80,0.4)')], hist: [], priceLines: [], value: lastVal(ht) };
                }
                if (k === 'murray') { // Murray Math: frame 64 candle, oktaf fractal/2^floor(log2(fractal/rentang)), 13 level -2/8..+2/8
                    if (D.length < 64) return empty;
                    let hh = -Infinity, ll = Infinity;
                    for (let i = D.length - 64; i < D.length; i++) { hh = Math.max(hh, H[i]); ll = Math.min(ll, L[i]); }
                    if (!(hh > 0) || hh === ll) return empty;
                    const fractal = hh > 25000 ? 100000 : hh > 2500 ? 10000 : hh > 250 ? 1000 : hh > 25 ? 100 : hh > 6.25 ? 12.5 : hh > 3.125 ? 6.25 : hh > 1.5625 ? 3.125 : hh > 0.390625 ? 1.5625 : 0.1953125;
                    const octave = fractal / Math.pow(2, Math.floor(Math.log2(fractal / (hh - ll))));
                    let base = Math.floor(ll / octave) * octave;
                    while (base + octave < hh) base += octave / 2;
                    const step = octave / 8, pls = [];
                    for (let m = -2; m <= 10; m++) pls.push({ price: base + m * step, color: m === 4 ? '#f5c542' : (m === 0 || m === 8) ? '#ef5350' : 'rgba(245,197,66,0.55)', title: 'Murray ' + (m < 0 ? m + '/8' : m > 8 ? '+' + (m - 8) + '/8' : m + '/8') });
                    return { lines: [], hist: [], priceLines: pls, value: base + 4 * step };
                }
                if (k === 'pivotwoodie' || k === 'pivotdemark') { // Pivot hari UTC sebelumnya
                    const pv = prevDay(); if (!pv) return empty;
                    if (k === 'pivotwoodie') { const P = (pv.h + pv.l + 2 * pv.c) / 4, rng = pv.h - pv.l;
                        return { lines: [], hist: [], priceLines: [
                            { price: P, color: '#f5c542', title: 'PP Woodie' }, { price: 2 * P - pv.l, color: '#ef5350', title: 'R1' },
                            { price: P + rng, color: '#ef5350', title: 'R2' }, { price: 2 * P - pv.h, color: '#22c55e', title: 'S1' },
                            { price: P - rng, color: '#22c55e', title: 'S2' }], value: P }; }
                    const X = pv.c < pv.o ? pv.h + 2 * pv.l + pv.c : pv.c > pv.o ? 2 * pv.h + pv.l + pv.c : pv.h + pv.l + 2 * pv.c;
                    return { lines: [], hist: [], priceLines: [
                        { price: X / 4, color: '#f5c542', title: 'PP DeMark' }, { price: X / 2 - pv.l, color: '#ef5350', title: 'R1' },
                        { price: X / 2 - pv.h, color: '#22c55e', title: 'S1' }], value: X / 4 };
                }
                if (k === 'po3') { // PO3: rentang akumulasi sesi Asia 00:00-08:00 UTC hari berjalan (candle terakhir)
                    const asia = sessHL(dayCandles(), 0, 8); if (!asia) return empty;
                    const mid = (asia.h + asia.l) / 2;
                    return { lines: [], hist: [], priceLines: [
                        { price: asia.h, color: '#ef5350', title: 'PO3 Asia High' }, { price: mid, color: '#f5c542', title: 'PO3 Mid' },
                        { price: asia.l, color: '#22c55e', title: 'PO3 Asia Low' }], value: mid };
                }
                if (k === 'quarterly' || k === 'premdiscount') { // level kuartil rentang N candle terakhir
                    const N = k === 'quarterly' ? 90 : 50;
                    if (D.length < N) return empty;
                    let hh = -Infinity, ll = Infinity;
                    for (let i = D.length - N; i < D.length; i++) { hh = Math.max(hh, H[i]); ll = Math.min(ll, L[i]); }
                    if (hh === ll) return empty;
                    const items = k === 'quarterly'
                        ? [[0, 'Quarterly 0%', '#22c55e'], [0.25, 'Quarterly 25%', 'rgba(56,189,248,0.6)'], [0.5, 'Quarterly 50%', '#f5c542'], [0.75, 'Quarterly 75%', 'rgba(56,189,248,0.6)'], [1, 'Quarterly 100%', '#ef5350']]
                        : [[0, 'Discount 0%', '#22c55e'], [0.25, 'Discount 25%', 'rgba(34,197,94,0.6)'], [0.5, 'Equilibrium 50%', '#f5c542'], [0.75, 'Premium 75%', 'rgba(239,83,80,0.6)'], [1, 'Premium 100%', '#ef5350']];
                    return { lines: [], hist: [], priceLines: rangePL(hh, ll, items), value: (hh + ll) / 2 };
                }
                if (k === 'silverbullet') { // Silver Bullet: high/low 10:00-11:00 & 14:00-15:00 America/New_York, tanggal NY candle terakhir
                    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' });
                    const parts = D.map(c => { const o = {}; fmt.formatToParts(new Date(c.time * 1000)).forEach(x => { o[x.type] = x.value; });
                        return { date: o.year + '-' + o.month + '-' + o.day, hour: (+o.hour) % 24 }; });
                    const lastDate = parts[parts.length - 1].date, pls = []; let value = null;
                    [[10, 'SB 10-11 NY'], [14, 'SB 14-15 NY']].forEach(w => {
                        const sel = D.filter((c, i) => parts[i].date === lastDate && parts[i].hour === w[0]);
                        if (!sel.length) return;
                        const hh = Math.max.apply(null, sel.map(c => c.high)), ll = Math.min.apply(null, sel.map(c => c.low));
                        pls.push({ price: hh, color: '#ef5350', title: w[1] + ' High' }, { price: ll, color: '#22c55e', title: w[1] + ' Low' });
                        value = (hh + ll) / 2;
                    });
                    if (!pls.length) return empty; // tidak ada candle jendela itu: jujur kosong
                    return { lines: [], hist: [], priceLines: pls, value };
                }
                if (k === 'mss' || k === 'liqsweep') { // swing fraktal 2/2; MSS = break berlawanan arah + body > rata-rata body 14 sebelumnya
                    const bodyAvg = smaArr(D.map(c => Math.abs(c.close - c.open)), 14);
                    let lastSH = null, lastSL = null, dir = 0, mssEv = null, sweepEv = null;
                    for (let i = 2; i < D.length; i++) {
                        const j = i - 2;
                        if (j >= 2 && H[j] > H[j - 1] && H[j] > H[j - 2] && H[j] > H[j + 1] && H[j] > H[j + 2]) lastSH = H[j];
                        if (j >= 2 && L[j] < L[j - 1] && L[j] < L[j - 2] && L[j] < L[j + 1] && L[j] < L[j + 2]) lastSL = L[j];
                        if (lastSH != null && H[i] > lastSH && C[i] < lastSH) { sweepEv = { level: lastSH, high: true }; lastSH = null; }
                        else if (lastSL != null && L[i] < lastSL && C[i] > lastSL) { sweepEv = { level: lastSL, high: false }; lastSL = null; }
                        const disp = bodyAvg[i - 1] != null && Math.abs(C[i] - D[i].open) > bodyAvg[i - 1];
                        if (lastSH != null && C[i] > lastSH) { if (dir === -1 && disp) mssEv = { level: lastSH, bull: true }; dir = 1; lastSH = null; }
                        else if (lastSL != null && C[i] < lastSL) { if (dir === 1 && disp) mssEv = { level: lastSL, bull: false }; dir = -1; lastSL = null; }
                    }
                    if (k === 'mss') { if (!mssEv) return empty;
                        return { lines: [], hist: [], priceLines: [{ price: mssEv.level, color: mssEv.bull ? '#22c55e' : '#ef5350', title: 'MSS ' + (mssEv.bull ? 'Bullish' : 'Bearish') }], value: mssEv.level }; }
                    if (!sweepEv) return empty;
                    return { lines: [], hist: [], priceLines: [{ price: sweepEv.level, color: sweepEv.high ? '#ef5350' : '#22c55e', title: 'Liquidity Sweep ' + (sweepEv.high ? 'High' : 'Low') }], value: sweepEv.level };
                }
                if (k === 'killzone') { // Killzone hari UTC berjalan: London 07:00-10:00 UTC, New York 12:00-15:00 UTC
                    const today = dayCandles(), lon = sessHL(today, 7, 10), ny = sessHL(today, 12, 15), pls = []; let value = null;
                    if (lon) { pls.push({ price: lon.h, color: '#38bdf8', title: 'Killzone London High' }, { price: lon.l, color: '#38bdf8', title: 'Killzone London Low' }); value = (lon.h + lon.l) / 2; }
                    if (ny) { pls.push({ price: ny.h, color: '#f5c542', title: 'Killzone NY High' }, { price: ny.l, color: '#f5c542', title: 'Killzone NY Low' }); value = (ny.h + ny.l) / 2; }
                    if (!pls.length) return empty;
                    return { lines: [], hist: [], priceLines: pls, value };
                }
                if (k === 'schaff') { // Schaff Trend Cycle: MACD 23/50, stokastik 10 dua tahap, faktor 0.5
                    const e23 = emaN(C, 23), e50 = emaN(C, 50);
                    const macd = D.map((_, i) => e23[i] - e50[i]);
                    const pf = halfSmooth(stochOf(macd, 10));
                    const stc = halfSmooth(stochOf(pf, 10)).map((v, i) => i < 49 ? null : v);
                    if (lastVal(stc) == null) return empty;
                    return one(stc);
                }
                if (k === 'smi') { // SMI Blau: rentang 13, EMA ganda 25 lalu 2, sinyal EMA9
                    const dRaw = new Array(D.length).fill(null), rRaw = new Array(D.length).fill(null);
                    for (let i = 12; i < D.length; i++) { const r = hhll(13, i); dRaw[i] = C[i] - (r[0] + r[1]) / 2; rRaw[i] = r[0] - r[1]; }
                    const dS = emaN(emaN(dRaw, 25), 2), rS = emaN(emaN(rRaw, 25), 2);
                    const smi = D.map((_, i) => (i < 36 || dS[i] == null || rS[i] == null) ? null : (rS[i] === 0 ? 0 : 200 * dS[i] / rS[i]));
                    if (lastVal(smi) == null) return empty;
                    return { lines: [line(smi, '#38bdf8', 2), line(emaN(smi, 9), '#ff6d00')], hist: [], priceLines: [], value: lastVal(smi) };
                }
                if (k === 'qqe') { // QQE: RSI14 dihaluskan EMA5, DAR = EMA Wilder(1/14) ganda |delta| x 4.236, garis trailing
                    const fast = emaN(rsiArr(C, 14), 5);
                    const trail = new Array(D.length).fill(null), fastOut = new Array(D.length).fill(null);
                    let a = 0, b = 0, lb = null, sb = null, trend = 1;
                    for (let i = 1; i < D.length; i++) { if (fast[i] == null || fast[i - 1] == null) continue;
                        const d = Math.abs(fast[i] - fast[i - 1]);
                        a += (d - a) / 14; b += (a - b) / 14;
                        const dar = 4.236 * b;
                        if (lb == null) { lb = fast[i] - dar; sb = fast[i] + dar; }
                        else {
                            if (fast[i - 1] < sb && fast[i] > sb) trend = 1;
                            else if (fast[i - 1] > lb && fast[i] < lb) trend = -1;
                            lb = (fast[i - 1] > lb && fast[i] > lb) ? Math.max(lb, fast[i] - dar) : fast[i] - dar;
                            sb = (fast[i - 1] < sb && fast[i] < sb) ? Math.min(sb, fast[i] + dar) : fast[i] + dar;
                        }
                        if (i >= 41) { fastOut[i] = fast[i]; trail[i] = trend === 1 ? lb : sb; }
                    }
                    if (lastVal(fastOut) == null) return empty;
                    return { lines: [line(fastOut, '#4ade80', 2), line(trail, '#ef5350')], hist: [], priceLines: [], value: lastVal(fastOut) };
                }
                if (k === 'wavetrend') { // WaveTrend LazyBear: hlc3, kanal EMA10, CI, WT1 EMA21, WT2 SMA4
                    const ap = D.map(c => (c.high + c.low + c.close) / 3), esa = emaN(ap, 10);
                    const dev = emaN(ap.map((v, i) => Math.abs(v - esa[i])), 10);
                    const ci = ap.map((v, i) => dev[i] > 0 ? (v - esa[i]) / (0.015 * dev[i]) : null);
                    const wt1 = emaN(ci, 21).map((v, i) => i < 30 ? null : v);
                    if (lastVal(wt1) == null) return empty;
                    return { lines: [line(wt1, '#22c55e', 2), line(smaArr(wt1, 4), '#ef5350')], hist: [], priceLines: [], value: lastVal(wt1) };
                }
                if (k === 'squeeze') { // Squeeze Momentum: BB20x2 di dalam KC20x1.5(SMA TR); histogram linreg20 momentum, kuning = squeeze ON
                    const basis = smaArr(C, 20), sd = sdArr(C, 20), trMa = smaArr(trArr(D), 20);
                    const raw = D.map((_, i) => { if (i < 19 || basis[i] == null) return null; const r = hhll(20, i);
                        return C[i] - (((r[0] + r[1]) / 2) + basis[i]) / 2; });
                    const mom = D.map((_, i) => { if (i < 38) return null;
                        const mx = 9.5; let my = 0;
                        for (let j = 0; j < 20; j++) { if (raw[i - 19 + j] == null) return null; my += raw[i - 19 + j]; } my /= 20;
                        let num = 0, den = 0;
                        for (let j = 0; j < 20; j++) { num += (j - mx) * (raw[i - 19 + j] - my); den += (j - mx) * (j - mx); }
                        return my + (den ? num / den : 0) * (19 - mx); });
                    if (lastVal(mom) == null) return empty;
                    const hist = [];
                    for (let i = 0; i < D.length; i++) { if (mom[i] == null) continue;
                        const on = basis[i] != null && sd[i] != null && trMa[i] != null && (basis[i] - 2 * sd[i] > basis[i] - 1.5 * trMa[i]) && (basis[i] + 2 * sd[i] < basis[i] + 1.5 * trMa[i]);
                        const rising = i === 0 || mom[i - 1] == null || mom[i] >= mom[i - 1];
                        hist.push({ time: D[i].time, value: mom[i], color: on ? 'rgba(250,204,21,0.85)' : mom[i] >= 0 ? (rising ? 'rgba(38,166,154,0.85)' : 'rgba(38,166,154,0.45)') : (rising ? 'rgba(239,83,80,0.45)' : 'rgba(239,83,80,0.85)') }); }
                    return { lines: [], hist, priceLines: [], value: lastVal(mom) };
                }
                if (k === 'laguerre') { // Laguerre RSI Ehlers gamma 0.5, skala 0-100, benih tahap = close pertama
                    const g = 0.5, out = new Array(D.length).fill(null);
                    let l0 = C[0], l1 = C[0], l2 = C[0], l3 = C[0];
                    for (let i = 1; i < D.length; i++) {
                        const p0 = l0, p1 = l1, p2 = l2;
                        l0 = (1 - g) * C[i] + g * p0;
                        l1 = -g * l0 + p0 + g * p1;
                        l2 = -g * l1 + p1 + g * p2;
                        l3 = -g * l2 + p2 + g * l3;
                        const cu = Math.max(l0 - l1, 0) + Math.max(l1 - l2, 0) + Math.max(l2 - l3, 0);
                        const cd = Math.max(l1 - l0, 0) + Math.max(l2 - l1, 0) + Math.max(l3 - l2, 0);
                        out[i] = (cu + cd) === 0 ? 50 : 100 * cu / (cu + cd);
                    }
                    return one(out);
                }
                if (k === 'connors') { // Connors RSI (3,2,100): rata-rata RSI3 close, RSI2 streak, percent-rank ROC 100 sebelumnya
                    if (D.length < 102) return empty;
                    const streak = new Array(D.length).fill(0);
                    for (let i = 1; i < D.length; i++) streak[i] = C[i] > C[i - 1] ? Math.max(streak[i - 1], 0) + 1 : C[i] < C[i - 1] ? Math.min(streak[i - 1], 0) - 1 : 0;
                    const r1 = rsiArr(C, 3), r2 = rsiArr(streak, 2);
                    const roc = D.map((_, i) => i === 0 || !C[i - 1] ? null : 100 * (C[i] - C[i - 1]) / C[i - 1]);
                    const out = D.map((_, i) => { if (i < 101 || r1[i] == null || r2[i] == null || roc[i] == null) return null;
                        let below = 0;
                        for (let j = i - 100; j < i; j++) { if (roc[j] == null) return null; if (roc[j] < roc[i]) below++; }
                        return (r1[i] + r2[i] + below) / 3; }); // below/100*100 = below
                    if (lastVal(out) == null) return empty;
                    return one(out);
                }
                if (k === 'rmi') { // RMI Altman: RSI Wilder 14 atas momentum close-close[5]
                    const mom = D.map((_, i) => i < 5 ? null : C[i] - C[i - 5]);
                    const out = rsiArr(mom, 14);
                    if (lastVal(out) == null) return empty;
                    return one(out);
                }
                if (k === 'qstick') return one(smaArr(D.map(c => c.close - c.open), p)); // Qstick: SMA(close-open, p)
            } catch (e) { return empty; }
            return empty;
        }
        function indLastNum(k, period) { const r = indCalc(k, S.D, period); return r && isFinite(r.value) ? r.value : null; }
        function indValuesAll() { const out = {}; Object.keys(DEFIND).forEach(k => { out[k] = indLastNum(k); }); return out; }
        // Gambar indikator baru: overlay di chart utama, osilator di panel
        // sendiri-sendiri bertumpuk (tidak saling menghapus), instans tambahan
        // overlay berperiode lain dari prefs.indExtra.
        function applyExtraIndicators() {
            if (!S.chart) return;
            S.indSeries = S.indSeries || {}; S.instSeries = S.instSeries || {}; S.indPriceLines = S.indPriceLines || {}; S.oscPanes = S.oscPanes || {};
            if (S._indLineSeries !== S.series) { S.indPriceLines = {}; S._indLineSeries = S.series; }
            const setLines = (store, id, calc) => {
                const cur = store[id] || [];
                calc.lines.forEach((ln, i) => {
                    if (!cur[i]) cur[i] = S.chart.addLineSeries({ color: ln.color, lineWidth: ln.width || 1, lineStyle: ln.style || 0, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
                    else { try { cur[i].applyOptions({ color: ln.color, lineWidth: ln.width || 1, lineStyle: ln.style || 0 }); } catch (e) {} }
                    try { cur[i].setData(ln.data); } catch (e) {}
                });
                for (let i = calc.lines.length; i < cur.length; i++) { try { S.chart.removeSeries(cur[i]); } catch (e) {} }
                store[id] = cur.slice(0, calc.lines.length);
            };
            const clearLines = (store, id) => { (store[id] || []).forEach(s2 => { try { S.chart.removeSeries(s2); } catch (e) {} }); delete store[id]; };
            IND_NEW.filter(x => x[3] === 'overlay').forEach(x => {
                const k = x[0], on = prefs.ind[k] && !isIndHidden(k);
                if (!on) { clearLines(S.indSeries, k); (S.indPriceLines[k] || []).forEach(l => { try { S.series.removePriceLine(l); } catch (e) {} }); delete S.indPriceLines[k]; return; }
                const calc = indCalc(k, S.D);
                setLines(S.indSeries, k, calc);
                (S.indPriceLines[k] || []).forEach(l => { try { S.series.removePriceLine(l); } catch (e) {} });
                S.indPriceLines[k] = [];
                calc.priceLines.forEach(pl => { try { S.indPriceLines[k].push(S.series.createPriceLine({ price: pl.price, color: pl.color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: pl.title })); } catch (e) {} });
            });
            const instIds = new Set();
            (prefs.indExtra || []).forEach(inst => {
                instIds.add(inst.id);
                if (inst.hidden) { clearLines(S.instSeries, inst.id); return; }
                setLines(S.instSeries, inst.id, indCalc(inst.key, S.D, inst.period));
            });
            Object.keys(S.instSeries).forEach(id => { if (!instIds.has(id)) clearLines(S.instSeries, id); });
            // Panel osilator bertumpuk: MACD/Stoch lama + osilator baru.
            const oscKeys = ['macd', 'stoch'].concat(IND_NEW.filter(x => x[3] === 'osc').map(x => x[0]))
                .filter(k => prefs.ind[k] && !isIndHidden(k));
            let stack = document.querySelector('.fsc-oscstack');
            if (!stack && S.oscEl && S.oscEl.parentNode) {
                stack = document.createElement('div'); stack.className = 'fsc-oscstack';
                stack.style.cssText = 'flex:none;max-height:34vh;overflow-y:auto;background:#070607';
                S.oscEl.parentNode.insertBefore(stack, S.oscEl.nextSibling);
            }
            Object.keys(S.oscPanes).forEach(k => {
                if (oscKeys.indexOf(k) >= 0) return;
                const pane = S.oscPanes[k];
                const deadChart = pane.chart; pane.chart = null;
                try { if (deadChart) deadChart.remove(); } catch (e) {}
                if (pane.el) pane.el.remove();
                delete S.oscPanes[k];
            });
            oscKeys.forEach(k => {
                if (!stack) return;
                let pane = S.oscPanes[k];
                if (!pane || !pane.el.isConnected) {
                    const el = document.createElement('div');
                    el.className = 'fsc-oscpane'; el.dataset.osc = k;
                    el.style.cssText = 'border-top:1px solid #2E2822;background:#070607';
                    el.innerHTML = '<div style="display:flex;justify-content:space-between;padding:3px 10px 0;font-size:12px;color:#9ca3af;font-family:Poppins,sans-serif"><b style="color:#FAF7F2">' + (IND_LABELS[k] || k) + '</b><span data-oscval></span></div><div data-oscchart style="height:88px"></div>';
                    stack.appendChild(el);
                    const chartEl = el.querySelector('[data-oscchart]');
                    const chart = LightweightCharts.createChart(chartEl, { width: chartEl.clientWidth || 300, height: 88, layout: { background: { color: '#070607' }, textColor: '#9ca3af' }, grid: { vertLines: { color: '#1C1714' }, horzLines: { color: '#1C1714' } }, rightPriceScale: { borderColor: '#2E2822' }, timeScale: { borderColor: '#2E2822', timeVisible: false } });
                    pane = S.oscPanes[k] = { el, chart, series: [], hist: null };
                    try { S.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { try { if (r && pane.chart) pane.chart.timeScale().setVisibleLogicalRange(r); } catch (e) {} }); } catch (e) {}
                }
                const calc = indCalc(k, S.D);
                calc.lines.forEach((ln, i) => {
                    if (!pane.series[i]) {
                        pane.series[i] = pane.chart.addLineSeries({ color: ln.color, lineWidth: ln.width || 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
                        const guides = { cci: [100, -100], willr: [-20, -80], mfi: [80, 20], uo: [70, 30], aroon: [70, 30], stoch: [80, 20], bbpctb: [1, 0], stochrsi: [80, 20], kdj: [80, 20], cmo: [50, -50], choppiness: [61.8, 38.2], demarker: [0.7, 0.3], massindex: [27], schaff: [75, 25], smi: [40, -40], qqe: [50], wavetrend: [60, -60], laguerre: [80, 20], connors: [90, 10], rmi: [70, 30] }[k];
                        if (i === 0 && guides) guides.forEach(gv => { try { pane.series[i].createPriceLine({ price: gv, color: '#4b5563', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: String(gv) }); } catch (e) {} });
                    }
                    try { pane.series[i].setData(ln.data); } catch (e) {}
                });
                for (let i = calc.lines.length; i < pane.series.length; i++) { try { pane.chart.removeSeries(pane.series[i]); } catch (e) {} }
                pane.series = pane.series.slice(0, calc.lines.length);
                if (calc.hist && calc.hist.length) {
                    if (!pane.hist) pane.hist = pane.chart.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
                    try { pane.hist.setData(calc.hist); } catch (e) {}
                } else if (pane.hist) { try { pane.chart.removeSeries(pane.hist); } catch (e) {} pane.hist = null; }
                const vEl = pane.el.querySelector('[data-oscval]');
                if (vEl) vEl.textContent = calc.value == null ? 'data kurang / volume 0' : (+calc.value).toFixed(2);
                try { const r = S.chart.timeScale().getVisibleLogicalRange(); if (r) pane.chart.timeScale().setVisibleLogicalRange(r); } catch (e) {}
                try { pane.chart.resize(pane.el.clientWidth || 300, 88); } catch (e) {}
            });
            if (S.oscEl) S.oscEl.style.display = 'none';
            if (S.oscChart) { try { S.oscChart.remove(); } catch (e) {} S.oscChart = null; S.oscS = S.oscS2 = S.oscH = null; S.oscKind = null; }
        }
        function addIndInstance(key, period) {
            const meta = IND_NEW_MAP[key];
            if (!meta || meta.kind !== 'overlay' || !meta.param) { status('Instans tambahan hanya untuk indikator overlay berperiode.', '#eab308'); return null; }
            const pp = Math.round(+period);
            if (!isFinite(pp) || pp < 2 || pp > 500) { status('Periode instans harus 2-500.', '#eab308'); return null; }
            if ((prefs.indExtra || []).length >= 12) { status('Maksimal 12 instans tambahan.', '#eab308'); return null; }
            if ((prefs.indExtra || []).some(x => x.key === key && +x.period === pp)) { status('Instans ' + meta.label.replace(/ \d+.*$/, '') + ' periode ' + pp + ' sudah terpasang.', '#eab308'); return null; }
            const inst = { id: uid8(), key, period: pp, hidden: false };
            prefs.indExtra.push(inst); savePrefs({}); sync();
            if (S.alive) applyIndicators();
            status('Instans ' + meta.label.replace(/ \d+.*$/, '') + ' periode ' + pp + ' dipasang.', '#4ade80');
            return inst;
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
                    S.rsiChart = LightweightCharts.createChart(S.rsiEl, { width: S.rsiEl.clientWidth, height: 96, layout: { background: { color: '#070607' }, textColor: '#9ca3af' }, grid: { vertLines: { color: '#1C1714' }, horzLines: { color: '#1C1714' } }, rightPriceScale: { borderColor: '#2E2822' }, timeScale: { borderColor: '#2E2822', timeVisible: false } });
                    S.rsiS = S.rsiChart.addLineSeries({ color: '#d4af37', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
                    try { S.rsiS.createPriceLine({ price: 70, color: '#ef5350', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '70' }); S.rsiS.createPriceLine({ price: 30, color: '#22c55e', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '30' }); } catch (e) {}
                    try { S.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { try { if (r && S.rsiChart) S.rsiChart.timeScale().setVisibleLogicalRange(r); } catch (e) {} }); } catch (e) {}
                }
                S.rsiS.setData(rsiData(14));
                try { const r = S.chart.timeScale().getVisibleLogicalRange(); if (r) S.rsiChart.timeScale().setVisibleLogicalRange(r); } catch (e) {}
            } else if (S.rsiEl) {
                S.rsiEl.style.display = 'none';
                if (S.rsiChart) { try { S.rsiChart.remove(); } catch (e) {} S.rsiChart = null; S.rsiS = null; }
            }
            applyExtraIndicators();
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
            if (['candle','heikin','hollow','line','area','baseline','bars','renko','kagi','linebreak','pf'].indexOf(t) < 0) return;
            prefs.chartType = t; savePrefs({}); sync();
            if (S.alive && S.chart && S.D.length) { makeMainSeries(); fitMainRange(); applyIndicators(); S.sig = ''; draw(); }
        }
        function toggleInd(k) {
            if (!prefs.ind || !(k in prefs.ind)) return;
            prefs.ind[k] = !prefs.ind[k];
            savePrefs({}); sync();
            if (prefs.ind[k] && k === 'vwap' && S.td) status('VWAP hanya untuk crypto — volume Twelve Data = 0, jadi VWAP tidak ditampilkan untuk pair ini.', '#eab308');
            if (prefs.ind[k] && k === 'vp' && S.td) status('Volume Profile hanya untuk crypto — volume Twelve Data = 0.', '#eab308');
            if (prefs.ind[k] && k === 'fp' && S.td) status('Footprint hanya untuk crypto — volume Twelve Data = 0, jadi tidak ada delta taker.', '#eab308');
            if (prefs.ind[k] && k === 'fp' && S.yh) status('Footprint hanya untuk crypto — IHSG tidak punya volume taker Binance.', '#eab308');
            if (prefs.ind[k] && k === 'fp' && S.ex) status('Footprint hanya untuk crypto Binance — feed Exness tidak memberi volume taker.', '#eab308');
            if (prefs.ind[k] && VOL_IND.indexOf(k) >= 0 && (S.td || !S.D.some(c => (c.volume || 0) > 0))) status((IND_LABELS[k] || k) + ' butuh volume — feed ini volume 0, panel jujur kosong.', '#eab308');
            if (S.alive) applyIndicators();
        }

        // ---- label indikator ala FS TradeView (Update 5): tiap indikator
        // aktif tampil di kiri atas chart dengan tombol hapus (✕) + sembunyi
        // (mata). Sembunyi BUKAN hapus: garis hilang tapi preferensi tetap,
        // dan mata kedua mengembalikannya. Hapus = toggleInd (tersimpan).
        const IND_LABELS = { ma: 'MA20', ma5: 'MA5', ma10: 'MA10', ma30: 'MA30', ma60: 'MA60', ema: 'EMA50', ema21: 'EMA21', sma100: 'SMA100', sma200: 'SMA200', bb: 'BB 20,2', vwap: 'VWAP', vol: 'Volume', rsi: 'RSI 14', macd: 'MACD', stoch: 'Stoch 14,3', vp: 'Volume Profile', fp: 'Footprint' };
        const IND_ORDER = ['ma5', 'ma10', 'ma30', 'ma60', 'ma', 'ema', 'ema21', 'sma100', 'sma200', 'bb', 'vwap', 'vol', 'rsi', 'macd', 'stoch', 'vp', 'fp'];
        IND_NEW.forEach(x => { IND_LABELS[x[0]] = x[1]; IND_ORDER.push(x[0]); });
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
                if (IND_NEW_MAP[k]) { const v = indLastNum(k); if (v == null) return ''; return IND_NEW_MAP[k].kind === 'osc' ? v.toFixed(2) : fmtP(v); }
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
            const insts = prefs.indExtra || [];
            if (!active.length && !insts.length) { el.innerHTML = ''; el.dataset.sig = ''; el.style.display = 'none'; return; }
            // v53.8: baris header = tombol lipat SELURUH label. Satu ketuk
            // menyembunyikan semua label (garis indikator TETAP tampil);
            // saat terlipat hanya chip "Indikator (n)" yang tampil.
            // Pilihan tersimpan di prefs.legHidden (ikut savePrefs).
            const collapsed = !!prefs.legHidden;
            const head = '<div class="fsc-indlab-h"><span>Indikator (' + (active.length + insts.length) + ')</span><button type="button" data-legact="collapse" title="' + (collapsed ? 'Tampilkan label indikator' : 'Sembunyikan semua label') + '">' + (collapsed ? '›' : '‹') + '</button></div>';
            const html = collapsed ? head : head + active.map(k => {
                const hid = isIndHidden(k);
                return '<div class="fsc-indlab' + (hid ? ' hid' : '') + '" data-k="' + k + '"><span class="fsc-indlab-nm">' + IND_LABELS[k] + '</span><span class="fsc-indlab-vl">' + indLastValue(k) + '</span><button type="button" data-indact="hide" data-k="' + k + '" title="' + (hid ? 'Tampilkan garis' : 'Sembunyikan garis') + '">' + (hid ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M4 4l16 16"/><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-2.7 3.4M6.6 8A16.9 16.9 0 0 0 2.5 12S6 18 12 18c1.5 0 2.9-.4 4.1-1"/></svg>' : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>') + '</button><button type="button" data-indact="del" data-k="' + k + '" title="Hapus indikator">✕</button></div>';
            }).join('') + insts.map(inst => {
                const v = indLastNum(inst.key, inst.period);
                return '<div class="fsc-indlab' + (inst.hidden ? ' hid' : '') + '"><span class="fsc-indlab-nm">' + (IND_LABELS[inst.key] || inst.key).replace(/ \d+.*$/, '') + ' ' + inst.period + '</span><span class="fsc-indlab-vl">' + (v == null ? '' : fmtP(v)) + '</span><button type="button" data-instact="hide" data-id="' + inst.id + '" title="' + (inst.hidden ? 'Tampilkan garis' : 'Sembunyikan garis') + '">' + (inst.hidden ? '◌' : '◉') + '</button><button type="button" data-instact="del" data-id="' + inst.id + '" title="Hapus instans">✕</button></div>';
            }).join('');
            if (el.dataset.sig === html) return;
            el.dataset.sig = html; el.innerHTML = html; el.style.display = 'flex';
        }

        // ---- interaksi menggambar ----
        const uid8 = () => Math.random().toString(36).slice(2, 9);
        const mk = (a, b) => ({ id: uid8(), t: S.tool, a, b: (S.tool === 'hl' || S.tool === 'vl' || S.tool === 'tx' || S.tool === 'avwap') ? null : b, c: S.color });
        const mkPts = (t, pts) => ({ id: uid8(), t, a: pts[0], b: pts[1] || null, pts: pts.map(q => ({ time: q.time, price: q.price })), c: S.color });
        // Riwayat undo/redo drawing sungguhan (snapshot sebelum mutasi):
        // tambah/hapus/geser/ubah/clear semua tercatat. Undo sesudah hapus
        // mengembalikan objek terhapus di posisi semula; Redo menghapus lagi.
        const cloneDr = () => JSON.parse(JSON.stringify(S.dr || []));
        function pushHist(snap) { S.undoStack.push(snap || cloneDr()); if (S.undoStack.length > 50) S.undoStack.shift(); S.redoStack = []; }
        function restoreDr(snap) { S.dr = snap; if (!selectedDrawing()) S.sel = null; persist(); S.sig = ''; draw(); renderObjBar(); }
        function undoDrawing() { if (!S.undoStack.length) { status('Tidak ada yang bisa di-undo.', '#eab308'); return false; } S.redoStack.push(cloneDr()); restoreDr(S.undoStack.pop()); status('Undo gambar — Redo untuk mengembalikan.', '#38bdf8'); return true; }
        function redoDrawing() { if (!S.redoStack.length) { status('Tidak ada yang bisa di-redo.', '#eab308'); return false; } S.undoStack.push(cloneDr()); restoreDr(S.redoStack.pop()); status('Redo gambar.', '#38bdf8'); return true; }
        // Snapshot keadaan sebelum geser: salinan dr dengan geometri asal dg.orig.
        function preDragSnap(dg) { const snap = cloneDr(); const ix = snap.findIndex(d => d.id === dg.d.id); if (ix >= 0) { snap[ix].a = JSON.parse(JSON.stringify(dg.orig.a)); snap[ix].b = dg.orig.b ? JSON.parse(JSON.stringify(dg.orig.b)) : null; if (dg.orig.pts) snap[ix].pts = JSON.parse(JSON.stringify(dg.orig.pts)); else delete snap[ix].pts; if (dg.orig.sl != null) snap[ix].sl = dg.orig.sl; } return snap; }
        // Selesai menggambar satu objek: catat riwayat, simpan, pilih objek.
        function finishDrawing(nd) {
            if (nd.t === 'pos') { nd.sl = nd.a.price - (nd.b.price - nd.a.price) / 2; nd.sym = prefs.pair; nd.status = 'TERBUKA'; try { const arr = lsGet('fs_positions_v1', []); arr.unshift({ id: nd.id, sym: prefs.pair, side: nd.b.price >= nd.a.price ? 'LONG' : 'SHORT', entry: nd.a.price, tp: nd.b.price, sl: nd.sl, status: 'TERBUKA', at: Date.now(), journaled: false }); lsSet('fs_positions_v1', arr.slice(0, 100)); } catch (e) {} }
            pushHist(); S.dr.push(nd); persist(); S.sel = nd.id; renderObjBar();
            const lb = nd.t === 'hl' ? 'Harga ' + fmtP(nd.a.price) : nd.t === 'vl' ? 'Waktu ' + fmtT(nd.a.time) : (TOOL_LABELS[nd.t] || 'Gambar');
            entryToast('Garis ditandai', lb + ' · tersimpan di akun.', { onUndo: () => { const ix = S.dr.indexOf(nd); if (ix >= 0) { pushHist(); S.dr.splice(ix, 1); if (S.sel === nd.id) S.sel = null; persist(); S.sig = ''; draw(); renderObjBar(); } } });
            return nd;
        }
        function addDrawing(t, pts, opts) {
            if (DRAW_TOOLS.indexOf(t) < 0 || !Array.isArray(pts) || !pts.length) return null;
            const cleanPts = pts.filter(q => q && isFinite(+q.time) && isFinite(+q.price)).map(q => ({ time: +q.time, price: +q.price }));
            const need = MULTI_PTS[t] || ((t === 'hl' || t === 'vl' || t === 'tx' || t === 'avwap') ? 1 : 2);
            if (cleanPts.length < need) { status('Titik kurang untuk ' + (TOOL_LABELS[t] || t) + ' (butuh ' + need + ').', '#eab308'); return null; }
            const nd = mkPts(t, cleanPts.slice(0, t === 'path' ? 500 : Math.max(need, cleanPts.length)));
            if (need === 1) { nd.b = null; delete nd.pts; }
            if (opts && opts.c) nd.c = opts.c;
            if (opts && isFinite(+opts.w)) nd.w = Math.min(6, Math.max(0.5, +opts.w));
            if (opts && opts.txt) nd.txt = String(opts.txt).slice(0, 60);
            finishDrawing(nd); S.sig = ''; draw();
            return nd;
        }
        function selectedDrawing() { return S.dr.find(d => d.id === S.sel) || null; }
        function selectDrawing(id) { S.sel = id || null; S.sig = ''; draw(); renderObjBar(); return selectedDrawing(); }
        function deleteDrawing(id) {
            const ix = S.dr.findIndex(d => d.id === id); if (ix < 0) return false;
            const gone = S.dr[ix]; pushHist(); S.dr.splice(ix, 1); if (S.sel === id) S.sel = null;
            persist(); S.sig = ''; draw(); renderObjBar();
            entryToast('Gambar dihapus', (TOOL_LABELS[gone.t] || 'Gambar') + ' dihapus. Ketuk Urungkan untuk mengembalikan.', { onUndo: () => { pushHist(); S.dr.splice(Math.min(ix, S.dr.length), 0, gone); persist(); S.sig = ''; draw(); } });
            return true;
        }
        // Bar per-objek: warna, tebal, alert garis tren, hapus. Muncul saat
        // objek dipilih (ketuk objek di mode Geser / selesai menggambar).
        function renderObjBar() {
            const wrap = document.querySelector('.fsc-wrap'); if (!wrap) return;
            let bar = document.getElementById('fsc-objbar');
            if (!bar || !bar.isConnected || bar.parentNode !== wrap) {
                bar = document.createElement('div'); bar.id = 'fsc-objbar';
                bar.style.cssText = 'position:absolute;top:8px;right:8px;z-index:8;display:none;align-items:center;gap:6px;flex-wrap:wrap;max-width:calc(100% - 16px);background:rgba(7,6,7,.94);border:1px solid #2E2822;border-radius:10px;padding:5px 7px;font-size:12px;color:#e5e7eb;font-family:Poppins,sans-serif';
                bar.innerHTML = '<b id="fsc-obj-name" style="color:#FAF7F2"></b>' +
                    '<label title="Warna objek"><input type="color" id="fsc-obj-color" style="width:34px;height:28px;padding:0;border:1px solid #2E2822;background:#141110;border-radius:6px;vertical-align:middle"></label>' +
                    '<label title="Ketebalan garis"><select id="fsc-obj-width" style="background:#141110;color:#e5e7eb;border:1px solid #2E2822;border-radius:6px;min-height:28px"><option value="1">Tipis</option><option value="1.6">Sedang</option><option value="3">Tebal</option><option value="5">Sangat tebal</option></select></label>' +
                    '<button type="button" data-objact="alert" style="background:#141110;border:1px solid #E11D2E;color:#FAF7F2;border-radius:8px;padding:5px 9px;min-height:32px;cursor:pointer">Alert garis</button>' +
                    '<button type="button" data-objact="del" style="background:#141110;border:1px solid #ef5350;color:#fca5a5;border-radius:8px;padding:5px 9px;min-height:32px;cursor:pointer">Hapus</button>' +
                    '<button type="button" data-objact="close" aria-label="Tutup pilihan objek" style="background:none;border:none;color:#9ca3af;font-size:15px;cursor:pointer;min-width:32px;min-height:32px">✕</button>';
                wrap.appendChild(bar);
                bar.addEventListener('click', e => {
                    const b = e.target.closest('[data-objact]'); if (!b) return;
                    const d = selectedDrawing(); if (!d) { renderObjBar(); return; }
                    if (b.dataset.objact === 'del') deleteDrawing(d.id);
                    else if (b.dataset.objact === 'close') selectDrawing(null);
                    else if (b.dataset.objact === 'alert') { if (d.t === 'tl') createTrendAlert(d.id); else status('Alert garis hanya untuk Garis Tren.', '#eab308'); }
                });
                bar.addEventListener('input', e => { const d = selectedDrawing(); if (!d) return; if (e.target.id === 'fsc-obj-color') { if (bar._histC !== d.id) { pushHist(); bar._histC = d.id; } d.c = e.target.value; persist(); S.sig = ''; draw(); } });
                bar.addEventListener('change', e => { const d = selectedDrawing(); if (!d) return; if (e.target.id === 'fsc-obj-color') bar._histC = null; if (e.target.id === 'fsc-obj-width' && d.w !== +e.target.value) { pushHist(); d.w = +e.target.value; persist(); S.sig = ''; draw(); } });
            }
            const d = selectedDrawing();
            if (!d) { bar.style.display = 'none'; return; }
            bar.style.display = 'flex';
            bar.querySelector('#fsc-obj-name').textContent = TOOL_LABELS[d.t] || d.t;
            const col = bar.querySelector('#fsc-obj-color'); if (/^#[0-9a-fA-F]{6}$/.test(d.c || '')) col.value = d.c;
            bar.querySelector('#fsc-obj-width').value = String(d.w || 1.6);
            bar.querySelector('[data-objact="alert"]').style.display = d.t === 'tl' ? '' : 'none';
        }
        // Geser objek apa pun: snapshot titik asal, gerak = delta waktu/harga.
        function startDrag(best, dp0) {
            S.sel = best.id; renderObjBar();
            return { d: best, moved: 0, start: { time: dp0.time, price: dp0.price }, orig: JSON.parse(JSON.stringify({ a: best.a, b: best.b, pts: best.pts || null, sl: best.sl == null ? null : best.sl })) };
        }
        function moveDrag(dp) {
            const dg = S.drag; if (!dg) return;
            const dt = dp.time - dg.start.time, dpr = dp.price - dg.start.price, o = dg.orig, d = dg.d;
            if (d.t === 'hl') { d.a = { time: o.a.time, price: o.a.price + dpr }; return; }
            if (d.t === 'vl') { d.a = { time: o.a.time + dt, price: o.a.price }; return; }
            const shift = q => q ? { time: q.time + dt, price: q.price + dpr } : null;
            d.a = shift(o.a); d.b = shift(o.b);
            if (o.pts) d.pts = o.pts.map(shift);
            if (o.sl != null) d.sl = o.sl + dpr;
        }
        function segDist(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)); }
        function dist(d, p) {
            const A = toPx(d.a), B = d.b ? toPx(d.b) : null; if (!A) return 1e9;
            if (d.t === 'hl') return Math.abs(p.y - A.y);
            if (d.t === 'vl') return Math.abs(p.x - A.x);
            if (d.t === 'tx') return Math.hypot(p.x - A.x, p.y - A.y);
            if (d.t === 'avwap') { const pts = avwapPts(d.a).map(q => toPx({ time: q.time, price: q.v })).filter(Boolean); let m = 1e9; for (let i = 1; i < pts.length; i++) m = Math.min(m, segDist(p, pts[i - 1], pts[i])); return m; }
            if (!B) return 1e9;
            if (d.t === 'pos') return Math.min(Math.abs(p.y - A.y), Math.abs(p.y - B.y));
            if (d.t === 'tl') return segDist(p, A, B);
            if (d.t === 'rc' || d.t === 'sd' || d.t === 'dm') { const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y); return Math.min(segDist(p, { x: x1, y: y1 }, { x: x2, y: y1 }), segDist(p, { x: x2, y: y1 }, { x: x2, y: y2 }), segDist(p, { x: x2, y: y2 }, { x: x1, y: y2 }), segDist(p, { x: x1, y: y2 }, { x: x1, y: y1 })); }
            if (d.t === 'fb') { let m = segDist(p, A, B); FIB.forEach(l => { const y = S.series.priceToCoordinate(d.b.price + (d.a.price - d.b.price) * l); if (y != null && p.x >= Math.min(A.x, B.x) - 6) m = Math.min(m, Math.abs(p.y - y)); }); return m; }
            if (d.t === 'fbe') { let m = segDist(p, A, B); FIB_EXT.forEach(l => { const y = S.series.priceToCoordinate(d.b.price + (d.b.price - d.a.price) * l); if (y != null && p.x >= Math.min(A.x, B.x) - 6) m = Math.min(m, Math.abs(p.y - y)); }); return m; }
            if (d.t === 'fbf') { let m = segDist(p, A, B); FIB_FAN.forEach(l => { const y = S.series.priceToCoordinate(d.a.price + (d.b.price - d.a.price) * l); if (y != null) m = Math.min(m, segDist(p, A, { x: B.x, y })); }); return m; }
            if (d.t === 'fbt') { const dx = B.x - A.x; let m = 1e9; FIB_TZ.forEach(k => { const x = A.x + dx * k; m = Math.min(m, Math.abs(p.x - x)); }); return m; }
            if (d.t === 'fbc') { const r0 = Math.hypot(B.x - A.x, B.y - A.y), rr = Math.hypot(p.x - A.x, p.y - A.y); let m = 1e9; FIB_CIR.forEach(l => { m = Math.min(m, Math.abs(rr - r0 * l)); }); return m; }
            if (d.t === 'fbs') { const pts = spiralPts(d.a, d.b); let m = 1e9; for (let i = 1; i < pts.length; i++) m = Math.min(m, segDist(p, pts[i - 1], pts[i])); return m; }
            if (d.t === 'fbw') { const B2 = { x: B.x, y: 2 * A.y - B.y }; return Math.min(segDist(p, A, B), segDist(p, A, B2)); }
            if (['chan','pitch','ruler','elliott','harmonic','tri','arc','path','arrow'].indexOf(d.t) >= 0) {
                const P = ptsOf(d).map(toPx).filter(Boolean); if (!P.length) return 1e9;
                let m = 1e9;
                const seg = (x1,y1,x2,y2) => { m = Math.min(m, segDist(p,{x:x1,y:y1},{x:x2,y:y2})); };
                if (d.t === 'chan' && P.length >= 2) { const C = P[2] || {x:P[0].x,y:P[0].y+40}; const dx=C.x-P[0].x, dy=C.y-P[0].y; seg(P[0].x,P[0].y,P[1].x,P[1].y); seg(P[0].x+dx,P[0].y+dy,P[1].x+dx,P[1].y+dy); seg(P[0].x+dx/2,P[0].y+dy/2,P[1].x+dx/2,P[1].y+dy/2); return m; }
                if (d.t === 'pitch' && P.length >= 2) { const C = P[2] || {x:P[1].x+40,y:P[1].y}; const M={x:(P[1].x+C.x)/2,y:(P[1].y+C.y)/2}; const vx=M.x-P[0].x, vy=M.y-P[0].y; seg(P[0].x,P[0].y,M.x+vx,M.y+vy); seg(P[1].x,P[1].y,P[1].x+2*vx,P[1].y+2*vy); seg(C.x,C.y,C.x+2*vx,C.y+2*vy); return m; }
                if (d.t === 'arc' && P.length >= 2) { const cx=(P[0].x+P[1].x)/2, cy=(P[0].y+P[1].y)/2; const rx=Math.max(4,Math.abs(P[1].x-P[0].x)/2), ry=Math.max(4,Math.abs(P[1].y-P[0].y)/2||rx*0.5); let prev=null; for (let i=0;i<=24;i++){ const th=Math.PI-(i/24)*Math.PI; const q={x:cx+rx*Math.cos(th),y:cy-ry*Math.sin(th)}; if(prev) seg(prev.x,prev.y,q.x,q.y); prev=q; } return m; }
                for (let i=1;i<P.length;i++) seg(P[i-1].x,P[i-1].y,P[i].x,P[i].y);
                if (d.t === 'tri' && P.length >= 3) seg(P[2].x,P[2].y,P[0].x,P[0].y);
                if (P.length === 1) m = Math.hypot(p.x-P[0].x, p.y-P[0].y);
                return m;
            }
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
            S.tool = t; S.first = null; S.prev = null; S.pts = null; S.sig = '';
            if (S.cv) { S.cv.style.pointerEvents = t === 'hand' ? 'none' : 'auto'; S.cv.style.cursor = t === 'erase' ? 'not-allowed' : 'crosshair'; }
            document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
            const db = $('#fsc-drawbtn'); if (db) db.classList.toggle('on', t !== 'hand');
            const hints = { hand: '', tl: 'Seret garis, atau tap 2 titik', hl: 'Tap/seret ke level harga — sentuh garis untuk menggeser', vl: 'Tap/seret ke waktu — sentuh garis untuk menggeser', rc: 'Seret kotak, atau tap 2 sudut', sd: 'Seret zona Supply, atau tap 2 sudut (atas & bawah)', dm: 'Seret zona Demand, atau tap 2 sudut (atas & bawah)', tx: 'Tap di chart, lalu tulis catatan', fb: 'Seret dari swing awal ke akhir', fbe: 'Seret dari swing awal ke akhir — level extension di luar', fbf: 'Seret dari titik awal ke akhir — kipas dari titik awal', fbt: 'Seret untuk lebar zona waktu — garis vertikal kelipatan Fib', fbc: 'Seret dari pusat ke tepi — lingkaran konsentris Fib', fbs: 'Seret dari pusat — spiral Fibonacci (perkiraan)', fbw: 'Seret dari titik awal — baji menyebar dari titik awal', avwap: 'Tap titik jangkar — VWAP dari titik itu (butuh volume, crypto)', fvrp: 'Seret rentang waktu — profil volume pada rentang itu (butuh volume, crypto)', pos: 'Seret dari Entry ke Target (TP) — arah Long/Short otomatis, SL awal RR 1:2, analisa saja bukan eksekusi', chan: 'Tap 3 titik: garis utama A-B, lalu C untuk lebar kanal', pitch: 'Tap 3 titik: gagang, lalu dua jangkar', ruler: 'Seret dari titik awal ke akhir — selisih harga, %, dan candle', elliott: 'Tap 6 titik gelombang 0-1-2-3-4-5', harmonic: 'Tap 5 titik X-A-B-C-D', tri: 'Tap 3 sudut segitiga', arc: 'Seret diameter busur', path: 'Seret bebas mengikuti jari/mouse', arrow: 'Seret dari pangkal ke ujung panah', erase: 'Tap gambar untuk menghapus' };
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
                    if (!S.alive || !S.chart || !S.series || S.tool === 'erase' || S.tool === 'path' || MULTI_PTS[S.tool] || S.first || (S.pts && S.pts.length)) return;
                    if (e.target.closest && e.target.closest('button, .fsc-entry-card, .fsc-replaybar, #fsc-indlabels, .fsc-msg, input, select, textarea')) return;
                    if (!e.target.closest || !e.target.closest('.fsc-chart, .fsc-cv')) return;
                    const r = cv.getBoundingClientRect(); const q = { x: e.clientX - r.left, y: e.clientY - r.top };
                    let best = null, bd = 14;
                    S.dr.forEach(dd => { if (S.tool !== 'hand' && dd.t !== S.tool) return; const k = dist(dd, q); if (k < bd) { bd = k; best = dd; } });
                    if (!best) return;
                    const dp0 = fromPx(q.x, q.y); if (!dp0) return;
                    e.preventDefault(); e.stopPropagation();
                    S.down = { x: e.clientX, y: e.clientY };
                    S.drag = startDrag(best, dp0);
                    S.sig = ''; draw(); showTapCrosshair(dp0);
                    status('Objek dipilih: ' + (TOOL_LABELS[best.t] || best.t) + ' — seret untuk menggeser, atur warna/tebal di bar objek.', '#38bdf8');
                    const mv = ev => {
                        if (!S.drag) return;
                        const dg = S.drag;
                        const rr = cv.getBoundingClientRect(); const qq = { x: ev.clientX - rr.left, y: ev.clientY - rr.top };
                        const dp = fromPx(qq.x, qq.y); if (!dp) return;
                        if (S.down) dg.moved = Math.max(dg.moved, Math.hypot(ev.clientX - S.down.x, ev.clientY - S.down.y));
                        moveDrag(dp);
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
                        if (Math.max(dg.moved, mvv) >= 8) { pushHist(preDragSnap(dg)); persist(); }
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
                    if (S.sel) { S.sel = null; renderObjBar(); S.sig = ''; draw(); }
                    showTapCrosshair(dp);
                });
            }
            const pt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
            cv.addEventListener('pointerdown', e => {
                if (S.tool === 'hand') return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
                const q = pt(e);
                if (S.tool === 'erase') {
                    let best = null, bd = 16; S.dr.forEach(d => { const k = dist(d, q); if (k < bd) { bd = k; best = d; } });
                    if (best) { const _ix = S.dr.indexOf(best); pushHist(); S.dr = S.dr.filter(d => d !== best); if (S.sel === best.id) { S.sel = null; renderObjBar(); } persist(); S.sig = ''; draw(); entryToast('Garis dihapus', 'Ketuk Urungkan untuk mengembalikan garis.', { onUndo: () => { pushHist(); S.dr.splice(Math.min(_ix, S.dr.length), 0, best); persist(); S.sig = ''; draw(); } }); }
                    return;
                }
                // v4.5 drag: sentuh TEPAT pada garis hl/vl/tl yang sudah ada
                // (<=14px via dist(), tool sama, bukan alur 2-tap) lalu seret
                // -> garis ikut pindah. Jauh dari garis -> pasang baru di bawah.
                if (!S.first && !MULTI_PTS[S.tool] && S.tool !== 'path') {
                    const dp0 = fromPx(q.x, q.y);
                    if (dp0) {
                        let best = null, bd = 14; S.dr.forEach(dd => { if (dd.t !== S.tool) return; const k = dist(dd, q); if (k < bd) { bd = k; best = dd; } });
                        if (best) {
                            S.down = { x: e.clientX, y: e.clientY };
                            S.drag = startDrag(best, dp0);
                            S.sig = ''; draw(); showTapCrosshair(dp0);
                            status('Objek dipilih: ' + (TOOL_LABELS[best.t] || best.t) + ' — seret untuk menggeser.', '#38bdf8');
                            return;
                        }
                    }
                }
                const dp = fromPx(q.x, q.y); if (!dp) return;
                S.down = { x: e.clientX, y: e.clientY };
                if (MULTI_PTS[S.tool]) {
                    S.pts = (S.pts || []).concat([dp]);
                    if (S.pts.length >= MULTI_PTS[S.tool]) { const nd = mkPts(S.tool, S.pts); S.pts = null; S.prev = null; finishDrawing(nd); setTool('hand'); }
                    else { S.prev = mkPts(S.tool, S.pts); status((TOOL_LABELS[S.tool] || S.tool) + ': titik ' + S.pts.length + '/' + MULTI_PTS[S.tool] + ' — tap titik berikutnya.', '#38bdf8'); draw(); }
                    showTapCrosshair(dp); return;
                }
                if (S.tool === 'path') { S.pts = [dp]; S._pathPx = q; S.prev = mkPts('path', S.pts); draw(); showTapCrosshair(dp); return; }
                if (!S.first) { S.first = dp; S.fresh = true; } else S.fresh = false;
                S.prev = mk(S.first, dp); draw(); showTapCrosshair(dp);
            });
            cv.addEventListener('pointermove', e => {
                if (S.tool === 'hand' || S.tool === 'erase') return;
                const q = pt(e), dp = fromPx(q.x, q.y); if (!dp) return; showTapCrosshair(dp);
                if (S.drag) {
                    const dg = S.drag;
                    if (S.down) dg.moved = Math.max(dg.moved, Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y));
                    moveDrag(dp);
                    S.sig = ''; draw(); showTapCrosshair(dp); return;
                }
                if (S.tool === 'path' && S.pts && S.pts.length) {
                    if (!S._pathPx || Math.hypot(q.x - S._pathPx.x, q.y - S._pathPx.y) > 4) { S.pts.push(dp); S._pathPx = q; S.prev = mkPts('path', S.pts); draw(); }
                    return;
                }
                if (MULTI_PTS[S.tool] && S.pts && S.pts.length) { S.prev = mkPts(S.tool, S.pts.concat([dp])); draw(); return; }
                if (!S.first) return; S.prev = mk(S.first, dp); draw();
            });
            cv.addEventListener('pointerup', e => {
                if (S.drag) {
                    const dg = S.drag; S.drag = null;
                    const mv = S.down ? Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y) : 0; S.down = null;
                    S.sig = ''; draw();
                    if (Math.max(dg.moved, mv) >= 8) { pushHist(preDragSnap(dg)); persist(); }
                    clearTapCrosshairSoon(); return;
                }
                if (S.tool === 'path' && S.pts) {
                    const pts = S.pts; S.pts = null; S.prev = null; S.down = null;
                    if (pts.length >= 3) finishDrawing(mkPts('path', pts)); else status('Kurva terlalu pendek — seret lebih jauh.', '#eab308');
                    setTool('hand'); clearTapCrosshairSoon(); return;
                }
                if (MULTI_PTS[S.tool]) { S.down = null; return; }
                if (S.tool === 'hand' || S.tool === 'erase' || !S.first || !S.down) return;
                const moved = Math.hypot(e.clientX - S.down.x, e.clientY - S.down.y), q = pt(e), dp = fromPx(q.x, q.y);
                S.down = null;
                if (S.tool === 'tx') {
                    if (dp) { const txt = prompt('Catatan di chart:', ''); if (txt) { const d = mk(S.first, dp); d.txt = String(txt).slice(0, 60); finishDrawing(d); } }
                    S.first = null; S.prev = null; S.sig = ''; setTool('hand'); clearTapCrosshairSoon(); return;
                }
                if (S.tool !== 'hl' && S.tool !== 'vl' && S.tool !== 'avwap' && S.fresh && moved < 8) { S.prev = null; draw(); status('Tap titik kedua…', '#38bdf8'); return; }
                if (dp) finishDrawing(mk(S.first, dp));
                S.first = null; S.prev = null; S.sig = '';
                // v4.6: tool garis horizontal/vertikal TETAP AKTIF setelah 1
                // garis terpasang — ketuk berikutnya langsung menandai level
                // berikutnya (sebelumnya tool auto-reset ke tangan, jadi
                // hanya 1 garis yang pernah terpasang). Tool 2-titik tetap
                // kembali ke tangan setelah bentuk selesai.
                if (S.tool === 'hl' || S.tool === 'vl' || S.tool === 'avwap') { draw(); } else { setTool('hand'); }
                clearTapCrosshairSoon();
            });
            cv.addEventListener('pointercancel', () => { S.first = null; S.prev = null; S.pts = null; S.down = null; S.drag = null; draw(); clearTapCrosshairNow(); });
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
            S.tick = q; checkAlerts(q.p);
            S._updAt = Date.now();
            if (['heikin','renko','kagi','linebreak','pf'].indexOf(prefs.chartType) >= 0) refreshMainSeries();
            else { const _dc = dispCandle(c); const u = (['candle','hollow','bars'].indexOf(prefs.chartType) >= 0) ? _dc : { time: c.time, value: _dc.close }; S.series.update(u); }
            applyIndicators();
        }

        // ---- buka / tutup chart ----
        function close() {
            S.alive = false; S.id++; clearInterval(S.poll); clearInterval(S.multiPoll); S.multiPoll = null; stopCd(); stopReplay(true);
            if (S.chart) { try { S.chart.remove(); } catch (e) {} S.chart = null; }
            if (S.rsiChart) { try { S.rsiChart.remove(); } catch (e) {} S.rsiChart = null; }
            if (S.oscChart) { try { S.oscChart.remove(); } catch (e) {} S.oscChart = null; }
            if (S.oscPanes) Object.keys(S.oscPanes).forEach(k => { try { if (S.oscPanes[k].chart) S.oscPanes[k].chart.remove(); } catch (e) {} }); S.oscPanes = {}; S.indSeries = {}; S.instSeries = {}; S.indPriceLines = {}; S.sel = null;
            if (S.multi) S.multi.forEach(m => { try { if (m.chart) m.chart.remove(); } catch (e) {} if (m.el) m.el.remove(); }); S.multi = [];
            const area = document.getElementById('fsc-chartarea'); if (area) area.classList.remove('fsc-l2', 'fsc-l4');
            S.maS = S.emaS = S.volS = S.rsiS = null; S.bbU = S.bbM = S.bbL = S.ema21S = S.sma100S = S.sma200S = S.vwapS = null; S.ma5S = S.ma10S = S.ma30S = S.ma60S = null; S.vpLines = []; S.oscS = S.oscS2 = S.oscH = null; S.oscKind = null; S.rsiEl = null; S.oscEl = null; S.head = null; S.tick = null; S.td = null; S.ex = null; S.cb = null; S.kr = null; S.vsrc = null; S.yh = false; S._feedFallback = null; S._feedSrcLabel = null; S._feedFbDetail = null; S.bsEl = null; S.fpEl = null; S.disp = null; S.proxy = null; S.srcLabel = null; S._updAt = null; S._clamped = false; S._xhManual = false; S._stale = false; S._staleAge = 0;
            const bar = $('#fsc-bar'); if (bar) bar.classList.remove('mine');
            closeDrawSheet(); closeIndMenu();
        }
        async function open(box, pair, tfKey) {
            close(); const id = S.id; const sym = toBin(pair); const T = tfOf(tfKey);
            if (box && box.id === 'tv_v60') { box.style.height = ''; } else if (document.getElementById('chart-tab') && document.getElementById('chart-tab').classList.contains('fsc-full')) { box.style.height = ''; } else { box.style.height = (window.innerWidth <= 768 ? '500px' : '520px'); } box.style.minHeight = ''; S.sym = sym; S.tool = 'hand';
            box.innerHTML = '<div style="position:relative;width:100%;height:100%;display:flex;flex-direction:column"><div class="fsc-dtools"><button type="button" class="fsc-dtoggle" data-act="drawtoggle" title="Tampilkan / sembunyikan alat gambar">✏️</button><button type="button" data-tool="hand" title="Geser">✋</button><button type="button" data-tool="tl" title="Garis Tren">╱</button><button type="button" data-tool="hl" title="Garis Horizontal">─</button><button type="button" data-tool="vl" title="Garis Vertikal">│</button><button type="button" data-tool="rc" title="Kotak">▭</button><button type="button" data-fly="fib" title="Fibonacci">📈</button><button type="button" data-fly="vol" title="Anchored VWAP / Volume Profile">📊</button><button type="button" data-tool="tx" title="Teks">🔤</button><button type="button" data-tool="sd" title="Supply">🟥</button><button type="button" data-tool="dm" title="Demand">🟦</button><button type="button" data-tool="erase" title="Hapus gambar">🧽</button><button type="button" data-act="undo" title="Undo">↶</button><button type="button" data-act="redo" title="Redo">↷</button><button type="button" data-tool="pos" title="Posisi Long/Short">⇅</button><button type="button" data-act="drawsheet" title="Semua alat gambar">✏️</button></div><div class="fsc-flyout" id="fsc-fly-fib" style="top:154px"><div class="fsc-fly-h">FIBONACCI</div><button type="button" data-tool="fb">📈 Retracement</button><button type="button" data-tool="fbe">📈 Extension</button><button type="button" data-tool="fbf">🪭 Fan</button><button type="button" data-tool="fbt">🕐 Time Zone</button><button type="button" data-tool="fbc">⭕ Circles</button><button type="button" data-tool="fbs">🌀 Spiral</button><button type="button" data-tool="fbw">🔻 Wedge</button></div><div class="fsc-flyout" id="fsc-fly-vol" style="top:200px"><div class="fsc-fly-h">VWAP / VOLUME</div><button type="button" data-tool="avwap">〰️ Anchored VWAP</button><button type="button" data-tool="fvrp">📊 Volume Profile</button></div><div class="fsc-head" style="display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;padding:6px 10px;background:#070607;border-bottom:1px solid #2E2822;font-size:12px;color:#e5e7eb">' + FSFeed.pillHtml('chart') + '</div><div class="fsc-bs" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:5px 10px;background:#070607;border-bottom:1px solid #2E2822;font-size:12px;color:#e5e7eb"><span>Bid <b class="fsc-bs-bid" style="color:#ef5350">—</b></span><span>Ask <b class="fsc-bs-ask" style="color:#26a69a">—</b></span><span>Spread <b class="fsc-bs-spr">—</b></span><span style="color:#9ca3af;font-size:12px">Order MT5 real — akun 452018804</span><span style="flex:1"></span><button type="button" class="fsc-bs-sell" style="background:#3f1d1d;border:1px solid #ef5350;color:#fca5a5;border-radius:8px;padding:6px 16px;font-size:12px;font-weight:700;cursor:pointer;min-height:40px;font-family:Poppins,sans-serif">Jual</button><button type="button" class="fsc-bs-buy" style="background:#12351f;border:1px solid #22c55e;color:#86efac;border-radius:8px;padding:6px 16px;font-size:12px;font-weight:700;cursor:pointer;min-height:40px;font-family:Poppins,sans-serif">Beli</button></div><div class="fsc-wrap" style="position:relative;flex:1;min-height:0;overflow:hidden"><div class="fsc-chart" style="position:absolute;inset:0"></div><canvas class="fsc-cv" style="position:absolute;left:0;top:0;z-index:3;pointer-events:none;touch-action:none"></canvas><div class="fsc-msg" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px;color:#9ca3af;font-size:12px;pointer-events:none"></div><div id="fsc-indlabels"></div><button type="button" class="fsc-xh-close" id="fsc-xh-close" title="Tutup crosshair">✕ crosshair</button><div class="fsc-replaybar" id="fsc-replaybar" style="display:none"><span class="fsc-rp-lbl" id="fsc-rp-lbl">Replay 0/0</span><button type="button" data-rp="restart" title="Kembali ke titik mulai">⏮</button><button type="button" data-rp="toggle" title="Play / Pause">▶</button><button type="button" data-rp="step" title="Maju 1 candle">⏭</button><button type="button" data-rp="speed" title="Kecepatan">1×</button><button type="button" data-rp="exit" title="Keluar dari Replay">✕</button></div></div><div class="fsc-rsi" style="height:96px;flex:none;display:none;border-top:1px solid #2E2822"></div><div class="fsc-osc" style="height:110px;flex:none;display:none;border-top:1px solid #2E2822"></div><div class="fsc-fp" style="flex:none;display:none;border-top:1px solid #2E2822;padding:6px 10px;background:#070607;font-size:12px;color:#e5e7eb;max-height:190px;overflow-y:auto"></div></div>';
            // v52: host chart.html (#tv_v60) punya bar atas sendiri (SELL/BUY + OHLC di #fsc-topbar) — div .fsc-head/.fsc-bs bawaan box dihapus; host lain tetap pakai.
            if (box && box.id === 'tv_v60') { const _hb = box.querySelector('.fsc-head'); if (_hb) _hb.remove(); const _bb = box.querySelector('.fsc-bs'); if (_bb) _bb.remove(); }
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
            const _retryOn = (box && box.id === 'tv_v60') ? "FSChart.open(document.getElementById('tv_v60'),FSChart.prefs().pair,FSChart.prefs().tf)" : 'updateChart(true)';
            const fail = (t, keepFeed) => { msg.style.pointerEvents = 'auto'; const _fc = FSFeed.get(pair); msg.innerHTML = '<div>⚠️ ' + t + (_fc ? '<br><span style="color:#9ca3af;font-size:12px">Harga terakhir ' + fmtP(_fc.p) + ' · ' + FSFeed.wib(_fc.at) + ' WIB (' + FSFeed.ago(_fc.at) + ')</span>' : '<br><span style="color:#9ca3af;font-size:12px">Belum ada harga tersimpan untuk pair ini.</span>') + '<br><br><button class="fsc-b on" onclick="' + _retryOn + '">Coba lagi</button></div>'; if (!keepFeed) FSFeed.setStatus('chart', 'dead', S._feedSrcLabel || '', '', pair); };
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
                const wantSrc = prefs.src || 'ex';
                // v52-B: pair Exness SELALU Exness (tanpa TD sama sekali),
                // kecuali varian eksplisit .CB/.KR yang dipilih pengguna.
                let src = resolveSrc(pair, wantSrc);
                const exPair = !ihsg && !variantSrc(pair) && !!exSymbol(pair);
                if (exPair) src = 'ex';
                let data, tk, td = null, exSym = null, yh = false, exWarn = '';
                let cbP = null, krP = null, feedFallback = null, exFailed = false;
                if (src !== wantSrc && !exPair) { prefs.src = src; savePrefs({}); exWarn = 'Sumber ' + (SRC_LABEL[wantSrc] || wantSrc) + ' tidak menyediakan ' + dispOfPair(pair) + ' — kembali ke ' + (SRC_LABEL[src] || src) + '.'; }
                else if (exPair && prefs.src !== 'ex') { prefs.src = 'ex'; savePrefs({}); }
                if (ihsg) {
                    if (tdAllowed()) { try { const r = await Promise.all([tdKlines('JKSE', tfKey), tdQuote('JKSE')]); data = r[0]; tk = r[1]; td = 'JKSE'; setSrcNote('td', 'IHSG'); } catch (e) {} }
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
                    if (exSym && EX_DEMO_MISSING.has(exSym)) {
                        // v52: SOL/DOGE tidak ada di akun demo Exness (502
                        // MARKET_INSTRUMENT_NOT_FOUND) — langsung ke spot
                        // Binance Vision, TANPA retry Exness / TD.
                        exSym = null; exFailed = true; feedFallback = 'Exness';
                        exWarn = 'Exness demo tidak menyediakan ' + pair + ' — memakai harga spot Binance.';
                    } else if (exSym) {
                        try { const r = await Promise.all([exCandles(exSym, tfKey), exQuote(exSym)]); data = r[0]; tk = r[1]; setSrcNote('ex', pair); } catch (e) {
                            // v53.36 (QC ronde 15): Exness gagal (mis. upstream
                            // 429) TIDAK BOLEH bikin chart kosong — jatuh ke
                            // Twelve Data/Binance, sumber ditulis jujur di pill.
                            exSym = null; exFailed = true; feedFallback = 'Exness';
                            exWarn = 'Feed Exness gagal (' + (e.message || 'error') + ') — kembali ke Twelve Data.';
                        }
                    } else { prefs.src = 'td'; savePrefs({}); sync(); exWarn = 'Exness tidak menyediakan ' + pair + ' — kembali ke Twelve Data.'; }
                }
                if (!ihsg && !exSym && !cbP && !krP) {
                    const t2 = tdSym(pair);
                    if (t2 && src !== 'bin') {
                        // v52-B: blok ini hanya untuk pair DI LUAR set Exness
                        // (pair Exness tidak pernah sampai sini: src dipaksa
                        // 'ex' + gagal = fail jujur). TD dijaga circuit breaker.
                        if (tdAllowed()) { try { const r = await Promise.all([tdKlines(t2, tfKey), tdQuote(t2)]); data = r[0]; tk = r[1]; td = t2; setSrcNote('td', pair); } catch (e) {} }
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
                // v52: kejujuran candle basi — /ex/candles masih basi sampai
                // Worker v52.1 ditempel (from=now). Bila candle terakhir
                // tertinggal > 2x durasi TF, tampilkan status jujur; JANGAN
                // tampilkan candle basi seolah live. Quote tetap jalan.
                const _lastT = data.length ? data[data.length - 1].time : 0;
                const _staleAge = _lastT ? Math.floor(Date.now() / 1000) - _lastT : 0;
                S._stale = !!(_lastT && _staleAge > 2 * (T[3] || 900));
                S._staleAge = _staleAge;
                if (S._stale) status('⚠ Data candle tertinggal ' + Math.max(1, Math.round(_staleAge / 60)) + ' mnt — perbaikan Worker v52.1 belum ditempel; harga live tetap jalan lewat quote.', '#eab308');
                // v51 P0-01: sumber aktif + harga terakhir dicatat — pill
                // feed jujur (OK / fallback + sumber pengganti) + cache.
                const _srcLabel = exSym ? 'Exness' : cbP ? 'Coinbase' : krP ? 'Kraken' : yh ? 'Yahoo Finance' : td ? 'Twelve Data' : 'Binance';
                S._feedFallback = feedFallback; S._feedSrcLabel = _srcLabel;
                S._feedFbDetail = _srcLabel === 'Binance' && sym === 'PAXGUSDT' ? 'Binance PAXG' : _srcLabel;
                if (tk) FSFeed.set(pair, tk, _srcLabel);
                if (feedFallback) FSFeed.setStatus('chart', 'fallback', feedFallback, S._feedFbDetail, pair);
                else if (S._stale) FSFeed.setStatus('chart', 'fallback', 'Exness', 'candle tertinggal — menunggu Worker v52.1', pair);
                else FSFeed.setStatus('chart', 'ok', _srcLabel, '', pair);
                S.D = data; S.dr = dr; S.undoStack = []; S.redoStack = []; S.tick = tk; S.td = td; S.ex = exSym; S.cb = cbP; S.kr = krP; S.vsrc = variantSrc(pair); S.yh = yh; S.disp = ihsg ? 'IHSG' : dispOfPair(pair); S.proxy = (!td && !exSym && !cbP && !krP && !yh && !!tdSym(pair)) ? 'via PAXG · Binance' : null; S.srcLabel = td ? 'Twelve Data' : exSym ? 'Exness' : cbP ? 'Coinbase' : krP ? 'Kraken' : yh ? 'Yahoo Finance' : 'Binance'; S._updAt = Date.now(); S.el = $('.fsc-chart', box); S.cv = $('.fsc-cv', box); S.head = $('.fsc-head', box); S.bsEl = $('.fsc-bs', box); S.fpEl = $('.fsc-fp', box); S.rsiEl = $('.fsc-rsi', box); S.oscEl = $('.fsc-osc', box);
                S.chart = LightweightCharts.createChart(S.el, { width: S.el.clientWidth, height: S.el.clientHeight, layout: { background: { color: '#070607' }, textColor: '#9ca3af' }, grid: { vertLines: { color: '#1C1714' }, horzLines: { color: '#1C1714' } }, rightPriceScale: { borderColor: '#2E2822' }, timeScale: { borderColor: '#2E2822', timeVisible: true, rightOffset: 10, tickMarkFormatter: fmtTick }, crosshair: { mode: 0, vertLine: { color: 'rgba(250,247,242,0.4)', labelBackgroundColor: '#A8121F' }, horzLine: { color: 'rgba(250,247,242,0.4)', labelBackgroundColor: '#A8121F' } } });
                makeMainSeries(); applyIndicators(); S._xhBound = false; bindXhOhlc();
                fitMainRange();
                try { S.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (!r) return; S.multi.forEach(mp => { try { if (mp.chart) mp.chart.timeScale().setVisibleLogicalRange(r); } catch (e) {} }); }); } catch (e) {}
                try { const r = S.chart.timeScale().getVisibleLogicalRange(); if (r && S.rsiChart) S.rsiChart.timeScale().setVisibleLogicalRange(r); } catch (e) {}
                msg.remove(); bindCanvas(); S.alive = true; /* v4g: applyIndicators() ran above while S.alive was still false, so renderIndLabels() cleared the labels and updateTopbar() showed '—'. Re-run both now that the chart is alive, otherwise every pair/TF switch (and reload) leaves a blank topbar + no indicator labels until the 5s poll tick. */ renderIndLabels(); updateHeader(); S.sig = ''; applyTheme(); renderMulti();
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
                            (await kl(sym, T[1], '&limit=2')).forEach(c => { const L = S.D[S.D.length - 1]; if (L && c.time < L.time) return; if (L && L.time === c.time) S.D[S.D.length - 1] = c; else if (!L || c.time > L.time) S.D.push(c); if (['heikin','renko','kagi','linebreak','pf'].indexOf(prefs.chartType) < 0) { const _dc = dispCandle(c); const u = (['candle','hollow','bars'].indexOf(prefs.chartType) >= 0) ? _dc : { time: c.time, value: _dc.close }; try { S.series.update(u); } catch (e2) {} } }); if (['heikin','renko','kagi','linebreak','pf'].indexOf(prefs.chartType) >= 0) refreshMainSeries(); const _Lb = S.D[S.D.length - 1]; if (_Lb) checkAlerts(_Lb.close); applyIndicators(); if (_Lb) qFresh = { p: _Lb.close, pc: S.tick ? S.tick.pc : null };
                        }
                        // v52-C1: harga live keluar jangkauan / candle baru =
                        // ikut ke bar terbaru + autoscale — TAPI hanya bila
                        // pengguna masih di ujung kanan (belum pan menjauh).
                        try {
                            const _vr = S.chart.timeScale().getVisibleLogicalRange();
                            if (_vr && _vr.to >= S.D.length - 2) { S.chart.timeScale().scrollToPosition(5, false); S.chart.priceScale('right').applyOptions({ autoScale: true }); }
                        } catch (e3) {}
                        // v52: staleness dihitung ulang tiap tick — quote yang
                        // meng-append candle baru menyembuhkan status basi.
                        const _lt = S.D.length ? S.D[S.D.length - 1].time : 0;
                        S._stale = !!(_lt && (Math.floor(Date.now() / 1000) - _lt) > 2 * (T[3] || 900));
                        // v51 P0-01: tick segar dicache + pill feed diperbarui.
                        if (qFresh) FSFeed.set(pair, qFresh, S._feedSrcLabel || '');
                        if (S._feedFallback) FSFeed.setStatus('chart', 'fallback', S._feedFallback, S._feedFbDetail || '', pair);
                        else if (S._stale) FSFeed.setStatus('chart', 'fallback', 'Exness', 'candle tertinggal — menunggu Worker v52.1', pair);
                        else FSFeed.setStatus('chart', 'ok', S._feedSrcLabel || '', '', pair);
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
                // v52: hitung mundur close candle — selalu jalan setelah
                // open() (tanpa syarat fullmode; standalone tidak punya itu).
                startCd();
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
            if (b.dataset.act === 'mt5-buy') { mt5OpenDialog('buy'); return true; }
            if (b.dataset.act === 'mt5-sell') { mt5OpenDialog('sell'); return true; }
            if (b.dataset.act === 'mt5-pos') { openMt5Positions(); return true; }
            if (b.dataset.act === 'buy') { tradeInfo('buy'); return true; }
            if (b.dataset.act === 'sell') { tradeInfo('sell'); return true; }
            if (b.dataset.act === 'replay') { toggleReplay(); return true; }
            if (b.dataset.act === 'shot') { shotPNG(); return true; }
            if (b.dataset.act === 'theme') { toggleTheme(); return true; }
            if (b.dataset.act === 'alert') { openAlertSheet(); return true; }
            if (b.dataset.ctype) { setChartType(b.dataset.ctype); closeSheets(); return true; }
            if (b.dataset.ind) { toggleInd(b.dataset.ind); return true; }
            if (b.dataset.indclose) { closeIndMenu(); return true; }
            if (b.dataset.inddel) { toggleInd(b.dataset.inddel); renderAnaActive(); return true; }
            if (b.dataset.src) { setSrc(b.dataset.src); return true; }
            if (b.dataset.tf) { savePrefs({ tf: b.dataset.tf }); sync(); updateChart(true); closeSheets(); return true; }
            if (b.dataset.tool) { setTool(S.tool === b.dataset.tool && b.dataset.tool !== 'hand' ? 'hand' : b.dataset.tool); closeDrawSheet(); return true; }
            if (b.dataset.act === 'undo') { undoDrawing(); closeDrawSheet(); return true; }
            if (b.dataset.act === 'redo') { redoDrawing(); closeDrawSheet(); return true; }
            if (b.dataset.act === 'clear') { if (S.dr.length && confirm('Hapus SEMUA gambar di ' + S.sym + '?')) { pushHist(); S.dr = []; S.sel = null; renderObjBar(); persist(); S.sig = ''; draw(); } closeDrawSheet(); return true; }
            return false;
        }

        // ---- Daftar Pantau (list bersih) ----
        const WL_GROUPS = [
            { g: 'EMAS', items: [['XAUUSD', 'XAU/USD', 'Emas / Dollar A.S.', '🥇', 'emas gold'], ['XAGUSD', 'XAG/USD', 'Perak / Dollar A.S.', '🥈', 'perak silver'], ['XPTUSD', 'XPT/USD', 'Platina / Dollar A.S.', '⬜', 'platina platinum'], ['XPDUSD', 'XPD/USD', 'Paladium / Dollar A.S.', '⬜', 'paladium palladium']] },
            { g: 'SAHAM', items: [['IHSG', 'IHSG', 'Indeks Harga Saham Gabungan', '🇮🇩']] },
            { g: 'FOREX', items: [['EURUSD', 'EUR/USD', 'Euro / Dollar A.S.', '€'], ['GBPUSD', 'GBP/USD', 'Pound / Dollar A.S.', '£'], ['USDJPY', 'USD/JPY', 'Dollar A.S. / Yen Jepang', '¥'], ['AUDUSD', 'AUD/USD', 'Dolar Australia / Dollar A.S.', '$'], ['USDCAD', 'USD/CAD', 'Dollar A.S. / Dolar Kanada', '$'], ['USDCHF', 'USD/CHF', 'Dollar A.S. / Franc Swiss', '₣'], ['NZDUSD', 'NZD/USD', 'Dolar NZ / Dollar A.S.', '$'], ['EURJPY', 'EUR/JPY', 'Euro / Yen Jepang', '€'], ['GBPJPY', 'GBP/JPY', 'Pound / Yen Jepang', '£'], ['EURGBP', 'EUR/GBP', 'Euro / Pound', '€'], ['EURAUD', 'EUR/AUD', 'Euro / Dolar Australia', '€'], ['EURCHF', 'EUR/CHF', 'Euro / Franc Swiss', '€'], ['EURCAD', 'EUR/CAD', 'Euro / Dolar Kanada', '€'], ['EURNZD', 'EUR/NZD', 'Euro / Dolar NZ', '€'], ['GBPCHF', 'GBP/CHF', 'Pound / Franc Swiss', '£'], ['GBPAUD', 'GBP/AUD', 'Pound / Dolar Australia', '£'], ['GBPCAD', 'GBP/CAD', 'Pound / Dolar Kanada', '£'], ['GBPNZD', 'GBP/NZD', 'Pound / Dolar NZ', '£'], ['AUDJPY', 'AUD/JPY', 'Dolar Australia / Yen Jepang', '$'], ['AUDCHF', 'AUD/CHF', 'Dolar Australia / Franc Swiss', '$'], ['AUDCAD', 'AUD/CAD', 'Dolar Australia / Dolar Kanada', '$'], ['AUDNZD', 'AUD/NZD', 'Dolar Australia / Dolar NZ', '$'], ['CADJPY', 'CAD/JPY', 'Dolar Kanada / Yen Jepang', '$'], ['CHFJPY', 'CHF/JPY', 'Franc Swiss / Yen Jepang', '₣'], ['NZDJPY', 'NZD/JPY', 'Dolar NZ / Yen Jepang', '$'], ['NZDCAD', 'NZD/CAD', 'Dolar NZ / Dolar Kanada', '$'], ['NZDCHF', 'NZD/CHF', 'Dolar NZ / Franc Swiss', '$'], ['USDSGD', 'USD/SGD', 'Dollar A.S. / Dolar Singapura', '$'], ['USDHKD', 'USD/HKD', 'Dollar A.S. / Dolar Hong Kong', '$'], ['USDMXN', 'USD/MXN', 'Dollar A.S. / Peso Meksiko', '$'], ['USDZAR', 'USD/ZAR', 'Dollar A.S. / Rand Afrika Selatan', '$'], ['USDTRY', 'USD/TRY', 'Dollar A.S. / Lira Turki', '$'], ['USDPLN', 'USD/PLN', 'Dollar A.S. / Zloty Polandia', '$'], ['USDCNH', 'USD/CNH', 'Dollar A.S. / Yuan Offshore', '$']] },
            { g: 'INDEKS', items: [['US30', 'US30', 'Dow Jones 30 (Exness)', '🇺🇸'], ['US100', 'US100', 'Nasdaq 100 (Exness)', '🇺🇸'], ['US500', 'US500', 'S&P 500 (Exness)', '🇺🇸'], ['DE40', 'DE40', 'DAX 40 (Exness)', '🇩🇪'], ['UK100', 'UK100', 'FTSE 100 (Exness)', '🇬🇧'], ['JP225', 'JP225', 'Nikkei 225 (Exness)', '🇯🇵'], ['AU200', 'AU200', 'ASX 200 (Exness)', '🇦🇺'], ['FR40', 'FR40', 'CAC 40 (Exness)', '🇫🇷'], ['EUSTX50', 'EUSTX50', 'Euro Stoxx 50 (Exness)', '🇪🇺'], ['HK50', 'HK50', 'Hang Seng 50 (Exness)', '🇭🇰']] },
            { g: 'ENERGI', items: [['USOIL', 'USOIL', 'Minyak Mentah WTI (Exness)', '🛢'], ['UKOIL', 'UKOIL', 'Minyak Mentah Brent (Exness)', '🛢'], ['NGAS', 'NGAS', 'Gas Alam (Exness)', '🔥']] },
            { g: 'CRYPTO', items: [['BTC', 'BTC', 'Bitcoin', '₿'], ['ETH', 'ETH', 'Ethereum', 'Ξ'], ['SOL', 'SOL', 'Solana', '◎'], ['BNB', 'BNB', 'BNB', '◆'], ['XRP', 'XRP', 'XRP', '✕'], ['DOGE', 'DOGE', 'Dogecoin', 'Ð'], ['ADA', 'ADA', 'Cardano', '₳'], ['LINK', 'LINK', 'Chainlink', '⬡'], ['AVAX', 'AVAX', 'Avalanche', '▲'], ['DOT', 'DOT', 'Polkadot', '●'], ['MATIC', 'MATIC', 'Polygon', '⬡'], ['TRX', 'TRX', 'TRON', '◈'], ['ATOM', 'ATOM', 'Cosmos', '⚛'], ['NEAR', 'NEAR', 'NEAR Protocol', 'Ⓝ'], ['UNI', 'UNI', 'Uniswap', '🦄'], ['LTC', 'LTC', 'Litecoin', 'Ł'], ['PAXG', 'PAXG', 'PAX Gold', '🥇', 'xau emas gold']] }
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
            // v52-B: Exness dulu untuk SEMUA pair Exness (tanpa TD); TD hanya
            // untuk pair di luar set Exness + dijaga circuit breaker.
            const exS = exSymbol(key);
            if (exS && !EX_DEMO_MISSING.has(exS)) { try { const q = await exQuote(exS); if (q) return Object.assign({ src: 'Exness' }, q); } catch (e) {} }
            if (!exS) {
                const td = tdSym(key);
                if (td && tdAllowed()) { try { const q = await tdQuote(td); if (q) return Object.assign({ src: 'Twelve Data' }, q); } catch (e) {} }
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
        // v52: host chart.html (#tv_v60) hanya menampilkan 17 simbol
        // (watchlist + pencarian simbol); host lain tetap daftar penuh.
        const WL17 = new Set(['XAUUSD', 'XAGUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'NZDUSD', 'EURJPY', 'GBPJPY', 'BTC', 'ETH', 'SOL', 'XRP', 'LTC', 'DOGE']);
        function wlGroups() { return WL_GROUPS; } // v54.24: daftar penuh 69 symbol berkelompok (bukan 17) — sama di chart & pencarian
        function renderWatchlist() {
            const list = $('#fsc-wl-list'); if (!list) return;
            const q = ($('#fsc-wl-search').value || '').toLowerCase();
            list.innerHTML = wlListHtml(q);
            fillWlPrices(list);
        }
        function openWatchlist() { renderWatchlist(); openSheet('fsc-wlsheet'); }
        // ---- Daftar Pantau samping chart (desktop) + Pencarian Simbol ----
        function wlListHtml(q) {
            return wlGroups().map(gr => {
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
            wlGroups().forEach(gr => {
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
        function openAnalysisSheet() { renderAnaDetail(); renderAnaActive(); syncEconToggleBtn(); mt5Check(); openSheet('fsc-anasheet'); }
        function renderAnaActive() {
            const el = document.getElementById('fsc-ana-active'); if (!el) return;
            const active = IND_ORDER.filter(k => prefs.ind && prefs.ind[k]);
            if (!active.length) { el.innerHTML = '<div class="fsc-note">Belum ada indikator aktif. Ketuk "Indikator" di atas untuk memasang.</div>'; return; }
            el.innerHTML = '<div class="fsc-note" style="margin-bottom:4px">Indikator aktif — ✕ untuk hapus, ikon mata di label chart untuk sembunyikan:</div>' + active.map(k => '<div class="fsc-arow" style="cursor:default">' + IND_LABELS[k] + (isIndHidden(k) ? ' <span style="color:#9ca3af">(tersembunyi)</span>' : '') + ' <span style="color:#9ca3af">' + indLastValue(k) + '</span><button type="button" data-inddel="' + k + '" style="background:none;border:none;color:#ef4444;font-size:14px;cursor:pointer" title="Hapus indikator">✕</button></div>').join('');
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
        function loadAlerts() {
            S.alerts = lsGet('fs_alerts_v1', []); if (!Array.isArray(S.alerts)) S.alerts = [];
            // Migrasi sekali dari format lama fstradeview fs_tv_alerts {sym,cond,price,at}
            try {
                if (!localStorage.getItem('fs_alerts_migrated_v1')) {
                    const legacy = lsGet('fs_tv_alerts', []);
                    if (Array.isArray(legacy)) legacy.forEach(it => {
                        if (!it || !isFinite(+it.price)) return;
                        let sym = String(it.sym || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
                        if (/^(BTC|ETH|SOL|XRP|LTC|DOGE)USD$/.test(sym)) sym = sym.slice(0, -3);
                        const cand = { sym: sym, price: +it.price, dir: it.cond === 'below' ? -1 : 1, at: it.at || Date.now() };
                        if (!S.alerts.some(a => String(a.sym).toUpperCase() === cand.sym && +a.price === cand.price && (a.dir >= 0) === (cand.dir >= 0))) S.alerts.push(cand);
                    });
                    lsSet('fs_alerts_v1', S.alerts);
                    localStorage.setItem('fs_alerts_migrated_v1', '1');
                }
            } catch (e) {}
        }
        function saveAlerts() { lsSet('fs_alerts_v1', S.alerts); }
        const voiceOn = () => { try { return localStorage.getItem('fs_alert_voice_v1') === '1' || localStorage.getItem('fs_voice_alert_v1') === '1'; } catch (e) { return false; } };
        function setVoice(on, silent) {
            try { localStorage.setItem('fs_alert_voice_v1', on ? '1' : '0'); localStorage.setItem('fs_voice_alert_v1', on ? '1' : '0'); } catch (e) {}
            const b = document.getElementById('fsc-alert-voice');
            if (b) { b.textContent = on ? 'Voice: Nyala' : 'Voice: Mati'; b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
            if (on && !silent) speakAlert('Voice alert nyala. Alert akan diucapkan di perangkat ini saat halaman terbuka.');
            return !!on;
        }
        function speakAlert(msg) {
            if (!voiceOn()) return false;
            try {
                if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { status('Voice tidak didukung browser ini.', '#eab308'); return false; }
                const u = new SpeechSynthesisUtterance(msg); u.lang = 'id-ID'; u.rate = 1;
                window.speechSynthesis.speak(u); return true;
            } catch (e) { return false; }
        }
        function trendLinePrice(a, t) {
            const A = a.a, B = a.b; if (!A || !B || B.time === A.time) return null;
            return A.price + (B.price - A.price) * ((t - A.time) / (B.time - A.time));
        }
        function createTrendAlert(drawId) {
            const d = S.dr.find(x => x.id === drawId && x.t === 'tl');
            if (!d) { status('Pilih Garis Tren dulu untuk alert garis.', '#eab308'); return null; }
            const last = S.D && S.D.length ? S.D[S.D.length - 1] : null;
            if (!last) { status('Feed belum ada — alert garis belum bisa dipasang.', '#eab308'); return null; }
            const lineNow = trendLinePrice({ a: d.a, b: d.b }, last.time);
            if (lineNow == null || !isFinite(lineNow)) { status('Garis tren vertikal tidak bisa jadi alert sentuh.', '#eab308'); return null; }
            const al = { type: 'trend', sym: S.sym || toBin(prefs.pair || 'XAUUSD'), drawId: d.id, a: { time: d.a.time, price: d.a.price }, b: { time: d.b.time, price: d.b.price }, dir: last.close >= lineNow ? -1 : 1, at: Date.now() };
            S.alerts.push(al); saveAlerts(); renderAlerts();
            status('Alert garis tren dipasang: kena saat harga menyentuh garis (sekarang garis di ' + fmtP(lineNow) + ').', '#4ade80');
            return al;
        }
        function createIndAlert(key, thr, dir) {
            if (!key || !(key in DEFIND)) { status('Pilih indikator aktif dulu.', '#eab308'); return null; }
            const v = indLastNum(key);
            if (v == null) { status('Nilai ' + (IND_LABELS[key] || key) + ' belum tersedia (data kurang / volume 0) — alert belum dipasang.', '#eab308'); return null; }
            const t = +thr;
            if (!isFinite(t)) { status('Masukkan ambang angka yang benar.', '#eab308'); return null; }
            const dd = dir < 0 ? -1 : 1;
            const al = { type: 'ind', sym: S.sym || toBin(prefs.pair || 'XAUUSD'), ind: key, thr: t, dir: dd, armed: dd > 0 ? v < t : v > t, at: Date.now() };
            S.alerts.push(al); saveAlerts(); renderAlerts();
            status('Alert indikator dipasang: ' + (IND_LABELS[key] || key) + (dd > 0 ? ' naik melewati ' : ' turun melewati ') + t + ' (sekarang ' + v.toFixed(2) + ')' + (al.armed ? '.' : ' — sudah melewati ambang, menunggu kembali lalu melewati lagi.'), '#4ade80');
            return al;
        }
        function alertLabel(a) {
            if (a.type === 'trend') { const lp = trendLinePrice(a, Math.floor(Date.now() / 1000)); return a.sym + ' Garis Tren' + (lp != null && isFinite(lp) ? ' @ ' + fmtP(lp) : ''); }
            if (a.type === 'ind') return a.sym + ' ' + (IND_LABELS[a.ind] || a.ind) + (a.dir >= 0 ? ' ▲ ≥ ' : ' ▼ ≤ ') + a.thr;
            return a.sym + ' ' + (a.dir >= 0 ? '▲ ≥' : '▼ ≤') + ' <b style="color:#FAF7F2">' + fmtP(a.price) + '</b>';
        }
        function renderAlerts() {
            const el = document.getElementById('fsc-alert-list'); if (!el) return;
            if (!S.alerts || !S.alerts.length) { el.innerHTML = '<div class="fsc-note">Belum ada alert terpasang.</div>'; return; }
            el.innerHTML = S.alerts.map((a, i) => '<div class="fsc-arow" style="cursor:default"><span style="color:#e5e7eb;font-size:12px">' + alertLabel(a) + (a.hitAt ? ' <span style="color:#E11D2E;font-weight:700">KENA</span>' : '') + '</span><button type="button" data-ai="' + i + '" aria-label="Hapus peringatan" style="background:none;border:none;color:#ef4444;font-size:14px;cursor:pointer">✕</button></div>').join('');
        }
        function refreshAlertForm() {
            const tsel = document.getElementById('fsc-alert-trend');
            if (tsel) {
                const tls = S.dr.filter(d => d.t === 'tl');
                tsel.innerHTML = tls.length ? tls.map((d, i) => '<option value="' + d.id + '">Garis Tren ' + (i + 1) + ' (' + fmtP(d.a.price) + ' → ' + fmtP(d.b.price) + ')</option>').join('') : '<option value="">Belum ada Garis Tren — gambar dulu</option>';
                if (S.sel && tls.some(d => d.id === S.sel)) tsel.value = S.sel;
            }
            const isel = document.getElementById('fsc-alert-ind');
            if (isel) {
                const act = IND_ORDER.filter(k => prefs.ind && prefs.ind[k] && indLastNum(k) != null);
                isel.innerHTML = act.length ? act.map(k => '<option value="' + k + '">' + (IND_LABELS[k] || k) + ' (' + indLastNum(k).toFixed(2) + ')</option>').join('') : '<option value="">Belum ada indikator aktif bernilai</option>';
            }
            setVoice(voiceOn(), true);
        }
        function openAlertSheet() { renderAlerts(); refreshAlertForm(); const inp = document.getElementById('fsc-alert-price'); if (inp && S.D && S.D.length) inp.placeholder = 'Harga target… (terakhir ' + fmtP(S.D[S.D.length - 1].close) + ')'; openSheet('fsc-alertsheet'); }
        function checkAlerts(p, indVals) {
            try { let _chg=false; S.dr.forEach(d=>{ if(d.t!=='pos'||d.status==='WIN'||d.status==='LOSS')return; const long=d.b.price>=d.a.price; if(long?p>=d.b.price:p<=d.b.price){d.status='WIN';_chg=true;} else if(long?p<=d.sl:p>=d.sl){d.status='LOSS';_chg=true;} if(_chg){const arr=lsGet('fs_positions_v1',[]);arr.forEach(x=>{if(x.id===d.id)x.status=d.status;});lsSet('fs_positions_v1',arr); status('Posisi '+(long?'LONG':'SHORT')+' '+d.status+' — catat ke Journal dari tab Quant/Portofolio FS TradeView.', d.status==='WIN'?'#22c55e':'#ef4444');} }); if(_chg){persist();S.sig='';draw();} } catch(e) {}
            if (!S.alerts || !S.alerts.length || !isFinite(p)) return;
            const sym = S.sym;
            const nowT = (S.D && S.D.length) ? S.D[S.D.length - 1].time : Math.floor(Date.now() / 1000);
            let changed = false;
            S.alerts.forEach(a => {
                if (a.sym !== sym || a.hitAt) return;
                let hit = false, msg = '';
                if (a.type === 'trend') {
                    const live = S.dr.find(d => d.id === a.drawId && d.t === 'tl');
                    const src = live ? { a: live.a, b: live.b } : a;
                    const lp = trendLinePrice(src, nowT);
                    if (lp == null || !isFinite(lp)) return;
                    hit = a.dir >= 0 ? p >= lp : p <= lp;
                    msg = 'Alert garis tren ' + sym + ' menyentuh garis di ' + fmtP(lp) + ' (harga ' + fmtP(p) + ')';
                } else if (a.type === 'ind') {
                    const v = (indVals && isFinite(+indVals[a.ind])) ? +indVals[a.ind] : indLastNum(a.ind);
                    if (v == null || !isFinite(v)) return;
                    if (!a.armed) { if (a.dir >= 0 ? v < a.thr : v > a.thr) { a.armed = true; changed = true; } return; }
                    hit = a.dir >= 0 ? v >= a.thr : v <= a.thr;
                    msg = 'Alert indikator ' + (IND_LABELS[a.ind] || a.ind) + ' ' + sym + ' melewati ' + a.thr + ' (sekarang ' + v.toFixed(2) + ')';
                } else {
                    hit = a.dir >= 0 ? p >= a.price : p <= a.price;
                    msg = 'Alert ' + sym + ' menyentuh ' + fmtP(a.price) + ' (harga ' + fmtP(p) + ')';
                }
                if (!hit) return;
                a.hitAt = Date.now(); changed = true;
                beep(); speakAlert(msg);
                status(msg, '#FAF7F2');
                try { if (window.showToast) window.showToast('Alert FS TradeView', msg, 'ok'); } catch (e) {}
                try { if (window.Notification && Notification.permission === 'granted') new Notification('Peringatan FS TradeView', { body: msg }); } catch (e) {}
            });
            if (changed) { saveAlerts(); renderAlerts(); }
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
            if (S.replay) { if (S.replay.timer) { clearTimeout(S.replay.timer); clearInterval(S.replay.timer); S.replay.timer = null; } if (S.fullD && S.fullD.length) { S.D = S.fullD; S.fullD = null; if (S.alive) { makeMainSeries(); applyIndicators(); try { S.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, S.D.length - 90), to: S.D.length + 10 }); } catch (e) {} } } S.replay = null; }
            syncReplayBtn(); syncReplayBar();
            if (!silent) status('⏹ Replay berhenti — data penuh kembali.', '#9ca3af');
        }
        function shotPNG() {
            if (!S.alive || !S.chart) { status('Buka chart dulu untuk screenshot.', '#eab308'); return; }
            try {
                const box = S.el; const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
                const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
                g.fillStyle = prefs.theme === 'light' ? '#ffffff' : '#070607'; g.fillRect(0, 0, w, h);
                const lwc = box.querySelector('canvas'); if (lwc) g.drawImage(lwc, 0, 0, w, h);
                if (S.cv) g.drawImage(S.cv, 0, 0, w, h);
                const a = document.createElement('a'); a.download = 'fs-tradeview-' + (S.sym || 'chart') + '-' + (tfOf(prefs.tf)[2] || '') + '.png'; a.href = cv.toDataURL('image/png'); a.click();
                status('Screenshot tersimpan.', '#4ade80');
            } catch (e) { status('Screenshot gagal: ' + (e.message || e), '#ef4444'); }
        }
        function themeColors() { return prefs.theme === 'light' ? { bg: '#ffffff', text: '#131722', grid: '#e0e3eb', border: '#e0e3eb', headBg: '#ffffff', headTx: '#131722' } : { bg: '#070607', text: '#9ca3af', grid: '#1C1714', border: '#2E2822', headBg: '#070607', headTx: '#e5e7eb' }; }
        function applyTheme() {
            if (!S.chart) return; const tc = themeColors();
            try { S.chart.applyOptions({ layout: { background: { color: tc.bg }, textColor: tc.text }, grid: { vertLines: { color: tc.grid }, horzLines: { color: tc.grid } }, rightPriceScale: { borderColor: tc.border }, timeScale: { borderColor: tc.border } }); } catch (e) {}
            try { if (S.rsiChart) S.rsiChart.applyOptions({ layout: { background: { color: tc.bg }, textColor: tc.text }, grid: { vertLines: { color: tc.grid }, horzLines: { color: tc.grid } }, rightPriceScale: { borderColor: tc.border }, timeScale: { borderColor: tc.border } }); } catch (e) {}
            try { if (S.oscChart) S.oscChart.applyOptions({ layout: { background: { color: tc.bg }, textColor: tc.text }, grid: { vertLines: { color: tc.grid }, horzLines: { color: tc.grid } }, rightPriceScale: { borderColor: tc.border } }); } catch (e) {}
            try { if (S.head) { S.head.style.background = tc.headBg; S.head.style.color = tc.headTx; } if (S.bsEl) { S.bsEl.style.background = tc.headBg; S.bsEl.style.color = tc.headTx; } if (S.fpEl) { S.fpEl.style.background = tc.bg; S.fpEl.style.color = tc.headTx; } } catch (e) {}
            try { if (S.rsiEl) S.rsiEl.style.background = tc.bg; if (S.oscEl) S.oscEl.style.background = tc.bg; } catch (e) {}
        }


        function entryToast(t, m, opts) { try { if (window.showToast) { window.showToast(t, m, 'ok', opts); return; } } catch (e) {} status(m, '#38bdf8'); }
        // ---- v52-C+: ORDER MT5 REAL (wiring, BUKAN eksekusi otomatis) ----
        // BUY/SELL chart -> dialog konfirmasi -> POST /ex/order HANYA setelah
        // konfirmasi. Kontrak Worker v52.1 (worker-v52-1-order.js):
        // body {symbol, side, volume, stop_loss?, take_profit?, deviation?,
        // comment?, idempotency_key?}; volume 0.01-1.00 step 0.01.
        // 202 ACK != terisi — poll /ex/operation tiap 3 dtk maks 20x.
        // Tanpa kunci tulis (403 mt5_not_connected) = "MT5 belum terhubung",
        // TIDAK PERNAH sukses palsu, TIDAK ADA jalan pintas pencatatan.
        // Pencatatan Monitor (users/<uid>/trades, entry_style 'MT5 Real',
        // src 'mt5-live', nomor tiket) HANYA saat posisi TUTUP.
        // Batas risiko akun San: modal ~25 ribu, target profit 100/hari,
        // rugi harian MAKS = target harian (1:1) = 100, prioritas #1 JANGAN MC.
        const MT5_DAILY_LIMIT = 100;
        const MT5_CENT_PER_USD = 100;
        const MT5_ORDERS_KEY = 'fs_mt5_orders_v1';
        const MT5 = { state: 'unknown', account: null, positions: [], prevPos: {}, lastCheck: 0, checking: null, posTimer: null, dlgSide: 'buy', dlgPrice: null, dlgExSym: null, sending: false, dlgBusy: false, riskSeq: 0 };
        function mt5FmtAcct(v) { return (v == null || !isFinite(v)) ? '—' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: 2 }); }
        function mt5FmtMoney(v, ccy) {
            if (v == null || !isFinite(v)) return '—';
            const n = Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const sym = { USD: '$', JPY: '¥', GBP: '£', EUR: '€', CHF: 'CHF ', CAD: 'CAD ', AUD: 'A$ ', NZD: 'NZ$ ' }[ccy] || ((ccy || '') + ' ');
            return sym + n;
        }
        function mt5FmtPx(p, key) {
            if (p == null || !isFinite(p)) return '—';
            const k = String(key || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[CM]$/, '');
            let dp = 2;
            if (k.indexOf('JPY') >= 0) dp = 3;
            else if (k === 'XRPUSD' || k === 'LTCUSD' || k === 'DOGEUSD') dp = 4;
            else if (/^(EUR|GBP|AUD|NZD|CAD|CHF)/.test(k) || /EUR|GBP|AUD|NZD|CAD|CHF/.test(k)) dp = 5;
            return Number(p).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
        }
        // Ukuran kontrak STANDAR per simbol (PERKIRAAN — bukan angka server).
        // Dipakai HANYA untuk perkiraan rugi maks dari SL + nilai nominal.
        function mt5ContractSize(sym) {
            const s = String(sym || '').toUpperCase();
            if (s === 'XAUUSD') return { size: 100, unit: 'oz' };
            if (s === 'XAGUSD') return { size: 5000, unit: 'oz' };
            if (s === 'XPTUSD' || s === 'XPDUSD') return { size: 100, unit: 'oz' };
            if (s === 'USOIL' || s === 'UKOIL') return { size: 1000, unit: 'barel' };
            if (s === 'NGAS') return { size: 10000, unit: 'mmBtu' };
            if (/^(BTC|ETH|SOL|XRP|LTC|DOGE|BNB|ADA|LINK|AVAX|DOT|MATIC|TRX|ATOM|NEAR|UNI)USD$/.test(s)) return { size: 1, unit: 'koin' };
            if (/^[A-Z]{6}$/.test(s)) return { size: 100000, unit: 'unit' };
            return null;
        }
        function mt5QuoteCcy(sym) {
            const s = String(sym || '').toUpperCase();
            if (s === 'USOIL' || s === 'UKOIL' || s === 'NGAS') return 'USD';
            if (/^[A-Z]{6}$/.test(s)) return s.slice(3);
            return null;
        }
        async function mt5QuoteToUsd(ccy) {
            if (!ccy || ccy === 'USD') return 1;
            let pair = null, invert = false;
            if (ccy === 'JPY') { pair = 'USDJPY'; invert = true; }
            else if (ccy === 'GBP') pair = 'GBPUSD';
            else if (ccy === 'EUR') pair = 'EURUSD';
            else if (ccy === 'CHF') { pair = 'USDCHF'; invert = true; }
            else if (ccy === 'CAD') { pair = 'USDCAD'; invert = true; }
            else if (ccy === 'AUD') pair = 'AUDUSD';
            else if (ccy === 'NZD') pair = 'NZDUSD';
            else return null;
            try { const q = await exQuote(exSymbol(pair)); const mid = (q.bid != null && q.ask != null) ? (q.bid + q.ask) / 2 : q.p; if (!mid || !isFinite(mid) || mid <= 0) return null; return invert ? 1 / mid : mid; } catch (e) { return null; }
        }
        function loadMt5Orders() { try { const v = JSON.parse(localStorage.getItem(MT5_ORDERS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
        function saveMt5Orders(arr) { try { localStorage.setItem(MT5_ORDERS_KEY, JSON.stringify(arr.slice(-50))); } catch (e) {} }
        function upsertMt5Order(rec) {
            const arr = loadMt5Orders();
            let i = -1; for (let k = 0; k < arr.length; k++) { if (arr[k].operation_id === rec.operation_id) { i = k; break; } }
            if (i >= 0) arr[i] = Object.assign(arr[i], rec); else arr.push(rec);
            saveMt5Orders(arr);
            const u = me();
            if (u && rec.operation_id != null) { try { rtdb.ref('users/' + u.uid + '/mt5Orders/' + String(rec.operation_id)).set(rec).catch(() => {}); } catch (e) {} }
        }
        function mt5StatusText() {
            if (MT5.state === 'connected') { const a = MT5.account || {}; const eq = (a.equity != null) ? ' · Equity ' + mt5FmtAcct(a.equity) : ''; return { cls: 'ok', text: 'MT5 terhubung — akun 452018804 (Standard Cent, Exness-MT5Real48)' + eq + ' · ' + MT5.positions.length + ' posisi terbuka.' }; }
            if (MT5.state === 'no-key') return { cls: 'bad', text: 'MT5 belum terhubung — kunci tulis "FS TradeView Trading" belum terpasang. Order tidak akan terkirim.' };
            if (MT5.state === 'no-endpoint') return { cls: '', text: 'Endpoint MT5 belum tersedia — Worker v52.1 belum ditempel. Order belum bisa dikirim.' };
            if (MT5.state === 'error') return { cls: 'bad', text: 'Status MT5 tidak bisa diperiksa sekarang — coba lagi sebentar.' };
            return { cls: '', text: 'Memeriksa MT5…' };
        }
        function mt5UpdateStatusUI() {
            const s = mt5StatusText();
            const g = document.getElementById('fsc-mt5-grp-status');
            if (g) { g.textContent = s.text; g.style.color = s.cls === 'ok' ? '#4ade80' : s.cls === 'bad' ? '#f87171' : '#facc15'; }
            const c = document.getElementById('fsc-mt5-grp-count');
            if (c) c.textContent = MT5.state === 'connected' && MT5.positions.length ? '(' + MT5.positions.length + ')' : '';
            const d = document.getElementById('fsc-mt5dlg-status');
            if (d && !MT5.dlgBusy) { d.textContent = s.text; d.className = 'fsc-mt5-status' + (s.cls ? ' ' + s.cls : ''); }
        }
        async function mt5Check() {
            if (MT5.checking) return MT5.checking;
            MT5.checking = (async () => {
                let j = null, http = 0;
                try { const r = await fetch(FS_AI + '/ex/positions', { cache: 'no-store' }); http = r.status; j = await r.json().catch(() => null); }
                catch (e) { MT5.state = 'error'; MT5.lastCheck = Date.now(); mt5UpdateStatusUI(); return { state: 'error', message: 'Tidak bisa menghubungi Worker — cek koneksi.' }; }
                MT5.lastCheck = Date.now();
                if (http === 403 || (j && j.error === 'mt5_not_connected')) { MT5.state = 'no-key'; MT5.account = null; MT5.positions = []; }
                else if (http === 200 && j && j.account) { MT5.state = 'connected'; MT5.account = j.account; MT5.positions = Array.isArray(j.positions) ? j.positions : []; mt5DetectClosed(); }
                else if (http === 200 && j && j.service === 'fs-ai') { MT5.state = 'no-endpoint'; }
                else if (http === 429) { MT5.state = 'error'; mt5UpdateStatusUI(); return { state: 'error', message: 'Terlalu banyak permintaan posisi (429) — coba lagi sebentar.' }; }
                else { MT5.state = 'error'; mt5UpdateStatusUI(); return { state: 'error', message: 'Posisi gagal dimuat (' + (http || '?') + (j && j.error ? ': ' + j.error : '') + ').' }; }
                mt5UpdateStatusUI();
                return { state: MT5.state };
            })();
            try { return await MT5.checking; } finally { MT5.checking = null; }
        }
        function mt5DetectClosed() {
            const now = {};
            MT5.positions.forEach(p => { now[String(p.position_id)] = p; });
            const prev = MT5.prevPos || {};
            Object.keys(prev).forEach(pid => {
                if (now[pid]) return;
                const orders = loadMt5Orders();
                let ord = null;
                for (let i = 0; i < orders.length; i++) { if (String(orders[i].ticket) === pid && orders[i].status === 'confirmed') { ord = orders[i]; break; } }
                if (!ord) return;
                const snap = prev[pid];
                upsertMt5Order({ operation_id: ord.operation_id, status: 'closed', closePnl: (snap && snap.pnl != null) ? snap.pnl : null });
                mt5RecordTradeOnClose(snap, 'tutup di server (SL/TP)').then(r => { if (r && r.key) upsertMt5Order({ operation_id: ord.operation_id, tradeKey: r.key }); }).catch(() => {});
            });
            MT5.prevPos = now;
        }
        // Trade Monitor HANYA saat posisi TERTUTUP (bukan saat dibuka —
        // rec 0-pnl saat buka akan mengotori WR/NET Monitor).
        function mt5RecordTradeOnClose(pos, howClosed) {
            if (!pos || !window.FSEntry || !me()) return Promise.resolve(null);
            const FE = window.FSEntry;
            const dt = FE.candleDT(Math.floor(Date.now() / 1000));
            const pnlKnown = (pos.pnl != null && isFinite(pos.pnl));
            const pnl = pnlKnown ? Math.round(pos.pnl * 100) / 100 : 0;
            const dir = (String(pos.direction || '').toLowerCase() === 'sell') ? -1 : 1;
            const pair = FE.pairOf(pos.instrument);
            let rr = '-';
            try { const pip = FE.pipInfo(pair).pip; const e = +pos.open_price || 0, sl = +pos.stop_loss_price || 0, tp = +pos.take_profit_price || 0; if (e > 0 && sl > 0 && tp > 0) rr = Math.round(Math.abs(tp - e) / pip) + '/' + Math.round(Math.abs(sl - e) / pip); } catch (e) {}
            const rec = { date: dt.date, time: dt.time, pair, session: FE.sessionOf(dt.date, dt.time), poi: [], entry_style: 'MT5 Real', reason: 'MT5 REAL ' + (dir > 0 ? 'BUY' : 'SELL') + ' ' + (pos.volume || '') + ' lot · tiket ' + pos.position_id + (howClosed ? ' · ' + howClosed : '') + (pnlKnown ? '' : ' · P&L server tidak tersedia'), rr, pnl, res: FE.resOf('Manual', pnl), margin: 0, bef: '', aft: '', src: 'mt5-live' };
            if (pos.pnl_currency && String(pos.pnl_currency).toUpperCase() !== 'USD') rec.pnlUnit = String(pos.pnl_currency).toUpperCase();
            return FE.pushTrade(rec);
        }
        function mt5BuildDialog() {
            if (document.getElementById('fsc-mt5dlg')) return;
            const bg = document.createElement('div');
            bg.id = 'fsc-mt5dlg-bg'; bg.hidden = true;
            bg.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:97';
            const dlg = document.createElement('div');
            dlg.id = 'fsc-mt5dlg'; dlg.hidden = true; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', 'Konfirmasi order MT5');
            dlg.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:98;width:min(92vw,380px);background:#070607;border:1px solid #2E2822;border-radius:14px;padding:14px;box-shadow:0 12px 40px rgba(0,0,0,.6);box-sizing:border-box;color:#e5e7eb;font-family:Poppins,sans-serif';
            dlg.innerHTML = '<h3 id="fsc-mt5dlg-t" style="margin:0 0 8px;font-size:16px;font-weight:900;color:#fff;font-family:Orbitron,sans-serif;letter-spacing:.5px">Order MT5 REAL</h3>' +
                '<div class="fsc-mt5-status" id="fsc-mt5dlg-status" style="font-size:12px;color:#facc15;background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;margin-bottom:10px;line-height:1.5">Memeriksa MT5…</div>' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">' +
                '<div style="background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;font-size:12px;color:#9ca3af">Pair<b id="fsc-mt5-pair" style="display:block;color:#f5c542;font-size:14px;margin-top:2px">—</b></div>' +
                '<div style="background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;font-size:12px;color:#9ca3af">Harga<b id="fsc-mt5-price" style="display:block;color:#f5c542;font-size:14px;margin-top:2px">—</b></div>' +
                '<div style="background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;font-size:12px;color:#9ca3af">Arah<b id="fsc-mt5-side" style="display:block;color:#f5c542;font-size:14px;margin-top:2px">—</b></div>' +
                '<label style="background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;font-size:12px;color:#9ca3af;display:block">Lot (0.01–1.00)<input id="fsc-mt5-lot" type="number" min="0.01" max="1.00" step="0.01" value="0.01" style="width:100%;box-sizing:border-box;min-height:40px;background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px 10px;font-size:13px;margin-top:4px"></label>' +
                '<label style="background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;font-size:12px;color:#9ca3af;display:block">SL (harga, boleh kosong)<input id="fsc-mt5-sl" type="number" step="any" placeholder="—" style="width:100%;box-sizing:border-box;min-height:40px;background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px 10px;font-size:13px;margin-top:4px"></label>' +
                '<label style="background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;font-size:12px;color:#9ca3af;display:block">TP (harga, boleh kosong)<input id="fsc-mt5-tp" type="number" step="any" placeholder="—" style="width:100%;box-sizing:border-box;min-height:40px;background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px 10px;font-size:13px;margin-top:4px"></label>' +
                '</div>' +
                '<div id="fsc-mt5-acc" style="font-size:12px;color:#e5e7eb;background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;margin:8px 0;line-height:1.6">Memeriksa akun…</div>' +
                '<div id="fsc-mt5-risk" style="font-size:12px;color:#e5e7eb;background:#141110;border:1px solid #2E2822;border-radius:8px;padding:8px 10px;margin:8px 0;line-height:1.6">Margin &amp; risiko dihitung saat harga dimuat…</div>' +
                '<div id="fsc-mt5-warn"></div>' +
                '<div style="font-size:12px;color:#9ca3af;line-height:1.5">Margin &amp; komisi dikonfirmasi server saat order terkirim. Order REAL di akun 452018804 (MT5 Standard Cent) — uang asli.</div>' +
                '<div id="fsc-mt5-err" hidden style="font-size:12px;color:#f87171;background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.4);border-radius:8px;padding:8px 10px;margin:8px 0;line-height:1.5"></div>' +
                '<div style="display:flex;gap:8px;margin-top:10px"><button type="button" id="fsc-mt5-cancel" style="flex:1;min-height:44px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid #2E2822;background:#141110;color:#e5e7eb">Batal</button><button type="button" id="fsc-mt5-send" style="flex:1;min-height:44px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;background:#12351f;border:1px solid #22c55e;color:#86efac">Kirim Order REAL</button></div>';
            document.body.appendChild(bg);
            document.body.appendChild(dlg);
            bg.addEventListener('click', mt5CloseDialog);
            dlg.querySelector('#fsc-mt5-cancel').addEventListener('click', mt5CloseDialog);
            dlg.querySelector('#fsc-mt5-send').addEventListener('click', mt5SendOrder);
            ['fsc-mt5-lot', 'fsc-mt5-sl', 'fsc-mt5-tp'].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener('input', () => { mt5RefreshRisk(); }); });
        }
        function mt5CloseDialog() {
            const dlg = document.getElementById('fsc-mt5dlg'), bg = document.getElementById('fsc-mt5dlg-bg');
            if (dlg) dlg.hidden = true;
            if (bg) bg.hidden = true;
            MT5.dlgBusy = false;
        }
        function mt5DlgError(msg) {
            const err = document.getElementById('fsc-mt5-err');
            if (err) { err.hidden = false; err.textContent = msg; }
        }
        function mt5DlgStatus(msg, cls) {
            const st = document.getElementById('fsc-mt5dlg-status');
            if (st) { st.textContent = msg; st.className = 'fsc-mt5-status' + (cls ? ' ' + cls : ''); }
        }
        function mt5OpenDialog(side) {
            // Host (chart.html) sudah punya dialog MT5 sendiri — pakai itu
            // supaya tidak ada dua dialog / dua handler kirim.
            if (typeof window.openMt5Dialog === 'function') { window.openMt5Dialog(side); return; }
            MT5.dlgSide = side;
            const pair = String(prefs.pair || 'XAUUSD').toUpperCase();
            const exSym = exSymbol(pair);
            mt5BuildDialog();
            const dlg = document.getElementById('fsc-mt5dlg'), bg = document.getElementById('fsc-mt5dlg-bg');
            const err = document.getElementById('fsc-mt5-err');
            if (err) { err.hidden = true; err.textContent = ''; }
            document.getElementById('fsc-mt5dlg-t').textContent = 'Order MT5 REAL — ' + (side === 'buy' ? 'BUY' : 'SELL') + ' ' + pair;
            document.getElementById('fsc-mt5-pair').textContent = pair;
            document.getElementById('fsc-mt5-side').textContent = side === 'buy' ? 'BUY' : 'SELL';
            document.getElementById('fsc-mt5-price').textContent = '—';
            document.getElementById('fsc-mt5-lot').value = '0.01';
            document.getElementById('fsc-mt5-sl').value = '';
            document.getElementById('fsc-mt5-tp').value = '';
            document.getElementById('fsc-mt5-acc').textContent = 'Memeriksa akun…';
            document.getElementById('fsc-mt5-risk').textContent = 'Margin & risiko dihitung saat harga dimuat…';
            document.getElementById('fsc-mt5-warn').innerHTML = '';
            const send = document.getElementById('fsc-mt5-send');
            send.textContent = 'Kirim Order REAL'; send.disabled = true;
            send.style.background = side === 'sell' ? '#3f1d1d' : '#12351f';
            send.style.borderColor = side === 'sell' ? '#ef5350' : '#22c55e';
            send.style.color = side === 'sell' ? '#fca5a5' : '#86efac';
            MT5.dlgExSym = exSym; MT5.dlgPrice = null; MT5.dlgBusy = false;
            dlg.hidden = false; bg.hidden = false;
            const st = document.getElementById('fsc-mt5dlg-status');
            if (!exSym) {
                st.textContent = 'Pair ' + pair + ' bukan pair Exness — tidak bisa di-order dari sini.';
                st.className = 'fsc-mt5-status bad';
                document.getElementById('fsc-mt5-risk').textContent = 'Pair bukan Exness — tidak ada estimasi margin/risiko.';
                return;
            }
            if (EXO_NO_TRADE.has(pair)) {
                st.textContent = 'Indeks ' + pair + ' ditolak server (Trading API Exness tidak mencakup indeks/saham) — tidak bisa di-order.';
                st.className = 'fsc-mt5-status bad';
                document.getElementById('fsc-mt5-risk').textContent = 'Indeks ditolak server — tidak ada estimasi margin/risiko.';
                return;
            }
            exQuote(exSym).then(q => {
                MT5.dlgPrice = side === 'buy' ? (q.ask != null ? q.ask : q.p) : (q.bid != null ? q.bid : q.p);
                document.getElementById('fsc-mt5-price').textContent = mt5FmtPx(MT5.dlgPrice, pair) + (side === 'buy' ? ' (ask)' : ' (bid)');
                mt5RefreshRisk();
            }).catch(() => {
                try { const lc = S.D && S.D.length ? S.D[S.D.length - 1] : null; if (lc) { MT5.dlgPrice = lc.close; document.getElementById('fsc-mt5-price').textContent = mt5FmtPx(lc.close, pair) + ' (close candle)'; mt5RefreshRisk(); } } catch (e) {}
            });
            mt5Check().then(() => {
                if (MT5.state === 'connected') send.disabled = false;
                mt5UpdateStatusUI();
                mt5RefreshRisk();
            });
        }
        async function mt5RefreshRisk() {
            const seq = ++MT5.riskSeq;
            const pairEl = document.getElementById('fsc-mt5-pair');
            const pair = pairEl ? (pairEl.textContent || '').toUpperCase() : String(prefs.pair || 'XAUUSD').toUpperCase();
            const side = MT5.dlgSide;
            const price = MT5.dlgPrice;
            const lotEl = document.getElementById('fsc-mt5-lot');
            const lot = lotEl ? Math.round(parseFloat(lotEl.value) * 100) / 100 : 0.01;
            const slEl = document.getElementById('fsc-mt5-sl');
            let sl = slEl ? parseFloat(slEl.value) : NaN;
            sl = (isFinite(sl) && sl > 0) ? sl : 0;
            const acc = document.getElementById('fsc-mt5-acc');
            const risk = document.getElementById('fsc-mt5-risk');
            const warn = document.getElementById('fsc-mt5-warn');
            if (!acc || !risk || !warn) return;
            const warns = [];
            const a = MT5.account, connected = (MT5.state === 'connected' && a);
            if (connected) {
                const bal = (a.balance != null) ? Number(a.balance) : null;
                const eq = (a.equity != null) ? Number(a.equity) : null;
                const used = (a.used_margin != null) ? Number(a.used_margin) : null;
                const free = (eq != null && used != null) ? eq - used : null;
                acc.innerHTML = 'Saldo <b>' + mt5FmtAcct(bal) + '</b> · Equity <b>' + mt5FmtAcct(eq) + '</b><br>Margin terpakai <b>' + mt5FmtAcct(used) + '</b> · Margin bebas <b>' + mt5FmtAcct(free) + '</b> (server, sen akun)';
                if (eq != null && eq > 0 && used != null) {
                    const pct = used / eq * 100;
                    if (pct >= 80) warns.push({ lvl: 'red', text: 'Margin terpakai sudah ' + Math.round(pct) + '% dari equity — hampir tidak ada ruang. Order baru sangat berisiko MC.' });
                    else if (pct >= 50) warns.push({ lvl: 'amber', text: 'Margin terpakai sudah ' + Math.round(pct) + '% dari equity — order baru menambah risiko MC.' });
                }
                if (free != null && free <= 0) warns.push({ lvl: 'red', text: 'Margin bebas habis (≤ 0) — order baru hampir pasti ditolak server / berisiko MC.' });
            } else {
                acc.innerHTML = 'Saldo/equity/margin tidak tersedia — ' + (MT5.state === 'no-key' ? 'MT5 belum terhubung.' : MT5.state === 'no-endpoint' ? 'endpoint MT5 belum tersedia (Worker v52.1 belum ditempel).' : 'status MT5 belum diketahui.');
                warns.push({ lvl: 'amber', text: 'Data saldo/margin tidak tersedia — cek margin tidak bisa dilakukan. Hubungkan MT5 dulu bila memungkinkan.' });
            }
            const cs = mt5ContractSize(pair);
            const qccy = mt5QuoteCcy(pair);
            const lines = [];
            lines.push('Margin order ini: <b>dikonfirmasi server saat terkirim</b> (leverage tidak diketahui client — bukan angka karangan).');
            if (!price) lines.push('Nilai nominal: menunggu harga live…');
            else if (!isFinite(lot) || lot <= 0) lines.push('Nilai nominal: lot tidak valid.');
            else if (EXO_NO_TRADE.has(pair)) lines.push('Indeks ditolak server — tidak ada estimasi.');
            else if (cs) {
                const notional = lot * cs.size * price;
                lines.push('Nilai nominal (perkiraan): <b>' + mt5FmtMoney(notional, qccy) + '</b> = ' + lot + ' lot × ' + cs.size + ' ' + cs.unit + ' × ' + mt5FmtPx(price, pair) + '.');
            } else lines.push('Nilai nominal tidak dapat dihitung (ukuran kontrak ' + pair + ' tidak diketahui).');
            if (!price) lines.push('Rugi maks dari SL: menunggu harga live…');
            else if (!sl) {
                warns.push({ lvl: 'red', text: 'TANPA SL: rugi tidak terbatas bila harga berlawanan arah — prioritas #1 jangan MC. Isi SL sebelum kirim.' });
                lines.push('Rugi maks dari SL: <b>tidak terbatas (SL kosong)</b>.');
            } else if (!((side === 'buy' && sl < price) || (side === 'sell' && sl > price))) {
                lines.push('Rugi maks dari SL: — (SL tidak valid untuk arah ini).');
            } else if (!cs) {
                warns.push({ lvl: 'amber', text: 'Rugi maks tidak dapat dihitung untuk ' + pair + ' (ukuran kontrak tidak diketahui) — pastikan lot kecil dan SL dekat.' });
                lines.push('Rugi maks dari SL: tidak dapat dihitung (ukuran kontrak tidak diketahui).');
            } else {
                const maxLossQuote = Math.abs(price - sl) * lot * cs.size;
                lines.push('Perkiraan rugi maks dari SL: <b>' + mt5FmtMoney(maxLossQuote, qccy) + '</b> (jarak SL ' + mt5FmtPx(Math.abs(price - sl), pair) + ' × ' + lot + ' lot × ' + cs.size + ' ' + cs.unit + ').');
                const rate = await mt5QuoteToUsd(qccy);
                if (seq !== MT5.riskSeq) return;
                const _dlg = document.getElementById('fsc-mt5dlg');
                if (!_dlg || _dlg.hidden) return;
                if (rate != null) {
                    const maxLossAcct = Math.round(maxLossQuote * rate * MT5_CENT_PER_USD);
                    lines[lines.length - 1] += ' ≈ <b>' + mt5FmtAcct(maxLossAcct) + ' sen akun</b> (1 USD = 100 sen, akun Cent).';
                    const ratio = maxLossAcct / MT5_DAILY_LIMIT;
                    if (ratio >= 1) warns.push({ lvl: 'red', text: 'Rugi maks dari SL (≈ ' + mt5FmtAcct(maxLossAcct) + ') MELEWATI batas rugi harian ' + MT5_DAILY_LIMIT + ' (' + ratio.toFixed(1) + '×). Turunkan lot (min 0.01) atau dekatkan SL — atau batalkan order.' });
                    else if (ratio >= 0.5) warns.push({ lvl: 'amber', text: 'Rugi maks dari SL (≈ ' + mt5FmtAcct(maxLossAcct) + ') sudah ' + Math.round(ratio * 100) + '% dari batas rugi harian ' + MT5_DAILY_LIMIT + ' (rugi harian max = target harian, 1:1).' });
                } else {
                    warns.push({ lvl: 'amber', text: 'Rugi maks tidak bisa dibandingkan dengan batas harian (kurs ' + qccy + '→USD gagal dimuat) — bandingkan manual: batas rugi harian ' + MT5_DAILY_LIMIT + ' sen akun.' });
                }
            }
            risk.innerHTML = lines.join('<br>');
            const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            warn.innerHTML = warns.map(w => '<div style="font-size:12px;line-height:1.5;border-radius:8px;padding:8px 10px;margin:8px 0;' + (w.lvl === 'red' ? 'color:#fca5a5;background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.5);font-weight:700' : 'color:#fcd34d;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.4)') + '">' + esc(w.text) + '</div>').join('');
        }
        async function mt5PollOperation(operationId, triesLeft) {
            for (let i = 0; i < triesLeft; i++) {
                await new Promise(r => setTimeout(r, 3000));
                try {
                    const r = await fetch(FS_AI + '/ex/operation?operation_id=' + encodeURIComponent(operationId));
                    const j = await r.json().catch(() => null);
                    if (j && j.status === 'confirmed') return { ok: true, status: 'confirmed', j };
                    if (j && (j.status === 'rejected' || j.status === 'failed')) return { ok: false, status: j.status, j };
                } catch (e) {}
            }
            return { ok: false, status: 'unknown' };
        }
        async function mt5SendOrder() {
            if (MT5.sending) return;
            const send = document.getElementById('fsc-mt5-send');
            const pair = document.getElementById('fsc-mt5-pair').textContent;
            const side = MT5.dlgSide;
            const lot = Math.round(parseFloat(document.getElementById('fsc-mt5-lot').value) * 100) / 100;
            if (!isFinite(lot) || lot < 0.01 || lot > 1.00 || Math.abs(lot * 100 - Math.round(lot * 100)) > 1e-9) { mt5DlgError('Lot harus 0.01–1.00 kelipatan 0.01.'); return; }
            const price = MT5.dlgPrice;
            let sl = parseFloat(document.getElementById('fsc-mt5-sl').value);
            let tp = parseFloat(document.getElementById('fsc-mt5-tp').value);
            sl = (isFinite(sl) && sl > 0) ? sl : 0; tp = (isFinite(tp) && tp > 0) ? tp : 0;
            if (price) {
                if (side === 'buy') {
                    if (sl && sl >= price) { mt5DlgError('SL tidak valid — untuk BUY, SL harus di bawah harga ' + mt5FmtPx(price, pair) + '.'); return; }
                    if (tp && tp <= price) { mt5DlgError('TP tidak valid — untuk BUY, TP harus di atas harga ' + mt5FmtPx(price, pair) + '.'); return; }
                } else {
                    if (sl && sl <= price) { mt5DlgError('SL tidak valid — untuk SELL, SL harus di atas harga ' + mt5FmtPx(price, pair) + '.'); return; }
                    if (tp && tp >= price) { mt5DlgError('TP tidak valid — untuk SELL, TP harus di bawah harga ' + mt5FmtPx(price, pair) + '.'); return; }
                }
            }
            const idem = 'fstv-' + (me() ? String(me().uid).slice(0, 8) : 'nouser') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
            const body = { symbol: MT5.dlgExSym, side, volume: lot, comment: 'FS TradeView', idempotency_key: idem };
            if (sl) body.stop_loss = sl;
            if (tp) body.take_profit = tp;
            MT5.sending = true; send.disabled = true; send.textContent = 'Mengirim…';
            mt5DlgError('');
            const errEl = document.getElementById('fsc-mt5-err'); if (errEl) errEl.hidden = true;
            mt5DlgStatus('Mengirim order ke Exness…');
            let http = 0, j = null;
            try {
                const r = await fetch(FS_AI + '/ex/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
                http = r.status;
                j = await r.json().catch(() => null);
            } catch (e) {
                MT5.sending = false; send.disabled = false; send.textContent = 'Kirim Order REAL';
                mt5DlgError('Tidak bisa menghubungi Worker — cek koneksi lalu coba lagi.');
                return;
            }
            if (j && j.service === 'fs-ai') {
                MT5.sending = false; send.disabled = false; send.textContent = 'Kirim Order REAL';
                mt5DlgError('Endpoint order belum tersedia — Worker v52.1 belum ditempel. Order tidak terkirim.');
                return;
            }
            if (http === 403 || (j && j.error === 'mt5_not_connected')) {
                MT5.state = 'no-key'; mt5UpdateStatusUI();
                MT5.sending = false; send.disabled = false; send.textContent = 'Kirim Order REAL';
                mt5DlgError('MT5 belum terhubung — kunci tulis "FS TradeView Trading" belum terpasang. Order tidak terkirim.');
                return;
            }
            if (j && j.ok && j.status === 'confirmed') return mt5FinishFilled(j, side, pair, lot, sl, tp, idem);
            if (j && j.ok && (j.accepted || j.status === 'accepted' || j.status === 'pending')) {
                MT5.dlgBusy = true;
                mt5DlgStatus('Order diterima server (ACK) — menunggu konfirmasi Exness, jangan kirim ulang…');
                send.textContent = 'Menunggu konfirmasi…';
                const res = await mt5PollOperation(j.operation_id, 20);
                MT5.dlgBusy = false;
                if (res.ok) return mt5FinishFilled(j, side, pair, lot, sl, tp, idem);
                if (res.status === 'rejected' || res.status === 'failed') {
                    MT5.sending = false; send.disabled = false; send.textContent = 'Kirim Order REAL';
                    mt5DlgError('Order ditolak Exness (' + res.status + (res.j && res.j.error_message ? ': ' + res.j.error_message : '') + '). Tidak ada posisi dibuka.');
                    return;
                }
                MT5.sending = false; send.disabled = false; send.textContent = 'Kirim Order REAL';
                mt5DlgError('Status order belum diketahui setelah 60 detik — cek panel Posisi Terbuka sebelum kirim ulang.');
                mt5Check(); mt5CloseDialog();
                entryToast('Status order belum diketahui', 'Cek panel Posisi Terbuka sebelum kirim ulang.');
                return;
            }
            MT5.sending = false; send.disabled = false; send.textContent = 'Kirim Order REAL';
            const msg = (j && (j.error_message || j.message || j.error)) || ('Order gagal (HTTP ' + http + ')');
            mt5DlgError('Order ditolak: ' + msg + ' — tidak ada posisi dibuka.');
        }
        function mt5FinishFilled(j, side, pair, lot, sl, tp, idem) {
            MT5.sending = false;
            const opId = j.operation_id || null;
            upsertMt5Order({ operation_id: opId, client_request_id: j.client_request_id || null, pair, symbol: MT5.dlgExSym, side, volume: lot, sl: sl || null, tp: tp || null, status: 'confirmed', ticket: null, open_price: MT5.dlgPrice, openedAt: new Date().toISOString() });
            mt5CloseDialog();
            entryToast('Order REAL terisi', (side === 'buy' ? 'BUY ' : 'SELL ') + pair + ' ' + lot + ' lot @ ' + (MT5.dlgPrice ? mt5FmtPx(MT5.dlgPrice, pair) : '—') + ' · akun 452018804.');
            mt5Check().then(() => {
                if (MT5.state !== 'connected' || !opId) return;
                let cand = null;
                MT5.positions.forEach(p => {
                    if ((String(p.instrument).toUpperCase() === String(MT5.dlgExSym || pair).toUpperCase() || (window.FSEntry && window.FSEntry.pairOf(p.instrument) === pair)) && String(p.direction).toLowerCase() === side && Math.abs(+p.volume - lot) < 1e-9) {
                        if (!cand || (p.create_time || '') > (cand.create_time || '')) cand = p;
                    }
                });
                if (cand) upsertMt5Order({ operation_id: opId, ticket: String(cand.position_id), open_price: cand.open_price });
            });
        }
        function mt5BuildPosSheet() {
            if (document.getElementById('fsc-mt5pos')) return;
            const sheet = document.createElement('div');
            sheet.className = 'fsc-sheet'; sheet.id = 'fsc-mt5pos';
            sheet.innerHTML = '<div class="grab"></div><h3><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/></svg> Posisi Terbuka <button type="button" id="fsc-mt5pos-close" aria-label="Tutup">✕</button></h3>' +
                '<div id="fsc-mt5-acct" class="fsc-note">Memuat posisi…</div>' +
                '<div id="fsc-mt5-list"></div>' +
                '<div class="fsc-aint"><button type="button" class="fsc-b" id="fsc-mt5-refresh" style="flex:1">↻ Segarkan</button></div>';
            document.body.appendChild(sheet);
            bindSheetSwipe(sheet);
            sheet.querySelector('#fsc-mt5pos-close').addEventListener('click', mt5ClosePositions);
            sheet.querySelector('#fsc-mt5-refresh').addEventListener('click', () => { mt5RenderPos(); });
            sheet.querySelector('#fsc-mt5-list').addEventListener('click', e => {
                const b = e.target.closest('.fsc-mt5-close'); if (!b) return;
                const pid = b.getAttribute('data-pid');
                const row = b.closest('.fsc-mt5-row');
                const volIn = row ? row.querySelector('.fsc-mt5-vol') : null;
                const vol = volIn ? parseFloat(volIn.value) : NaN;
                if (!b.classList.contains('armed')) {
                    b.classList.add('armed'); b.textContent = 'Ketuk lagi untuk tutup';
                    setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Tutup posisi'; } }, 4000);
                    return;
                }
                b.disabled = true; b.textContent = 'Menutup…';
                mt5ClosePosition(pid, b, (isFinite(vol) && vol > 0) ? vol : null);
            });
        }
        function mt5ClosePositions() {
            const sheet = document.getElementById('fsc-mt5pos');
            if (sheet) sheet.classList.remove('open');
            const bd = document.getElementById('fsc-backdrop'); if (bd) bd.classList.remove('open');
            if (MT5.posTimer) { clearInterval(MT5.posTimer); MT5.posTimer = null; }
        }
        function openMt5Positions() {
            if (typeof window.openMt5Pos === 'function') { window.openMt5Pos(); return; }
            mt5BuildPosSheet();
            closeSheets();
            document.getElementById('fsc-mt5pos').classList.add('open');
            const bd = document.getElementById('fsc-backdrop'); if (bd) bd.classList.add('open');
            mt5RenderPos();
            if (MT5.posTimer) clearInterval(MT5.posTimer);
            MT5.posTimer = setInterval(() => {
                const sh = document.getElementById('fsc-mt5pos');
                if (sh && sh.classList.contains('open')) mt5RenderPos(true);
                else { clearInterval(MT5.posTimer); MT5.posTimer = null; }
            }, 10000);
        }
        async function mt5RenderPos(quiet) {
            const acct = document.getElementById('fsc-mt5-acct');
            const list = document.getElementById('fsc-mt5-list');
            if (!acct || !list) return;
            if (!quiet) { acct.textContent = 'Memuat posisi…'; list.innerHTML = ''; }
            await mt5Check();
            if (MT5.state === 'connected') {
                const a = MT5.account || {};
                acct.textContent = 'Akun 452018804 · Balance ' + mt5FmtAcct(a.balance) + ' · Equity ' + mt5FmtAcct(a.equity) + ' · Margin terpakai ' + mt5FmtAcct(a.used_margin) + (MT5.positions.length ? ' · ' + MT5.positions.length + ' posisi terbuka' : ' · tidak ada posisi terbuka');
                if (!MT5.positions.length) { list.innerHTML = '<div class="fsc-note" style="padding:8px 0">Belum ada posisi terbuka di akun ini.</div>'; return; }
                const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
                list.innerHTML = MT5.positions.map(p => {
                    const dir = String(p.direction || '').toLowerCase() === 'sell' ? -1 : 1;
                    const cur = dir > 0 ? p.current_bid : p.current_ask;
                    const pnlHtml = (p.pnl == null) ? 'P&L —' : ((p.pnl >= 0 ? '+' : '') + Number(p.pnl).toFixed(2) + ' ' + esc(p.pnl_currency || ''));
                    const pnlCls = (p.pnl == null) ? '' : (p.pnl >= 0 ? 'up' : 'dn');
                    return '<div class="fsc-mt5-row" style="border:1px solid #2E2822;border-radius:10px;padding:10px;margin:8px 0;background:#141110"><div style="display:flex;justify-content:space-between;gap:8px;font-size:12px"><b style="color:#f5c542">' + esc(p.instrument) + ' ' + esc(String(p.direction).toUpperCase()) + ' ' + esc(p.volume) + ' lot</b><span style="font-weight:700;font-size:14px;color:' + (p.pnl == null ? '#e5e7eb' : (p.pnl >= 0 ? '#22c55e' : '#ef4444')) + '">' + pnlHtml + '</span></div>' +
                        '<div style="font-size:12px;color:#9ca3af;margin-top:4px;line-height:1.6">Buka ' + mt5FmtPx(p.open_price, p.instrument) + ' · kini ' + mt5FmtPx(cur, p.instrument) + ' · SL ' + (p.stop_loss_price != null ? mt5FmtPx(p.stop_loss_price, p.instrument) : '—') + ' · TP ' + (p.take_profit_price != null ? mt5FmtPx(p.take_profit_price, p.instrument) : '—') +
                        '<br>Tiket ' + esc(p.position_id) + (p.create_time ? ' · ' + esc(p.create_time) : '') + (p.pnl_note ? '<br>' + esc(p.pnl_note) : '') + '</div>' +
                        '<div style="display:flex;gap:6px;margin-top:8px"><input type="number" class="fsc-mt5-vol" min="0.01" step="0.01" max="' + esc(p.volume) + '" placeholder="lot (kosong = penuh)" style="flex:1;min-width:0;min-height:40px;background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px 10px;font-size:12px"><button type="button" class="fsc-mt5-close" data-pid="' + esc(p.position_id) + '" style="flex:1;min-height:44px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;background:#3f1d1d;border:1px solid #ef5350;color:#fca5a5">Tutup posisi</button></div></div>';
                }).join('');
            } else {
                acct.textContent = mt5StatusText().text;
                list.innerHTML = '';
            }
        }
        async function mt5ClosePosition(pid, btn, vol) {
            const snap = (MT5.prevPos && MT5.prevPos[String(pid)]) || null;
            let http = 0, j = null;
            try {
                const body = { position_id: pid };
                if (vol) body.volume = vol;
                const r = await fetch(FS_AI + '/ex/close', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
                http = r.status; j = await r.json().catch(() => null);
            } catch (e) {
                if (btn) { btn.disabled = false; btn.textContent = 'Tutup posisi'; btn.classList.remove('armed'); }
                entryToast('Gagal menutup', 'Tidak bisa menghubungi Worker — cek koneksi.');
                return;
            }
            if (j && j.service === 'fs-ai') {
                if (btn) { btn.disabled = false; btn.textContent = 'Tutup posisi'; btn.classList.remove('armed'); }
                entryToast('Endpoint belum tersedia', 'Worker v52.1 belum ditempel.');
                return;
            }
            if (http === 404 || (j && j.error === 'position_not_found')) {
                entryToast('Posisi sudah tidak ada', 'Mungkin sudah tertutup (SL/TP).');
                mt5Check().then(() => { mt5RenderPos(true); });
                return;
            }
            if (http === 403 || (j && j.error === 'mt5_not_connected')) {
                if (btn) { btn.disabled = false; btn.textContent = 'Tutup posisi'; btn.classList.remove('armed'); }
                entryToast('MT5 belum terhubung', 'Kunci tulis belum terpasang.');
                return;
            }
            if (j && j.ok && j.status === 'confirmed') { mt5AfterCloseConfirmed(pid, snap); return; }
            if (j && j.ok && (j.accepted || j.status === 'accepted' || j.status === 'pending')) {
                if (btn) btn.textContent = 'Menunggu konfirmasi…';
                const res = await mt5PollOperation(j.operation_id, 20);
                if (res.ok) { mt5AfterCloseConfirmed(pid, snap); return; }
                if (btn) { btn.disabled = false; btn.textContent = 'Tutup posisi'; btn.classList.remove('armed'); }
                entryToast('Status tutup belum diketahui', 'Cek panel Posisi sebelum coba lagi.');
                mt5RenderPos(true);
                return;
            }
            if (btn) { btn.disabled = false; btn.textContent = 'Tutup posisi'; btn.classList.remove('armed'); }
            entryToast('Tutup posisi ditolak', (j && (j.error_message || j.message || j.error)) || ('HTTP ' + http));
        }
        function mt5AfterCloseConfirmed(pid, snap) {
            const orders = loadMt5Orders();
            let ord = null;
            for (let i = 0; i < orders.length; i++) { if (String(orders[i].ticket) === String(pid) && orders[i].status === 'confirmed') { ord = orders[i]; break; } }
            if (ord) upsertMt5Order({ operation_id: ord.operation_id, status: 'closed', closePnl: (snap && snap.pnl != null) ? snap.pnl : null });
            if (snap) {
                mt5RecordTradeOnClose(snap, 'tutup manual dari chart').then(rr => {
                    entryToast('Posisi ditutup', 'Tiket ' + pid + ' · ' + ((rr && rr.queued) ? 'Antre — akan dikirim ke Monitor saat login.' : 'Tercatat di Tab Monitor.'));
                    if (rr && rr.key && ord) upsertMt5Order({ operation_id: ord.operation_id, tradeKey: rr.key });
                }).catch(() => { entryToast('Posisi ditutup', 'Tiket ' + pid + ' — gagal mencatat ke Monitor, coba lagi nanti.'); });
            } else {
                entryToast('Posisi ditutup', 'Tiket ' + pid + ' — P&L terakhir tidak tersedia, trade tidak dicatat otomatis.');
            }
            mt5Check().then(() => { mt5RenderPos(true); });
        }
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
        // Panel Jual/Beli di bawah header: tombol membuka dialog konfirmasi
        // ORDER MT5 REAL (v52-C+). Bid/ask dari sumber aktif
        // (Exness / TD quote / Binance bookTicker).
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
        // v52-C+: ketuk BUY/SELL = dialog konfirmasi ORDER MT5 REAL.
        // TIDAK ADA lagi pencatatan jurnal dari chart —
        // order hanya terkirim setelah konfirmasi di dialog, dan trade
        // Monitor baru dicatat saat posisi TUTUP (mt5RecordTradeOnClose).
        function tradeInfo(side) { mt5OpenDialog(side); }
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
                    const exS = exSymbol(pair);
                    try {
                        if (exS && !EX_DEMO_MISSING.has(exS)) { try { data = await exCandles(exS, prefs.tf); } catch (e) { data = await kl(toBin(pair), tfOf(prefs.tf)[1], '&limit=500'); } }
                        else if (td && !exS && tdAllowed()) { try { data = await tdKlines(td, prefs.tf); } catch (e) { data = await kl(toBin(pair), tfOf(prefs.tf)[1], '&limit=500'); } }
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
                    mp.chart = LightweightCharts.createChart(cel, { width: cel.clientWidth || 300, height: cel.clientHeight || 200, layout: { background: { color: '#070607' }, textColor: '#9ca3af' }, grid: { vertLines: { color: '#1C1714' }, horzLines: { color: '#1C1714' } }, rightPriceScale: { borderColor: '#2E2822' }, timeScale: { borderColor: '#2E2822', timeVisible: true } });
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
                    const mpEx = exSymbol(mp.pair);
                    if (mpEx && !EX_DEMO_MISSING.has(mpEx)) { const q = await exQuote(mpEx); if (!q || !q.p || !mp.D.length) continue; const c = mergeQuote(mp.D, q, isCryptoSym(mpEx)); if (c && mp.series) mp.series.update(c); continue; }
                    if (mp.td && !mpEx && tdAllowed()) { const q = await tdQuote(mp.td); if (!q || !q.p || !mp.D.length) continue; const c = mergeQuote(mp.D, q, isCryptoSym(mp.td)); if (c && mp.series) mp.series.update(c); continue; }
                    { const arr = await kl(mp.sym, tfOf(prefs.tf)[1], '&limit=2'); arr.forEach(c => { const L = mp.D[mp.D.length - 1]; if (L && c.time < L.time) return; /* v4.2-b3: lewati candle lama — update() candle lebih tua melempar 'Cannot update oldest data' dan membunuh tick panel (sama seperti poll utama) */ if (L && L.time === c.time) mp.D[mp.D.length - 1] = c; else if (!L || c.time > L.time) mp.D.push(c); if (mp.series) { try { mp.series.update(c); } catch (e2) {} } }); }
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

        // ---- favorit (kunci sama dengan tab Quant FS TradeView) ----
        const favList = key => { const a = lsGet(key, []); return Array.isArray(a) ? a : []; };
        function toggleFav(key, id) { const a = favList(key), i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id); lsSet(key, a); return a; }
        function refreshFavStars() {
            const ft = favList('fs_fav_tools_v1'), fi = favList('fs_fav_ind_v1');
            document.querySelectorAll('[data-favtool]').forEach(el => { const on = ft.indexOf(el.dataset.favtool) >= 0; el.textContent = on ? '★' : '☆'; el.style.color = on ? '#f5c542' : '#6b7280'; el.title = on ? 'Hapus dari favorit' : 'Tandai favorit'; });
            document.querySelectorAll('[data-favind]').forEach(el => { const on = fi.indexOf(el.dataset.favind) >= 0; el.textContent = on ? '★' : '☆'; el.style.color = on ? '#f5c542' : '#6b7280'; el.title = on ? 'Hapus dari favorit' : 'Tandai favorit'; });
        }
        function renderFavTools() {
            const el = document.getElementById('fsc-favtools'); if (!el) return;
            const fav = favList('fs_fav_tools_v1').filter(t => DRAW_TOOLS.indexOf(t) >= 0);
            el.innerHTML = fav.length ? fav.map(t => '<button class="fsc-b" data-tool="' + t + '"><span class="ti">★</span>' + TOOL_LABELS[t] + '<span data-favtool="' + t + '" style="font-size:14px"></span></button>').join('')
                : '<div class="fsc-note" style="grid-column:1/-1">Belum ada alat favorit — ketuk ☆ pada alat untuk menandai.</div>';
            refreshFavStars();
        }
        function renderIndPop() {
            const list = document.getElementById('fsc-indlist'); if (!list) return;
            list.style.cssText = 'max-height:calc(100vh - 300px);overflow-y:auto;min-height:120px';
            const pop = document.getElementById('fsc-indpop');
            const q = ((document.getElementById('fsc-ind-search') || {}).value || '').toLowerCase().trim();
            const cat = pop && pop.dataset.cat ? pop.dataset.cat : 'all';
            const fav = favList('fs_fav_ind_v1');
            const keys = IND_ORDER.filter(k => {
                if (cat === 'fav' && fav.indexOf(k) < 0) return false;
                if (cat !== 'all' && cat !== 'fav' && IND_CAT[k] !== cat) return false;
                if (q && (IND_LABELS[k] || k).toLowerCase().indexOf(q) < 0 && k.indexOf(q) < 0) return false;
                return true;
            });
            list.innerHTML = keys.length ? keys.map(k => {
                const meta = IND_NEW_MAP[k];
                const plus = meta && meta.kind === 'overlay' && meta.param ? '<button type="button" data-indplus="' + k + '" title="Pasang instans tambahan dengan periode di atas" style="flex:none;background:#141110;border:1px solid #2E2822;color:#FAF7F2;border-radius:8px;min-width:40px;min-height:40px;cursor:pointer;font-size:16px">+</button>' : '';
                return '<div style="display:flex;gap:4px;align-items:stretch;margin:2px 0"><button class="fsc-b gold" data-ind="' + k + '" style="flex:1;margin:0">' + IND_LABELS[k] + ' <span style="color:#6b7280;font-size:11px">' + (IND_CAT[k] || '') + '</span> <span class="ck">✓</span></button><button type="button" data-favind="' + k + '" aria-label="Favorit ' + IND_LABELS[k] + '" style="flex:none;background:#141110;border:1px solid #2E2822;border-radius:8px;min-width:40px;min-height:40px;cursor:pointer;font-size:16px">☆</button>' + plus + '</div>';
            }).join('') : '<div class="fsc-note" style="text-align:center;padding:12px 0">' + (cat === 'fav' ? 'Belum ada indikator favorit — ketuk ☆ untuk menandai.' : 'Tidak ada indikator yang cocok.') + '</div>';
            list.querySelectorAll('[data-ind]').forEach(b => { b.classList.toggle('on', !!(prefs.ind && prefs.ind[b.dataset.ind])); b.classList.toggle('hid', isIndHidden(b.dataset.ind)); });
            refreshFavStars();
        }
        // ---- toolbar ----
        function buildBar() {
            const tv = document.getElementById('tv_v60'); if (!tv || $('#fsc-bar')) return;
            const st = document.createElement('style');
            st.textContent = '#fsc-bar{position:relative;background:#070607;border-bottom:1px solid #2E2822;padding:6px 8px;display:flex;flex-direction:column;gap:6px}#fsc-bar .row{display:flex;flex-wrap:nowrap;gap:8px;align-items:center;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;-webkit-mask-image:linear-gradient(to right,#000 90%,transparent 100%);mask-image:linear-gradient(to right,#000 90%,transparent 100%);padding-right:16px}#fsc-bar .row::-webkit-scrollbar{display:none}#fsc-bar .row:last-child{flex-wrap:wrap;overflow:visible;-webkit-mask-image:none;mask-image:none;padding-right:0}.fsc-b{background:#141110;border:1px solid #2E2822;color:#9ca3af;border-radius:8px;padding:6px 10px;font-size:12px;min-height:40px;flex:none;box-sizing:border-box;white-space:nowrap;font-family:Poppins,sans-serif;cursor:pointer}.fsc-b.on{background:rgba(225,29,46,.16);border-color:rgba(225,29,46,.65);color:#FAF7F2}.fsc-b.gold.on{background:rgba(225,29,46,.18);border-color:#E11D2E;color:#FAF7F2}.fsc-b.ico{padding:4px 7px;font-size:13px;line-height:1}#fsc-bar .sep{flex:none;width:1px;height:20px;background:#2E2822}#fsc-cd{display:flex;align-items:center;gap:5px;flex:none;background:#141110;border:1px solid #2E2822;border-radius:8px;padding:6px 10px;font-size:12px;min-height:40px;box-sizing:border-box;color:#9ca3af;font-family:Poppins,sans-serif;white-space:nowrap}#fsc-cd b{color:#FAF7F2;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.5px}#fsc-cd .fsc-cd-ic{font-size:12px;line-height:1}.fsc-pop{position:fixed;top:0;left:0;z-index:95;display:none;min-width:160px;background:#141110;border:1px solid #2E2822;border-radius:14px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.5)}.fsc-pop.open{display:block}.fsc-pop .fsc-b{display:flex;width:100%;justify-content:space-between;align-items:center;margin:2px 0}.fsc-pop .fsc-b .ck{visibility:hidden;color:#38bdf8}.fsc-pop .fsc-b.on .ck{visibility:visible}.fsc-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:96;display:none}.fsc-backdrop.open{display:block}.fsc-sheet{position:fixed;left:0;right:0;bottom:0;z-index:97;background:#070607;border-top:1px solid #2E2822;border-radius:14px 14px 0 0;padding:8px 12px calc(14px + env(safe-area-inset-bottom,0px));max-height:50vh;overflow-y:auto;transform:translateY(105%);transition:transform .22s ease;box-shadow:0 -8px 30px rgba(0,0,0,.5);box-sizing:border-box}.fsc-sheet.open{transform:none}.fsc-sheet .grab{width:40px;height:4px;border-radius:2px;background:#2E2822;margin:2px auto 8px}.fsc-sheet h3{margin:0;font-size:20px;font-weight:900;text-transform:uppercase;letter-spacing:1px;color:#fff;font-family:Orbitron,sans-serif;display:flex;justify-content:space-between;align-items:center}.fsc-sheet h3 button{background:none;border:none;color:#9ca3af;font-size:18px;cursor:pointer;padding:4px 8px;min-width:40px;min-height:40px;display:inline-flex;align-items:center;justify-content:center}.fsc-grp{margin-top:12px}.fsc-grp h4{margin:0 0 6px;font-size:11px;letter-spacing:1px;color:#9ca3af;font-weight:600;font-family:Poppins,sans-serif}.fsc-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.fsc-grid .fsc-b{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:52px;padding:6px 4px;font-size:12px;line-height:1.25;text-align:center;white-space:normal}.fsc-grid .fsc-b .ti{font-size:17px;line-height:1}.fsc-grid input[type=color]{width:100%;min-height:52px;border:1px solid #2E2822;background:#141110;border-radius:8px;padding:4px;box-sizing:border-box}#fsc-status{font-size:12px}#fsc-hint{font-size:12px;color:#FAF7F2}@media (max-width:768px){#fsc-bar{padding:6px 8px;gap:5px}#chart-tab.fsc-full #fsc-topbar{gap:8px;padding:calc(8px + env(safe-area-inset-top,0px)) 8px 8px}#fsc-back-journal .fsc-back-txt{display:none}#fsc-back-journal{padding:6px 10px}#fsc-top-sym{gap:6px}#fsc-top-chg{display:none}}.fsc-icbtn{min-height:40px;font-size:14px;padding:4px 12px}#fsc-bar .icrow{overflow-x:visible;-webkit-mask-image:none;mask-image:none;padding-right:0}.fsc-search{width:100%;box-sizing:border-box;background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px 10px;font-size:12px;margin:8px 0 4px;font-family:Poppins,sans-serif}.fsc-tabs{display:flex;gap:6px;margin:6px 0;overflow-x:auto;scrollbar-width:none}.fsc-tabs::-webkit-scrollbar{display:none}.fsc-tab{flex:none;background:#141110;border:1px solid #2E2822;color:#9ca3af;border-radius:16px;padding:5px 10px;font-size:12px;cursor:pointer;font-family:Poppins,sans-serif;white-space:nowrap}.fsc-tab.on{background:rgba(225,29,46,.16);border-color:rgba(225,29,46,.65);color:#FAF7F2}.fsc-wl{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;background:none;border:none;border-bottom:1px solid #2E2822;color:#e5e7eb;cursor:pointer;text-align:left;font-family:Poppins,sans-serif}.fsc-wl .ic{flex:none;width:34px;height:34px;border-radius:50%;background:#141110;border:1px solid #2E2822;display:flex;align-items:center;justify-content:center;font-size:16px}.fsc-wl .nm{flex:1;min-width:0}.fsc-wl .nm b{display:block;font-size:12px;color:#FAF7F2}.fsc-wl .nm span{font-size:12px;color:#9ca3af}.fsc-wl .pr{text-align:right;flex:none}.fsc-wl .pr b{display:block;font-size:12px}.fsc-wl .pr span{font-size:12px}.fsc-wl.on .nm b{color:#38bdf8}.fsc-arow{display:flex;justify-content:space-between;align-items:center;width:100%;background:#141110;border:1px solid #2E2822;color:#e5e7eb;border-radius:8px;padding:10px 12px;font-size:12px;cursor:pointer;margin:4px 0;font-family:Poppins,sans-serif}.fsc-arow span{color:#9ca3af;font-size:11px}.fsc-aint{display:flex;gap:6px;margin:4px 0}.fsc-aint .fsc-b{flex:1;justify-content:center}.fsc-note{font-size:12px;color:#9ca3af;line-height:1.5}#fsc-multi{display:none}#fsc-multi.open{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#2E2822}#fsc-chartarea.fsc-l2 #fsc-multi.open,#fsc-chartarea.fsc-l4 #fsc-multi.open{display:contents}#fsc-multi .fsc-mp{background:#070607;min-height:0;min-width:0;display:flex;flex-direction:column}#fsc-multi .fsc-mp-h{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;font-size:12px;color:#e5e7eb;border-bottom:1px solid #2E2822;font-family:Poppins,sans-serif}#fsc-multi .fsc-mp-h button{background:#141110;border:1px solid #2E2822;color:#f5c542;border-radius:6px;padding:3px 8px;font-size:12px;cursor:pointer;font-family:Poppins,sans-serif}#fsc-multi .fsc-mp-c{flex:1;position:relative;min-height:0;min-width:0;overflow:hidden}#tv_v60{position:relative;overflow:hidden;box-sizing:border-box}#tv_v60 .fsc-wrap{overflow:hidden;box-sizing:border-box}#tv_v60 .fsc-chart{overflow:hidden}.fsc-dtools{display:none}#chart-tab.fsc-full.active{position:fixed;top:0;left:0;right:0;bottom:0;z-index:60;display:flex;flex-direction:column;overflow:hidden !important;background:#070607;padding:0;height:auto !important}@media (max-width:768px){#chart-tab.fsc-full.active{bottom:env(safe-area-inset-bottom,0px)}}#chart-tab.fsc-full #fsc-chart-head{display:none}#chart-tab.fsc-full #fsc-chart-widgets-wrap{display:none}#chart-tab.fsc-full .fsc-head{display:none !important}#chart-tab.fsc-full .fsc-bs{display:none !important}#chart-tab.fsc-full .fsc-fp{display:none !important}#chart-tab.fsc-full #fsc-topbar{display:flex;order:1;flex:none;flex-wrap:wrap;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top,0px)) 10px 8px;background:#070607;border-bottom:1px solid #2E2822;box-sizing:border-box}#fsc-topbar button{font-family:Poppins,sans-serif;cursor:pointer}#fsc-back-journal{background:#141110;border:1px solid #2E2822;color:#e5e7eb;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;flex:none;min-height:40px}#fsc-top-sym{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;background:none;border:none;color:#e5e7eb;padding:4px 2px;font-size:12px;text-align:left;overflow:hidden}#fsc-top-sym b{color:#FAF7F2;font-size:13px;white-space:nowrap}#fsc-top-price{font-weight:700;font-size:14px;white-space:nowrap}#fsc-top-chg{font-size:12px;white-space:nowrap}#fsc-top-search{background:#141110;border:1px solid #2E2822;color:#e5e7eb;border-radius:8px;padding:6px 10px;font-size:12px;flex:none;min-height:40px}#chart-tab.fsc-full #fsc-strip{display:block;order:2;flex:none;background:#070607;border-bottom:1px solid #2E2822;box-sizing:border-box}#fsc-strip-list{display:flex;gap:6px;overflow-x:auto;padding:6px 8px;scrollbar-width:none}#fsc-strip-list::-webkit-scrollbar{display:none}.fsc-chip{flex:none;display:flex;align-items:center;gap:6px;background:#141110;border:1px solid #2E2822;color:#e5e7eb;border-radius:16px;padding:6px 12px;font-size:12px;min-height:40px;font-family:Poppins,sans-serif;cursor:pointer;white-space:nowrap}.fsc-chip b{color:#FAF7F2;font-size:12px}.fsc-chip.on{border-color:#38bdf8;background:rgba(56,189,248,.15)}.fsc-chip.on b{color:#38bdf8}#chart-tab.fsc-full #fsc-mainrow{order:3;flex:1 1 auto;min-height:0;display:flex;flex-direction:row}#chart-tab.fsc-full #fsc-chartarea{flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;position:relative;overflow:hidden}#chart-tab.fsc-full #tv_v60{flex:1 1 auto;min-height:0;min-width:0;height:auto !important}#chart-tab.fsc-full #fsc-chartarea.fsc-l2{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr}#chart-tab.fsc-full #fsc-chartarea.fsc-l4{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}#fsc-chartarea.fsc-l2 #tv_v60,#fsc-chartarea.fsc-l4 #tv_v60{height:100% !important;min-height:0;min-width:0}@media (max-width:768px){#chart-tab.fsc-full #fsc-chartarea.fsc-l2{grid-template-columns:1fr;grid-template-rows:1fr 1fr}}#chart-tab.fsc-full #fsc-bar{order:4;flex:none}#fsc-bar .statusrow{display:none;position:static;background:#141110;border:1px solid #2E2822;border-radius:8px;padding:6px 10px;box-sizing:border-box}.fsc-dtools{position:static;display:none;flex-direction:row;gap:6px;flex:none;padding:6px 8px 0;overflow-x:auto;background:#070607;scrollbar-width:none}#chart-tab.fsc-full .fsc-dtools{display:flex}.fsc-dtools button{width:40px;height:40px;flex:none;background:rgba(7,6,7,.88);border:1px solid #2E2822;color:#e5e7eb;border-radius:8px;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;font-family:Poppins,sans-serif}.fsc-dtools button.on{background:rgba(225,29,46,.2);border-color:#E11D2E;color:#FAF7F2}body.fsc-fullmode .ticker-wrap,body.fsc-fullmode .fixed-top,body.fsc-fullmode .menu-toggle{display:none !important}#fsc-bar .tfrow{flex-wrap:nowrap;overflow:visible;-webkit-mask-image:none;mask-image:none;padding-right:0;gap:6px}.fsc-tfseg{flex:1;min-width:0;display:flex;gap:2px;background:#141110;border:1px solid #2E2822;border-radius:10px;padding:2px;box-sizing:border-box}.fsc-tfseg .fsc-b{flex:1 1 0;min-width:0;border:none;background:transparent;border-radius:7px;padding:4px 0;font-size:12px;min-height:40px;text-align:center}.fsc-tfseg .fsc-b.on{background:rgba(225,29,46,.18);color:#FAF7F2}.fsc-tfseg #fsc-tfmore{flex:none;padding:4px 10px;white-space:nowrap}@media (max-width:390px){#fsc-cd .fsc-cd-txt{display:none}}body.fsc-fullmode .fsx-bnav,body.fsc-fullmode .fs-bottomnav{display:none !important}#fsc-bs-sheet{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px;color:#e5e7eb;padding:8px 0}#fsc-bs-sheet button{flex:1}#fsc-fp-mirror{font-size:12px;color:#e5e7eb}#fsc-anasheet .fsc-b .ck{visibility:hidden}#fsc-anasheet .fsc-b.on .ck{visibility:visible}#fsc-mainrow{display:block}#fsc-chartarea{display:block}#fsc-watch{display:none}#chart-tab.fsc-full #fsc-watch{display:none}@media (min-width:769px){#chart-tab.fsc-full #fsc-watch{display:flex;flex:none;width:264px;min-width:0;border-left:1px solid #2E2822;background:#070607;flex-direction:column;overflow:hidden}#chart-tab.fsc-full.fsc-watch-off #fsc-watch{display:none}}#fsc-watch .fsc-watch-h{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid #2E2822;font-size:12px;color:#e5e7eb}#fsc-watch .fsc-watch-h button{background:none;border:none;color:#9ca3af;font-size:14px;cursor:pointer;padding:4px 8px;min-width:40px;min-height:40px;display:inline-flex;align-items:center;justify-content:center}#fsc-watch .fsc-search{margin:8px 10px 4px;width:calc(100% - 20px)}#fsc-watch-list{flex:1;overflow-y:auto;padding:0 10px 12px;scrollbar-width:thin}.fsc-top-trade{flex:none;min-height:44px;border-radius:8px;padding:6px 14px;font-size:12px;font-weight:700;border:1px solid}#fsc-top-sell{background:#3f1d1d;border-color:#ef5350;color:#fca5a5}#fsc-top-buy{background:#12351f;border-color:#22c55e;color:#86efac}#fsc-watch-toggle{background:#141110;border:1px solid #2E2822;color:#e5e7eb;border-radius:8px;padding:6px 10px;font-size:12px;flex:none;min-height:40px}.fsc-flyout{position:absolute;left:52px;z-index:7;display:none;flex-direction:column;gap:4px;background:rgba(7,6,7,.96);border:1px solid #2E2822;border-radius:14px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.5);min-width:150px}.fsc-flyout.open{display:flex}.fsc-flyout .fsc-fly-h{font-size:12px;letter-spacing:1px;color:#9ca3af;padding:2px 6px}.fsc-flyout button{display:flex;align-items:center;gap:8px;background:#141110;border:1px solid #2E2822;color:#e5e7eb;border-radius:8px;padding:7px 12px;font-size:12px;min-height:40px;cursor:pointer;text-align:left;font-family:Poppins,sans-serif}.fsc-flyout button.on{border-color:#38bdf8;background:rgba(56,189,248,.15);color:#38bdf8}#fsc-indlabels{position:absolute;left:8px;top:8px;z-index:5;display:none;flex-direction:column;gap:4px;pointer-events:none;max-width:62%}#chart-tab.fsc-full #fsc-indlabels{left:8px}.fsc-indlab{display:flex;align-items:center;gap:6px;background:rgba(7,6,7,.88);border:1px solid #2E2822;border-radius:6px;padding:2px 4px 2px 8px;font-size:11px;color:#e5e7eb;pointer-events:auto;white-space:nowrap;max-width:100%}.fsc-indlab.hid{opacity:.55}.fsc-indlab-nm{color:#FAF7F2;font-weight:700}.fsc-indlab-vl{color:#9ca3af}.fsc-indlab button{background:none;border:none;color:#9ca3af;font-size:12px;cursor:pointer;padding:2px 4px;line-height:1;min-width:28px;min-height:28px;display:inline-flex;align-items:center;justify-content:center}.fsc-indlab button:hover{color:#e5e7eb}.fsc-indlab button:last-child:hover{color:#ef5350}.fsc-b.hid{opacity:.55}.fsc-replaybar{position:absolute;left:50%;transform:translateX(-50%);bottom:8px;z-index:7;display:none;align-items:center;gap:6px;background:rgba(7,6,7,.94);border:1px solid #2E2822;border-radius:14px;padding:6px 8px;box-shadow:0 8px 24px rgba(0,0,0,.5)}.fsc-replaybar .fsc-rp-lbl{font-size:11px;color:#9ca3af;white-space:nowrap;font-family:Poppins,sans-serif}.fsc-replaybar button{background:#141110;border:1px solid #2E2822;color:#e5e7eb;border-radius:8px;min-width:40px;min-height:40px;font-size:14px;cursor:pointer;font-family:Poppins,sans-serif}.fsc-replaybar button:hover{border-color:#38bdf8;color:#38bdf8}.fsc-src{font-size:12px;color:#FAF7F2;border:1px solid rgba(225,29,46,.45);border-radius:4px;padding:1px 5px;white-space:nowrap;flex:none}.fsc-srow{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;background:none;border:none;border-bottom:1px solid #2E2822;color:#e5e7eb;cursor:pointer;text-align:left;font-family:Poppins,sans-serif}.fsc-srow .ic{flex:none;width:34px;height:34px;border-radius:50%;background:#141110;border:1px solid #2E2822;display:flex;align-items:center;justify-content:center;font-size:16px}.fsc-srow .nm{flex:1;min-width:0}.fsc-srow .nm b{display:block;font-size:12px;color:#FAF7F2}.fsc-srow .nm span{font-size:12px;color:#9ca3af;display:block}.fsc-srow .pr{text-align:right;flex:none}.fsc-srow .pr b{display:block;font-size:12px}.fsc-srow .pr span{font-size:12px}#fsc-anasheet .fsc-en-btn{min-height:40px}.history-card{box-sizing:border-box;max-width:100%}.history-card .h-detail{overflow-wrap:break-word;word-break:break-word}@media (max-width:768px){.history-card{padding:12px}.history-card .h-detail{font-size:12px}}.fsc-spin{width:26px;height:26px;border:3px solid #2E2822;border-top-color:#E11D2E;border-radius:50%;animation:fscSpin .8s linear infinite;margin:0 auto 10px}@keyframes fscSpin{to{transform:rotate(360deg)}}#fsc-top-ohlc{flex-basis:100%;font-size:12px;color:#9ca3af;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fsc-xh-close{position:absolute;left:8px;bottom:34px;right:auto;top:auto;z-index:8;display:none;background:rgba(7,6,7,.94);border:1px solid #2E2822;color:#e5e7eb;border-radius:8px;padding:5px 9px;font-size:12px;cursor:pointer;font-family:Poppins,sans-serif}.fsc-dtools::-webkit-scrollbar{display:none}.fsc-dtools.fsc-collapsed{display:none !important}#tv_v60 .fsc-dtools{position:absolute !important;left:8px !important;top:8px !important;z-index:6 !important;flex-direction:column !important;gap:6px !important;padding:0 !important;overflow-y:auto !important;overflow-x:hidden !important;background:transparent !important;width:40px !important;max-height:calc(100% - 16px) !important;display:flex !important}#tv_v60 .fsc-dtools.fsc-collapsed{display:flex !important}#tv_v60 .fsc-dtools.fsc-collapsed button:not(.fsc-dtoggle){display:none !important}#tv_v60 .fsc-dtools ~.fsc-wrap #fsc-indlabels{left:56px !important;max-width:calc(100% - 130px) !important}#tv_v60 #fsc-fly-fib{top:284px !important}#tv_v60 #fsc-fly-vol{top:330px !important}';
            document.head.appendChild(st);
            // v53.8: label indikator bisa dilipat + panel indikator bisa ditutup.
            const st2 = document.createElement('style');
            st2.textContent = '.fsc-pop{max-height:calc(100vh - 120px);overflow-y:auto}.fsc-pop-h{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;background:#070607;border-bottom:1px solid #2E2822;padding:4px 4px 4px 12px;font-size:12px;font-weight:700;color:#f5c542;font-family:Poppins,sans-serif}.fsc-pop-h button{background:none;border:none;color:#e5e7eb;font-size:16px;cursor:pointer;min-width:40px;min-height:40px;display:inline-flex;align-items:center;justify-content:center;border-radius:8px}.fsc-pop-h button:hover{color:#ef5350}.fsc-indlab-h{display:flex;align-items:center;justify-content:space-between;gap:6px;background:rgba(7,6,7,.88);border:1px solid #2E2822;border-radius:6px;padding:2px 4px 2px 8px;font-size:11px;color:#e5e7eb;pointer-events:auto;white-space:nowrap}.fsc-indlab-h span{color:#f5c542;font-weight:700}.fsc-indlab-h button{background:none;border:none;color:#9ca3af;font-size:16px;cursor:pointer;padding:2px 4px;line-height:1;min-width:40px;min-height:40px;display:inline-flex;align-items:center;justify-content:center}.fsc-indlab-h button:hover{color:#e5e7eb}';
            document.head.appendChild(st2);
            const bar = document.createElement('div'); bar.id = 'fsc-bar';
            // v51-D: TF di baris sendiri selebar bar — dulu sebaris dengan #fsc-cd + ⋯ + #fsc-resetscale (103px flex:none) sehingga .fsc-tfseg (satu-satunya item fleksibel, flex:1; min-width:0) menciut dan tiap pil tinggal 3px di 390px. Baris ke-2 menampung countdown + ⋯ + Reset skala + tombol ✏️ Gambar (id fsc-drawtoggle yang selama ini ditunggu handler bar tapi tidak pernah ada elemennya).
            bar.innerHTML = '<div class="row tfrow"><span class="fsc-glass" aria-hidden="true"></span><div class="fsc-tfseg">' + TF.filter(t => MAIN_TF.indexOf(t[0]) >= 0).map(t => '<button class="fsc-b" data-tf="' + t[0] + '">' + t[2] + '</button>').join('') + '<button class="fsc-b" id="fsc-tfmore" type="button" title="Interval lainnya">Lainnya ▾</button></div></div>' +
                '<div class="row"><span id="fsc-cd" title="Waktu sampai candle berjalan menutup (UTC)"><span class="fsc-cd-ic"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg></span><span class="fsc-cd-txt">Tutup</span>&nbsp;<b id="fsc-cd-t">--:--</b></span><span class="sep"></span><button class="fsc-b" id="fsc-morebtn" type="button" title="Semua fitur">⋯</button><span class="sep"></span><button class="fsc-b" id="fsc-resetscale" type="button" data-act="resetscale" title="Reset skala chart (zoom + harga) ke awal">⟲ Reset skala</button><span class="sep"></span><button class="fsc-b" id="fsc-drawtoggle" type="button" data-act="drawtoggle" title="Tampilkan / sembunyikan alat gambar">✏️ Gambar</button></div>' +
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
            // v53.8: header + tombol ✕ (sebelumnya panel tidak bisa ditutup:
            // tanpa ✕, dan ketuk-di-luar tidak sampai di HP karena canvas
            // menahan sentuhan — lihat pointerdown di bawah).
            pop.style.width = 'min(92vw,360px)';
            pop.innerHTML = '<div class="fsc-pop-h"><span>Indikator (' + IND_ORDER.length + ')</span><button type="button" data-indclose="1" title="Tutup" aria-label="Tutup panel indikator">✕</button></div>' +
                '<input class="fsc-search" id="fsc-ind-search" placeholder="Cari indikator…" autocomplete="off" style="margin:6px 2px 4px;width:calc(100% - 4px)">' +
                '<div class="fsc-tabs" id="fsc-ind-tabs">' + [['all','Semua'],['fav','Favorit'],['Tren','Tren'],['Volatilitas','Volatilitas'],['Momentum','Momentum'],['Volume','Volume'],['Struktur','Struktur'],['ICT/SMC','ICT/SMC']].map(x => '<button type="button" class="fsc-tab' + (x[0] === 'all' ? ' on' : '') + '" data-icat="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
                '<div style="display:flex;gap:6px;align-items:center;margin:2px"><label style="font-size:12px;color:#9ca3af;flex:1">Periode instans + <input id="fsc-ind-period" type="number" min="2" max="500" placeholder="mis. 50" style="width:76px;background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:7px 8px;font-size:12px"></label></div>' +
                '<div class="fsc-note" style="margin:0 2px 4px">★ favorit · + pasang instans overlay kedua dengan periode di atas · osilator tampil di panel sendiri-sendiri.</div>' +
                '<div id="fsc-indlist"></div>';
            document.body.appendChild(pop);
            const bd = document.createElement('div'); bd.className = 'fsc-backdrop'; bd.id = 'fsc-backdrop'; document.body.appendChild(bd);
            const sh = document.createElement('div'); sh.className = 'fsc-sheet'; sh.id = 'fsc-sheet';
            sh.innerHTML = '<div class="grab"></div><h3>✏️ Gambar <button type="button" id="fsc-sheet-close" aria-label="Tutup">✕</button></h3>' +
                '<input class="fsc-search" id="fsc-draw-search" placeholder="Cari alat gambar…" autocomplete="off">' +
                '<div class="fsc-tabs" id="fsc-draw-tabs"><button class="fsc-tab on" data-dtab="all">Semua</button><button class="fsc-tab" data-dtab="fav">Favorit</button><button class="fsc-tab" data-dtab="tren">Tren</button><button class="fsc-tab" data-dtab="fib">Gann dan Fibonacci</button><button class="fsc-tab" data-dtab="motif">Motif</button><button class="fsc-tab" data-dtab="posgrp">Posisi Long/Short + Penggaris</button><button class="fsc-tab" data-dtab="ell">Elliott dan Harmonic</button><button class="fsc-tab" data-dtab="vol">Volume</button><button class="fsc-tab" data-dtab="aksi">Aksi</button></div>' +
                '<div class="fsc-grp" data-dgrp="fav"><h4>FAVORIT</h4><div class="fsc-grid" id="fsc-favtools"></div></div>' +
                '<div id="fsc-draw-empty" style="display:none;color:#9ca3af;font-size:12px;text-align:center;padding:14px 0">Belum ada alat di kategori ini.</div>' +
                '<div class="fsc-grp" data-dgrp="tren"><h4>TREN</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="hand"><span class="ti">✋</span>Geser</button>' +
                '<button class="fsc-b" data-tool="tl"><span class="ti">╱</span>Garis Tren</button>' +
                '<button class="fsc-b" data-tool="hl"><span class="ti">─</span>Garis Horizontal</button>' +
                '<button class="fsc-b" data-tool="vl"><span class="ti">│</span>Garis Vertikal</button>' +
                '<button class="fsc-b" data-tool="rc"><span class="ti">▭</span>Kotak</button>' +
                '<button class="fsc-b" data-tool="sd"><span class="ti">🟥</span>Supply</button>' +
                '<button class="fsc-b" data-tool="dm"><span class="ti">🟦</span>Demand</button>' +
                '<button class="fsc-b" data-tool="tx"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M5 6V4h14v2M12 4v16M9 20h6"/></svg></span>Teks</button>' +
                '<button class="fsc-b" data-tool="chan"><span class="ti">⫽</span>Kanal Paralel</button>' +
                '<button class="fsc-b" data-tool="pitch"><span class="ti">⑂</span>Pitchfork</button>' +
                '<button class="fsc-b" data-tool="arrow"><span class="ti">↗</span>Panah</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="fib"><h4>GANN DAN FIBONACCI</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="fb"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg></span>Fib Retracement</button>' +
                '<button class="fsc-b" data-tool="fbe"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg></span>Fib Extension</button>' +
                '<button class="fsc-b" data-tool="fbf"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M12 20 4 6M12 20V4M12 20l8-14M5.5 12h13"/></svg></span>Fib Fan</button>' +
                '<button class="fsc-b" data-tool="fbt"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg></span>Fib Time Zone</button>' +
                '<button class="fsc-b" data-tool="fbc"><span class="ti">⭕</span>Fib Circles</button>' +
                '<button class="fsc-b" data-tool="fbs"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M12 12a2 2 0 1 1 2 2 4 4 0 1 1-4-4 6.5 6.5 0 1 1 6.5 6.5"/></svg></span>Fib Spiral</button>' +
                '<button class="fsc-b" data-tool="fbw"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M5 5l7 14 7-14M8.5 12h7"/></svg></span>Fib Wedge</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="motif"><h4>MOTIF</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="tri"><span class="ti">△</span>Motif Segitiga</button>' +
                '<button class="fsc-b" data-tool="arc"><span class="ti">◠</span>Busur</button>' +
                '<button class="fsc-b" data-tool="path"><span class="ti">∿</span>Kurva Bebas</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="posgrp"><h4>POSISI LONG/SHORT + PENGGARIS</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="pos"><span class="ti">⇅</span>Posisi Long/Short</button>' +
                '<button class="fsc-b" data-tool="ruler"><span class="ti">📏</span>Penggaris</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="ell"><h4>ELLIOTT DAN HARMONIC</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="elliott"><span class="ti">∿</span>Elliott Wave</button>' +
                '<button class="fsc-b" data-tool="harmonic"><span class="ti">✕</span>Harmonic XABCD</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="vol"><h4>VWAP / VOLUME</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="avwap"><span class="ti">〰️</span>Anchored VWAP</button>' +
                '<button class="fsc-b" data-tool="fvrp"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/></svg></span>Volume Profile</button>' +
                '</div></div>' +
                '<div class="fsc-grp" data-dgrp="aksi"><h4>AKSI</h4><div class="fsc-grid">' +
                '<button class="fsc-b" data-tool="erase"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="m7 20-3.5-3.5a1.8 1.8 0 0 1 0-2.5L13 4.5a1.8 1.8 0 0 1 2.5 0l4 4a1.8 1.8 0 0 1 0 2.5L12 18.5"/><path d="M7 20h13"/></svg></span>Hapus</button>' +
                '<button class="fsc-b" data-act="undo"><span class="ti">↶</span>Undo</button>' +
                '<button class="fsc-b" data-act="redo"><span class="ti">↷</span>Redo</button>' +
                '<button class="fsc-b" data-act="clear"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg></span>Hapus Semua</button>' +
                '<input type="color" id="fsc-color" value="#38bdf8" title="Warna gambar">' +
                '</div></div>';
            document.body.appendChild(sh);
            sh.querySelectorAll('[data-tool]').forEach(b => { if (DRAW_TOOLS.indexOf(b.dataset.tool) < 0) return; const st = document.createElement('span'); st.dataset.favtool = b.dataset.tool; st.style.cssText = 'font-size:14px;line-height:1'; st.textContent = '☆'; b.appendChild(st); });
            renderFavTools(); renderIndPop();
            // Sheet Daftar Pantau (list bersih), sheet Interval, sheet Pusat Analisis.
            const wl = document.createElement('div'); wl.className = 'fsc-sheet'; wl.id = 'fsc-wlsheet';
            wl.innerHTML = '<div class="grab"></div><h3>☰ Daftar Pantau <button type="button" id="fsc-wl-close" aria-label="Tutup">✕</button></h3><input class="fsc-search" id="fsc-wl-search" placeholder="Cari pair…" autocomplete="off"><button type="button" class="fsc-b" id="fsc-wl-refresh" style="width:100%;margin:6px 0 2px">↻ Segarkan harga</button><div id="fsc-wl-list"></div>';
            document.body.appendChild(wl);
            // Sheet Pencarian Simbol ala FS TradeView (Update 4): kategori di
            // atas, hasil terperinci (pair + sumber/broker + harga) di bawah.
            const ss = document.createElement('div'); ss.className = 'fsc-sheet'; ss.id = 'fsc-searchsheet';
            ss.innerHTML = '<div class="grab"></div><h3><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg> Cari Simbol <button type="button" id="fsc-search-close" aria-label="Tutup">✕</button></h3>' +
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
                '<div class="fsc-grp"><h4>TIPE CHART (11 — sama APK)</h4><div class="fsc-aint">' + [['candle','Candle'],['heikin','Heikin Ashi'],['hollow','Hollow'],['line','Garis'],['area','Area'],['baseline','Baseline'],['bars','Batang'],['renko','Renko'],['kagi','Kagi'],['linebreak','Line Break'],['pf','Point & Figure']].map(x => '<button class="fsc-b gold" data-ctype="' + x[0] + '">' + x[1] + '</button>').join('') + '</div><div class="fsc-note">Renko/Kagi/Line Break/Point &amp; Figure dihitung dari candle feed yang sama (kotak/reversal dari ATR 14).</div></div>' +
                '<div class="fsc-grp"><h4>INDIKATOR</h4><button type="button" class="fsc-arow" id="fsc-ana-ind">Indikator <span>tanpa batas ›</span></button><div id="fsc-ana-active" style="margin-top:6px"></div></div>' +
                '<div class="fsc-grp"><h4>MULTI-CHART</h4><div class="fsc-aint"><button class="fsc-b" data-layout="1">1 panel</button><button class="fsc-b" data-layout="2">2 panel</button><button class="fsc-b" data-layout="4">4 panel</button></div></div>' +
                '<div class="fsc-grp"><h4><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg> MT5 — ORDER REAL</h4><div class="fsc-note" id="fsc-mt5-grp-status">Memeriksa MT5…</div><div class="fsc-aint"><button type="button" class="fsc-b fsc-en-btn" data-act="mt5-buy" style="background:#12351f;border-color:#22c55e;color:#86efac;font-weight:700">📈 Order BUY</button><button type="button" class="fsc-b fsc-en-btn" data-act="mt5-sell" style="background:#3f1d1d;border-color:#ef5350;color:#fca5a5;font-weight:700">📉 Order SELL</button></div><div class="fsc-aint" style="margin-top:6px"><button type="button" class="fsc-b" data-act="mt5-pos" style="width:100%">📊 Posisi Terbuka <span id="fsc-mt5-grp-count"></span></button></div><div class="fsc-note">Order MT5 benar-an di akun real 452018804. Batas rugi harian: 100 (1:1 target harian). Tanpa kunci tulis, order ditolak dengan pesan jujur.</div></div>' +
                '<div class="fsc-grp"><h4>FOOTPRINT / DELTA</h4><button type="button" class="fsc-b gold" data-ind="fp" style="width:100%">Footprint (crypto) <span class="ck">✓</span></button><div id="fsc-fp-mirror" style="margin-top:6px"></div></div>' +
                '<div class="fsc-grp"><h4>ALAT</h4><div class="fsc-aint"><button class="fsc-b" data-act="replay" title="Bar Replay">▶ Replay</button><button class="fsc-b" data-act="theme" title="Tema gelap/terang"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/></svg></button><button class="fsc-b" data-act="shot" title="Screenshot PNG"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="14" r="3.2"/></svg></button><button class="fsc-b" data-act="alert" title="Alert harga"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg></button></div></div>' +
                '<div class="fsc-grp"><h4>KALENDER EKONOMI</h4><button type="button" class="fsc-b gold" id="fsc-econ-toggle" aria-pressed="true" style="width:100%">Penanda kalender (High): Nyala</button><div class="fsc-note" id="fsc-econ-note" style="margin-top:4px">Penanda event High dari kalender Journal.</div></div>' +
                '<div class="fsc-grp"><h4>DETAIL SIMBOL</h4><div id="fsc-ana-detail"></div></div>';
            document.body.appendChild(an);
            const al = document.createElement('div'); al.className = 'fsc-sheet'; al.id = 'fsc-alertsheet';
            al.innerHTML = '<div class="grab"></div><h3><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg> Alert <button type="button" id="fsc-alert-close" aria-label="Tutup">✕</button></h3>' +
                '<div class="fsc-note" style="margin:8px 0">Bunyi + notifikasi saat kena, dicek tiap tick selama chart terbuka. Tersimpan di perangkat ini (fs_alerts_v1) — bukan push server.</div>' +
                '<div class="fsc-grp"><h4>HARGA</h4><div style="display:flex;gap:6px"><input class="fsc-search" id="fsc-alert-price" type="number" step="any" placeholder="Harga target…" style="margin:0;flex:1;min-width:0"><button type="button" class="fsc-b gold" id="fsc-alert-add" style="flex:none">Pasang</button></div></div>' +
                '<div class="fsc-grp"><h4>GARIS TREN</h4><div style="display:flex;gap:6px"><select id="fsc-alert-trend" style="flex:1;min-width:0;background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px;font-size:12px"></select><button type="button" class="fsc-b gold" id="fsc-alert-trend-add" style="flex:none">Pasang</button></div><div class="fsc-note">Kena saat harga menyentuh garis (harga garis dihitung dari dua titiknya, mengikuti waktu berjalan).</div></div>' +
                '<div class="fsc-grp"><h4>INDIKATOR</h4><div style="display:flex;gap:6px;flex-wrap:wrap"><select id="fsc-alert-ind" style="flex:1;min-width:130px;background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px;font-size:12px"></select><input class="fsc-search" id="fsc-alert-thr" type="number" step="any" placeholder="Ambang" style="margin:0;width:96px;flex:none"><select id="fsc-alert-dir" style="background:#0F0D0B;border:1px solid #30363d;color:#e5e7eb;border-radius:8px;padding:8px;font-size:12px"><option value="1">Naik ≥</option><option value="-1">Turun ≤</option></select><button type="button" class="fsc-b gold" id="fsc-alert-ind-add" style="flex:none">Pasang</button></div></div>' +
                '<div class="fsc-grp"><h4>VOICE</h4><button type="button" class="fsc-b" id="fsc-alert-voice" aria-pressed="false">Voice: Mati</button><div class="fsc-note">Voice = ucapan di perangkat ini (speechSynthesis) saat alert kena dan halaman terbuka — bukan push. Nyalakan dengan tombol ini agar browser mengizinkan suara.</div></div>' +
                '<div class="fsc-grp"><h4>TERPASANG</h4><div id="fsc-alert-list"></div></div>';
            document.body.appendChild(al);
            [sh, wl, ss, it, an, al].forEach(bindSheetSwipe);
            al.querySelector('#fsc-alert-close').addEventListener('click', closeSheets);
            al.querySelector('#fsc-alert-add').addEventListener('click', () => {
                const inp = $('#fsc-alert-price'); const v = parseFloat(inp.value); if (!isFinite(v) || v <= 0) { status('Masukkan harga target dulu.', '#eab308'); return; }
                const last = (S.D && S.D.length) ? S.D[S.D.length - 1].close : null;
                S.alerts.push({ type: 'price', sym: S.sym || toBin(prefs.pair || 'XAUUSD'), price: v, dir: last == null ? 1 : (v >= last ? 1 : -1), at: Date.now() });
                saveAlerts(); renderAlerts(); inp.value = ''; status('Alert dipasang: ' + S.alerts[S.alerts.length - 1].sym + ' @ ' + fmtP(v), '#4ade80');
            });
            al.querySelector('#fsc-alert-trend-add').addEventListener('click', () => { const v = al.querySelector('#fsc-alert-trend').value; if (!v) { status('Belum ada Garis Tren — gambar dulu, lalu pasang alert.', '#eab308'); return; } createTrendAlert(v); });
            al.querySelector('#fsc-alert-ind-add').addEventListener('click', () => { const k = al.querySelector('#fsc-alert-ind').value; if (!k) { status('Pasang indikator dulu, lalu buat alert indikator.', '#eab308'); return; } createIndAlert(k, al.querySelector('#fsc-alert-thr').value, +al.querySelector('#fsc-alert-dir').value); });
            al.querySelector('#fsc-alert-voice').addEventListener('click', () => setVoice(!voiceOn()));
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
            const _econBtn = an.querySelector('#fsc-econ-toggle'); if (_econBtn) _econBtn.addEventListener('click', () => setEconOn(!econOn()));
            an.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.id === 'fsc-ana-close' || b.id === 'fsc-ana-ind' || b.id === 'fsc-econ-toggle') return; handleCtl(b); });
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
            const ctl = e => {
                const fv = e.target.closest('[data-favtool]');
                if (fv) { toggleFav('fs_fav_tools_v1', fv.dataset.favtool); renderFavTools(); filterDraw(); return; }
                const b = e.target.closest('button'); if (!b) return; if (b.id === 'fsc-sheet-close') { closeDrawSheet(); return; } handleCtl(b);
            };
            pop.addEventListener('click', e => {
                const fv = e.target.closest('[data-favind]');
                if (fv) { toggleFav('fs_fav_ind_v1', fv.dataset.favind); renderIndPop(); return; }
                const pl = e.target.closest('[data-indplus]');
                if (pl) { const inp = document.getElementById('fsc-ind-period'); const meta = IND_NEW_MAP[pl.dataset.indplus]; addIndInstance(pl.dataset.indplus, inp && inp.value ? inp.value : (meta ? meta.param * 2 : 50)); return; }
                const tb = e.target.closest('[data-icat]');
                if (tb) { pop.dataset.cat = tb.dataset.icat; pop.querySelectorAll('[data-icat]').forEach(x => x.classList.toggle('on', x === tb)); renderIndPop(); return; }
                ctl(e);
            });
            const indSearch = document.getElementById('fsc-ind-search');
            if (indSearch) indSearch.addEventListener('input', renderIndPop);
            sh.addEventListener('click', ctl);
            bd.addEventListener('click', closeDrawSheet);
            document.addEventListener('click', e => { const path = e.composedPath ? e.composedPath() : []; const inside = path.some(el => el && (el.id === 'fsc-indbtn' || el.id === 'fsc-indpop' || el.id === 'fsc-ana-ind')) || (e.target.closest && (e.target.closest('#fsc-indbtn') || e.target.closest('#fsc-indpop') || e.target.closest('#fsc-ana-ind'))); if (!inside) closeIndMenu(); });
            // v53.8: ketuk-di-luar panel juga harus menutup di HP — 'click'
            // sering tidak sampai karena canvas menahan sentuhan; pointerdown
            // (capture) selalu sampai sebelum handler chart.
            document.addEventListener('pointerdown', e => { const path = e.composedPath ? e.composedPath() : []; const inside = path.some(el => el && (el.id === 'fsc-indbtn' || el.id === 'fsc-indpop' || el.id === 'fsc-ana-ind')) || (e.target.closest && (e.target.closest('#fsc-indbtn') || e.target.closest('#fsc-indpop') || e.target.closest('#fsc-ana-ind'))); if (!inside) closeIndMenu(); }, true);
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
                const lg = e.target.closest('[data-legact]');
                if (lg) { prefs.legHidden = !prefs.legHidden; savePrefs({}); renderIndLabels(); return; }
                const ins = e.target.closest('[data-instact]');
                if (ins) { const inst = (prefs.indExtra || []).find(x => x.id === ins.dataset.id); if (inst) { if (ins.dataset.instact === 'del') prefs.indExtra = prefs.indExtra.filter(x => x.id !== inst.id); else inst.hidden = !inst.hidden; savePrefs({}); sync(); if (S.alive) applyIndicators(); } return; }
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
            renderIndPop(); refreshFavStars();
            // v48: tab "Lainnya" — aktif + berlabel intervalnya bila TF aktif 3m/30m.
            const tfm = $('#fsc-tfmore');
            if (tfm) { const other = TF_OTHER.indexOf(prefs.tf) >= 0; if (other) tfm.setAttribute('data-tf', prefs.tf); else tfm.removeAttribute('data-tf'); tfm.classList.toggle('on', other); tfm.textContent = (other ? tfOf(prefs.tf)[2] : 'Lainnya') + ' ▾'; }
            document.querySelectorAll('[data-tf]').forEach(b => b.classList.toggle('on', b.dataset.tf === prefs.tf));
            document.querySelectorAll('[data-layout]').forEach(b => b.classList.toggle('on', +b.dataset.layout === (prefs.layout || 1)));
            const thb = document.querySelector('[data-act="theme"]'); if (thb) thb.innerHTML = prefs.theme === 'light' ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19"/></svg>' : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/></svg>';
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
            const items = [['XAUUSD', 'XAU/USD'], ['XAGUSD', 'XAG/USD'], ['EURUSD', 'EUR/USD'], ['GBPUSD', 'GBP/USD'], ['USDJPY', 'USD/JPY'], ['AUDUSD', 'AUD/USD'], ['USDCAD', 'USD/CAD'], ['USDCHF', 'USD/CHF'], ['NZDUSD', 'NZD/USD'], ['EURJPY', 'EUR/JPY'], ['GBPJPY', 'GBP/JPY'], ['BTCUSD', 'BTC/USD'], ['ETHUSD', 'ETH/USD'], ['SOLUSD', 'SOL/USD'], ['XRPUSD', 'XRP/USD'], ['LTCUSD', 'LTC/USD'], ['DOGEUSD', 'DOGE/USD']];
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
        function fitChart() {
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
            // H4 lama "Jual/Beli", klik tidak sampai).
            try { if (typeof closeSheets === 'function') closeSheets(); } catch (e) {}
            const tab = document.getElementById('chart-tab'); if (tab) tab.classList.remove('fsc-full');
            document.body.classList.remove('fsc-fullmode');
            clearInterval(stripTimer); stripTimer = null;
            stopCd(); // v4.5: hitung mundur berhenti saat keluar mode penuh
            requestAnimationFrame(() => fitChart());
        }
        function setMode(m) { prefs.mode = 'mine'; savePrefs({}); sync(); updateChart(true); }

        // v54.28 perbaikan Quant->Chart: prefs bisa berubah di luar chart
        // (tab Quant/template di halaman induk, atau tab lain). Terapkan
        // prefs terbaru dari localStorage tanpa reload untuk perubahan
        // indikator/tema; reload hanya bila pair/tf/tipe/layout/sumber
        // berubah (drawing tersimpan di perangkat, dipulihkan sesudahnya).
        function applyExternalPrefs() {
            const fresh = lsGet(PK, null);
            if (!fresh || typeof fresh !== 'object' || Array.isArray(fresh)) return false;
            const structural = ['pair', 'tf', 'chartType', 'layout', 'src'].some(k => fresh[k] !== undefined && String(fresh[k]) !== String(prefs[k]));
            if (structural) {
                try { if (S.sym) lsSet(dkey(S.sym), S.dr); } catch (e) {}
                try { location.reload(); } catch (e) {}
                return true;
            }
            let changed = false;
            if (fresh.ind && typeof fresh.ind === 'object' && !Array.isArray(fresh.ind)) {
                Object.keys(DEFIND).forEach(k => {
                    const v = !!fresh.ind[k];
                    if (prefs.ind[k] !== v) { prefs.ind[k] = v; changed = true; }
                });
            }
            const fh = (fresh.indHidden && typeof fresh.indHidden === 'object' && !Array.isArray(fresh.indHidden)) ? fresh.indHidden : {};
            if (JSON.stringify(fh) !== JSON.stringify(prefs.indHidden || {})) { prefs.indHidden = Object.assign({}, fh); changed = true; }
            if (Array.isArray(fresh.indExtra) && JSON.stringify(fresh.indExtra) !== JSON.stringify(prefs.indExtra || [])) {
                prefs.indExtra = fresh.indExtra; normInd(); changed = true;
            }
            if (fresh.indCleanV1) prefs.indCleanV1 = true;
            if ((fresh.theme === 'light' || fresh.theme === 'dark') && fresh.theme !== prefs.theme) { prefs.theme = fresh.theme; changed = true; }
            if (changed && S.alive && S.chart && S.D.length) applyIndicators();
            else if (changed) renderIndLabels();
            return changed;
        }
        window.addEventListener('message', e => {
            try {
                if (e.origin !== location.origin) return;
                if (e.data && e.data.type === 'fs-chart-prefs-apply') applyExternalPrefs();
            } catch (err) {}
        });
        window.addEventListener('storage', e => {
            try {
                if (e.key !== PK) return;
                // Di dalam iframe panel tersembunyi, induk mengirim pesan saat
                // tab Chart dibuka (chart terlihat, ukuran benar). Standalone
                // atau chart terlihat: terapkan langsung.
                const el = document.querySelector('.fsc-chart');
                if (window.parent === window || (el && el.clientWidth > 0 && el.clientHeight > 0)) applyExternalPrefs();
            } catch (err) {}
        });

        window.FSChart = { prefs: () => prefs, savePrefs, open, close, setMode, setSrc, enterFull, exitFull, renderStrip, fitChart, tvInterval: k => tfOf(k)[0], tvSymbol, openWatchlist, openInterval: openIntervalSheet, openAnalysis: openAnalysisSheet, openSymbolSearch, renderWatch, renderIndLabels, toggleIndHidden, replayState: () => S.replay ? { on: S.replay.on, playing: S.replay.playing, idx: S.replay.idx, total: S.replay.total, speed: S.replay.speed, startIdx: S.replay.startIdx } : null, replayAt, replayPlay, replayPause, replayStep, drawCount: () => S.dr.length, drawings: () => JSON.parse(JSON.stringify(S.dr || [])), setDrawTool: t => setTool(t), indHidden: () => Object.assign({}, prefs.indHidden || {}), lastCandles: n => S.D.slice(-(n || 1)), multiLast: () => (S.multi || []).map(mp => ({ pair: mp.pair, last: mp.D && mp.D.length ? mp.D[mp.D.length - 1] : null })), pollMulti: () => multiPollTick(), mergeQuote, openMt5Dialog: mt5OpenDialog, openMt5Positions, mt5State: () => MT5.state, mt5Check, addDrawing, selectDrawing, deleteDrawing, undoDrawing, redoDrawing, histState: () => ({ undo: S.undoStack.length, redo: S.redoStack.length }), selectedDrawing: () => { const d = selectedDrawing(); return d ? JSON.parse(JSON.stringify(d)) : null; }, drawTools: () => DRAW_TOOLS.slice(), toolLabels: () => Object.assign({}, TOOL_LABELS), indList: () => IND_ORDER.slice(), indLabels: () => Object.assign({}, IND_LABELS), indLast: (k, period) => indLastNum(k, period), indValues: () => indValuesAll(), toggleInd, addIndInstance, indInstances: () => JSON.parse(JSON.stringify(prefs.indExtra || [])), alerts: () => JSON.parse(JSON.stringify(S.alerts || [])), createTrendAlert, createIndAlert, checkAlertsNow: (p, v) => checkAlerts(p, v), setVoice, voiceOn, openAlert: openAlertSheet, openDraw: openDrawSheet, openInd: toggleIndMenu, applyIndicators: () => applyIndicators(), indPriceLines: k => indCalc(k, S.D).priceLines, econOn, setEconOn, econEvents: () => econEvents().slice(), econDrawn: () => (S.econDrawn || []).slice() };

        function init() {
            loadAlerts(); buildBar();
            // v52-C+: latar — deteksi posisi tutup SL/TP (mt5DetectClosed)
            // hanya setelah MT5 terbukti terhubung; 60 dtk, diam saat hidden.
            setInterval(() => { if (!document.hidden && MT5.state === 'connected') mt5Check(); }, 60000);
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
                        Object.assign(prefs, v); prefs.mode = 'mine'; if (!prefs.ind) prefs.ind = Object.assign({}, DEFIND); normInd(); try { if (!localStorage.getItem('fs_chart_v4_layout1')) { prefs.layout = 1; localStorage.setItem('fs_chart_v4_layout1', '1'); } } catch (e) {} if (cleanIndOnce()) savePrefs({}); else lsSet(PK, prefs); sync();
                        const tab = document.getElementById('chart-tab');
                        if (tab && tab.classList.contains('active')) updateChart(true);
                    }).catch(() => {});
                });
            } catch (e) {}
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    })();
