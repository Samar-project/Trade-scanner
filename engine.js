/* Analysis engine. Pure functions, no DOM. Candle: {t,o,h,l,c,v,oi?}  t = IST wall time stored as UTC ms */
(function (root) {
'use strict';
const DEFAULTS = { pivot: 2, bodyRatio: 0.65, bodyMultiple: 1.5, eqTolerance: 0.10, slBuffer: 0.25, fullRangeOB: false };
const TF = { '5m': 5, '15m': 15, '1H': 60, '4H': 240, '1D': 0 };
const OPEN_MIN = 9 * 60 + 15;

/* Buckets are anchored to the 09:15 session open, never to clock hours. */
function aggregate(candles, tf) {
  const size = TF[tf], out = [];
  let key = null, cur = null;
  for (const k of candles) {
    const d = new Date(k.t), day = Math.floor(k.t / 864e5);
    const min = d.getUTCHours() * 60 + d.getUTCMinutes() - OPEN_MIN;
    const id = size ? day + ':' + Math.floor(min / size) : String(day);
    if (id !== key) { key = id; cur = { ...k }; out.push(cur); }
    else {
      cur.h = Math.max(cur.h, k.h); cur.l = Math.min(cur.l, k.l); cur.c = k.c; cur.v += k.v;
      if (k.oi != null) cur.oi = k.oi;
    }
  }
  return out;
}
function ema(vals, n) {
  const a = 2 / (n + 1), out = [];
  vals.forEach((v, i) => out.push(i ? v * a + out[i - 1] * (1 - a) : v));
  return out;
}
function atr(c, n = 14) {
  const out = []; let prev = 0;
  c.forEach((k, i) => {
    const tr = i ? Math.max(k.h - k.l, Math.abs(k.h - c[i - 1].c), Math.abs(k.l - c[i - 1].c)) : k.h - k.l;
    prev = i < n ? (prev * i + tr) / (i + 1) : (prev * (n - 1) + tr) / n;
    out.push(prev);
  });
  return out;
}
function rsi(c, n = 14) {
  let g = 0, l = 0; const out = [50];
  for (let i = 1; i < c.length; i++) {
    const d = c[i].c - c[i - 1].c, m = Math.min(i, n);
    g = (g * (m - 1) + Math.max(d, 0)) / m; l = (l * (m - 1) + Math.max(-d, 0)) / m;
    out.push(g + l === 0 ? 50 : 100 * g / (g + l));
  }
  return out;
}
function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function isPivot(c, i, w, key) {
  if (i < w || i + w >= c.length) return false;
  for (let j = i - w; j <= i + w; j++) {
    if (j === i) continue;
    if (key === 'h' ? c[j].h >= c[i].h : c[j].l <= c[i].l) return false;
  }
  return true;
}

/* Walks forward one candle at a time, so nothing uses data from the future. */
function analyze(c, params) {
  const p = { ...DEFAULTS, ...params };
  const A = atr(c), swings = [], events = [], obs = [], pools = [], sweeps = [];
  let lastHigh = null, lastLow = null, trend = 0;

  function addPool(s, i) {
    const type = s.type, tol = p.eqTolerance * A[i];
    let pool = pools.find(q => q.type === type && !q.taken && Math.abs(q.price - s.price) <= tol);
    if (!pool) pools.push(pool = { type, price: s.price, points: [], taken: false });
    pool.points.push(s.i);
    pool.price = type === 'high' ? Math.max(pool.price, s.price) : Math.min(pool.price, s.price);
  }
  function makeOB(dir, i, level) {
    /* look back for a displacement candle, then the last opposing candle before it */
    for (let d = i; d > Math.max(0, i - 4); d--) {
      const k = c[d], body = Math.abs(k.c - k.o), range = k.h - k.l;
      if (!range || (k.c - k.o) * dir <= 0) continue;
      const med = median(c.slice(Math.max(0, d - 20), d).map(x => Math.abs(x.c - x.o)));
      if (body / range < p.bodyRatio || body < p.bodyMultiple * med) continue;
      for (let j = d - 1; j >= Math.max(0, d - 8); j--) {
        const o = c[j];
        if ((o.c - o.o) * dir >= 0) continue;
        if (obs.some(z => z.i === j && z.dir === dir)) return;
        const top = p.fullRangeOB || dir < 0 ? o.h : o.o;
        const bottom = p.fullRangeOB || dir > 0 ? o.l : o.o;
        obs.push({ dir, i: j, created: i, top, bottom, level, status: 'active', mitigatedAt: null, endAt: null,
          quality: Math.min(1, (body / range) * 0.5 + Math.min(body / (med || body), 3) / 6) });
        return;
      }
    }
  }

  for (let i = 0; i < c.length; i++) {
    const k = c[i];
    for (const z of obs) {
      if (z.status === 'invalidated' || i <= z.created) continue;
      if (z.dir > 0 ? k.c < z.bottom : k.c > z.top) { z.status = 'invalidated'; z.endAt = i; }
      else if (z.status === 'active' && (z.dir > 0 ? k.l <= z.top : k.h >= z.bottom)) { z.status = 'mitigated'; z.mitigatedAt = i; }
    }
    for (const q of pools) {
      if (q.taken) continue;
      const above = q.type === 'high';
      if (above ? k.h > q.price : k.l < q.price) {
        q.taken = true; q.takenAt = i;
        if (above ? k.c < q.price : k.c > q.price)
          sweeps.push({ i, side: above ? 'buy' : 'sell', dir: above ? -1 : 1, price: q.price });
      }
    }
    for (const [ref, dir] of [[lastHigh, 1], [lastLow, -1]]) {
      if (!ref || ref.broken || (k.c - ref.price) * dir <= 0) continue;
      ref.broken = true;
      events.push({ i, dir, type: trend === -dir ? 'CHoCH' : 'BOS', level: ref.price, from: ref.i, prevTrend: trend });
      trend = dir;
      makeOB(dir, i, ref.price);
    }
    /* a pivot at i-w is only confirmed once candle i has closed */
    const s = i - p.pivot;
    if (isPivot(c, s, p.pivot, 'h')) { lastHigh = { i: s, type: 'high', price: c[s].h }; swings.push(lastHigh); addPool(lastHigh, i); }
    if (isPivot(c, s, p.pivot, 'l')) { lastLow = { i: s, type: 'low', price: c[s].l }; swings.push(lastLow); addPool(lastLow, i); }
  }
  return { atr: A, swings, events, obs, pools, sweeps, trend };
}

function buildUp(dPrice, dOI) {
  if (dPrice == null || dOI == null || !dPrice || !dOI) return 'N/A';
  if (dPrice > 0) return dOI > 0 ? 'Long build-up' : 'Short covering';
  return dOI > 0 ? 'Short build-up' : 'Long unwinding';
}

function tradeSetup(c, a, dir, params) {
  const p = { ...DEFAULTS, ...params };
  const price = c[c.length - 1].c, buf = p.slBuffer * a.atr[c.length - 1];
  const ob = [...a.obs].reverse().find(z => z.dir === dir && z.status !== 'invalidated');
  if (!ob) return null;
  const entry = dir > 0 ? ob.top : ob.bottom;
  const stop = dir > 0 ? ob.bottom - buf : ob.top + buf;
  const levels = [...a.pools.filter(q => !q.taken).map(q => q.price), ...a.swings.slice(-30).map(s => s.price)]
    .filter(x => (x - entry) * dir > 0 && (x - price) * dir > 0).sort((x, y) => (x - y) * dir);
  if (entry === stop || !levels.length) return null;
  const target = levels[0];
  return { dir, entry, stop, target, rr: Math.abs(target - entry) / Math.abs(entry - stop), ob };
}

/* c5 = 5-minute candles. Returns per-timeframe analysis plus an overall score. */
function evaluate(c5, params, extra = {}) {
  const frames = {};
  for (const tf of Object.keys(TF)) {
    let c = tf === '5m' ? c5 : aggregate(c5, tf);
    if (tf === '1D' && extra.daily) { const day = k => Math.floor(k.t / 864e5), first = day(c[c.length - 1]); c = [...extra.daily.filter(k => day(k) < first), c[c.length - 1]]; }
    frames[tf] = { c, a: analyze(c, params) };
  }
  const daily = frames['1D'].c, last = daily[daily.length - 1], prev = daily[daily.length - 2] || last;
  const base = frames['1H'], n = base.c.length, price = last.c;
  const e20 = ema(daily.map(k => k.c), 20), e50 = ema(daily.map(k => k.c), 50);
  const emaDir = Math.sign(e20[e20.length - 1] - e50[e50.length - 1]);
  const vote = 2 * frames['1D'].a.trend + 1.5 * frames['4H'].a.trend + frames['1H'].a.trend + 0.5 * frames['15m'].a.trend + emaDir;
  const dir = vote >= 2 ? 1 : vote <= -2 ? -1 : 0;
  const want = dir || Math.sign(vote) || 1;
  const reasons = [], parts = {};
  const add = (name, pts, max, why) => { parts[name] = { pts: Math.round(pts), max }; if (why && pts > 0) reasons.push(why); };

  const htf = (frames['1D'].a.trend === want ? 10 : 0) + (frames['4H'].a.trend === want ? 6 : 0) + (emaDir === want ? 4 : 0);
  add('Higher-timeframe trend', htf, 20, 'Higher timeframes or EMA 20/50 agree');
  const ev = [...base.a.events].reverse()[0];
  add('Market structure', ev && ev.dir === want ? 20 : base.a.trend === want ? 10 : 0, 20,
    ev && ev.dir === want ? `1H ${want > 0 ? 'bullish' : 'bearish'} ${ev.type} at ${ev.level.toFixed(2)}` : '1H structure agrees');
  const ob = [...base.a.obs].reverse().find(z => z.dir === want && z.status !== 'invalidated');
  add('Order Block quality', ob ? 20 * ob.quality * (ob.status === 'active' ? 1 : 0.8) : 0, 20, ob && `1H Order Block is ${ob.status}`);
  const sw = [...base.a.sweeps].reverse().find(s => s.dir === want && n - s.i <= 30);
  add('Liquidity confirmation', sw ? 15 : 0, 15, sw && `Recent ${sw.side}-side liquidity sweep`);
  const avgVol = daily.slice(-21, -1).reduce((s, k) => s + k.v, 0) / Math.max(1, daily.slice(-21, -1).length);
  const volRatio = last.v / (avgVol || last.v || 1);
  add('Volume confirmation', Math.max(0, Math.min(10, (volRatio - 0.8) * 20)), 10, `Volume is ${volRatio.toFixed(2)}x the 20-day average`);
  const change = (last.c - prev.c) / prev.c * 100;
  /* live: price and OI both come from the same futures contract */
  const f = extra.fut || daily, fl = f[f.length - 1], fp = f[f.length - 2];
  const oiNow = fl?.oi ?? null;
  const oiChange = oiNow != null && fp?.oi ? (oiNow - fp.oi) / fp.oi * 100 : null;
  const setup = buildUp(fp ? (fl.c - fp.c) / fp.c * 100 : null, oiChange);
  add('Derivatives confirmation', (want > 0 && setup === 'Long build-up') || (want < 0 && setup === 'Short build-up') ? 10 : 0, 10, setup);
  const trade = tradeSetup(base.c, base.a, want, params);
  add('Risk/reward suitability', trade ? Math.min(5, trade.rr * 2.5) : 0, 5, trade && `Risk/reward ${trade.rr.toFixed(2)}`);

  const score = Math.min(100, Math.max(0, Object.values(parts).reduce((s, x) => s + x.pts, 0)));
  const price_ = price;
  const lows = base.a.swings.filter(s => s.type === 'low' && s.price < price_).map(s => s.price).slice(-10);
  const highs = base.a.swings.filter(s => s.type === 'high' && s.price > price_).map(s => s.price).slice(-10);
  const atrPct = frames['1D'].a.atr[daily.length - 1] / price * 100;
  return { frames, price, change, volume: last.v, volRatio, oi: oiNow, prevClose: prev.c, oiChange, setup, dir, score, parts, reasons, trade, ob,
    support: lows.length ? Math.max(...lows) : null, resistance: highs.length ? Math.min(...highs) : null,
    risk: atrPct < 1.5 ? 'Low' : atrPct < 2.5 ? 'Medium' : 'High', updated: c5[c5.length - 1].t };
}

/* Retest entries after each Order Block; if stop and target hit in one candle, counts the stop. */
function backtest(c, params) {
  const p = { ...DEFAULTS, ...params }, a = analyze(c, p), trades = [];
  for (const z of a.obs) {
    const i = z.mitigatedAt ?? (z.status === 'invalidated' ? z.endAt : null);
    if (i == null) continue;
    const dir = z.dir, entry = dir > 0 ? z.top : z.bottom;
    const stop = dir > 0 ? z.bottom - p.slBuffer * a.atr[z.created] : z.top + p.slBuffer * a.atr[z.created];
    const risk = Math.abs(entry - stop);
    if (!risk) continue;
    const target = entry + dir * 2 * risk;
    for (let j = i; j < c.length; j++) {
      const hitStop = dir > 0 ? c[j].l <= stop : c[j].h >= stop;
      const hitTarget = j > i && (dir > 0 ? c[j].h >= target : c[j].l <= target);
      if (hitStop || hitTarget) { trades.push({ dir, at: c[i].t, entry, stop, target, r: hitStop ? -1 : 2 }); break; }
    }
  }
  const wins = trades.filter(t => t.r > 0).length;
  return { trades, wins, winRate: trades.length ? wins / trades.length * 100 : 0, totalR: trades.reduce((s, t) => s + t.r, 0) };
}

const api = { DEFAULTS, TF, aggregate, ema, atr, rsi, analyze, buildUp, tradeSetup, evaluate, backtest };
if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
