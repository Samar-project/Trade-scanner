(function () {
'use strict';
const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('smc.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('smc.' + k, JSON.stringify(v)); } catch {} }
};
const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const f = (x, d = 2) => x == null ? 'N/A' : x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const cls = d => d > 0 ? 'up' : d < 0 ? 'down' : 'mute';
const word = d => d > 0 ? 'Bullish' : d < 0 ? 'Bearish' : 'Neutral';
const when = t => new Date(t).toLocaleString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const grade = s => s >= 80 ? 'Strong setup' : s >= 65 ? 'Good setup' : s >= 50 ? 'Watchlist' : 'No qualified setup';

let params = store.get('params', {}), watch = store.get('watch', []), alerts = store.get('alerts', []);
let stocks = [], tf = '1H', query = '';

const token = () => store.get('token', '');
let listed = [], run = 0, updated = null, problem = '', ready = false;
function banner() {
  $('#banner').className = 'banner' + (problem ? ' bad' : token() ? ' live' : '');
  $('#banner').textContent = problem || (token()
    ? `Live Upstox data · ${updated ? 'updated ' + updated : 'connecting…'} · Personal use only, not investment advice.`
    : 'SAMPLE data (fictional). Add your Upstox token in Settings for live prices. Not investment advice.');
}
const stamp = () => { updated = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }); problem = ''; };
const calc = (i, d) => ({ ...i, ...Engine.evaluate(d.c5, params, d) });
async function scan() {
  const me = ++run, off = store.get('disabled', []);
  ready = false; problem = ''; stocks = []; updated = null; banner();
  if (!token()) {
    listed = Provider.instruments();
    stocks = listed.filter(i => !off.includes(i.symbol)).map(i => ({ ...i, ...Engine.evaluate(Provider.history(i.symbol), params) }));
    ready = true; return route();
  }
  try {
    Live.use(token());
    $('#app').textContent = 'Downloading instrument list…';
    const list = await Live.instruments(store.get('symbols', Live.SYMBOLS).toUpperCase().split(/[\s,]+/).filter(Boolean));
    if (me !== run) return;
    if (!list.length) throw new Error('None of your symbols were found on NSE. Check them in Settings.');
    listed = list;
    for (const [n, i] of list.entries()) {
      if (location.hash !== '#/settings') $('#app').textContent = `Loading live candles: ${n + 1} of ${list.length} (${i.symbol})…`;
      const d = await Live.load(i);
      if (me !== run) return;
      if (d.c5.length) stocks.push(calc(i, d));
    }
    stamp(); ready = true; banner(); route();
  } catch (e) {
    if (me !== run) return;
    problem = e.message; ready = true; banner(); route();
  }
}
/* redraw, but never while the user is filling in a form */
function redraw() {
  if (['#/settings', '#/watch'].includes(location.hash) || /INPUT|SELECT/.test(document.activeElement?.tagName)) return;
  route();
}
function marketOpen() {
  const d = new Date(Date.now() + 330 * 60000), m = d.getUTCHours() * 60 + d.getUTCMinutes(), day = d.getUTCDay();
  return day > 0 && day < 6 && m >= 555 && m < 932;
}
let busy = false, lastCandles = Date.now(), tick = 0;
async function poll() {
  if (!token() || !ready || busy || document.hidden || !marketOpen() || !stocks.length) return;
  busy = true; const me = run;
  try {
    if (Date.now() - lastCandles > 180000) {            // new candles and signals every 3 minutes
      for (const [n, s] of stocks.entries()) { const d = await Live.refresh(s); if (me !== run) return; stocks[n] = calc(s, d); }
      lastCandles = Date.now();
    } else {
      const [page, sym] = location.hash.slice(2).split('/');
      const open = page === 'stock' && stocks.findIndex(s => s.symbol === sym);
      if (page === 'stock' && open >= 0 && ++tick % 3 === 0) { const d = await Live.refresh(stocks[open]); if (me !== run) return; stocks[open] = calc(stocks[open], d); }
      const q = await Live.quotes(stocks); if (me !== run) return;
      for (const s of stocks) if (q.has(s.symbol)) {
        s.price = q.get(s.symbol); s.change = (s.price - s.prevClose) / s.prevClose * 100;
        const c = s.frames['5m'].c, k = c[c.length - 1]; k.c = s.price; k.h = Math.max(k.h, k.c); k.l = Math.min(k.l, k.c);
      }
    }
    stamp(); banner(); redraw();
  } catch (e) { problem = e.message + ' Prices shown are old.'; banner(); }
  finally { busy = false; }
}

function spark(s) {
  const c = s.frames['1D'].c.slice(-30).map(k => k.c), lo = Math.min(...c), span = Math.max(...c) - lo || 1;
  const pts = c.map((v, i) => `${i / (c.length - 1) * 100},${34 - (v - lo) / span * 32}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 36" preserveAspectRatio="none"><polyline fill="none" vector-effect="non-scaling-stroke" stroke="var(--${s.change >= 0 ? 'up' : 'down'})" points="${pts}"/></svg>`;
}
function card(s) {
  return `<a class="card ${s.dir > 0 ? 'bull' : s.dir < 0 ? 'bear' : ''}" href="#/stock/${s.symbol}" data-group="${s.sector}|${s.dir}">
  <div class="row"><b>${s.symbol}</b><span>${f(s.price)} <span class="${cls(s.change)}">${s.change >= 0 ? '+' : ''}${f(s.change)}%</span></span></div>
  <div class="row mute"><span>${s.sector}</span><span class="${cls(s.dir)}">${word(s.dir)} · ${s.score}</span></div>
  ${spark(s)}
  <dl><dt>Setup</dt><dd>${s.setup}</dd>
  <dt>Order Block</dt><dd>${s.ob ? f(s.ob.bottom) + ' – ' + f(s.ob.top) : 'None'}</dd>
  <dt>Support / Resist.</dt><dd>${f(s.support)} / ${f(s.resistance)}</dd>
  <dt>Risk</dt><dd>${s.risk}</dd></dl></a>`;
}
const board = list => list.length
  ? `<div class="board"><svg class="links"></svg><div class="cards">${list.map(card).join('')}</div></div>`
  : '<p class="mute">No stocks match.</p>';
/* lines join neighbouring cards of the same sector and direction */
function drawLinks() {
  const svg = $('.links'); if (!svg) return;
  const box = svg.parentNode.getBoundingClientRect(), prev = {}; let html = '';
  svg.parentNode.querySelectorAll('.card').forEach(el => {
    const r = el.getBoundingClientRect(), g = el.dataset.group;
    const p = [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2];
    if (prev[g] && !g.endsWith('|0'))
      html += `<line x1="${prev[g][0]}" y1="${prev[g][1]}" x2="${p[0]}" y2="${p[1]}" stroke="var(--${g.endsWith('|1') ? 'up' : 'down'})" stroke-opacity=".5" stroke-dasharray="4 4"/>`;
    prev[g] = p;
  });
  svg.innerHTML = html;
}

const matches = s => (s.symbol + ' ' + s.name).toLowerCase().includes(query);
function market() {
  const n = d => stocks.filter(s => s.dir === d).length, b = x => stocks.filter(s => s.setup === x).length;
  const stats = [['Scanned', stocks.length], ['Bullish', n(1), 'up'], ['Bearish', n(-1), 'down'], ['Neutral', n(0)],
    ['Long build-up', b('Long build-up'), 'up'], ['Short build-up', b('Short build-up'), 'down']];
  $('#app').innerHTML = `<div class="stats">${stats.map(x => `<div class="stat ${x[2] || ''}">${x[0]}<b>${x[1]}</b></div>`).join('')}</div>
  <h2>Stocks by sector</h2>${board(stocks.filter(matches).sort((a, b) => a.sector.localeCompare(b.sector) || b.score - a.score))}`;
  drawLinks();
}

const has = (s, pred) => pred(s.frames['1H']);
const recent = (fr, list, test) => list.some(x => test(x) && fr.c.length - x.i <= 30);
function filtersFor(d) {
  const w = d > 0 ? 'Bullish' : 'Bearish';
  return [
    [d > 0 ? 'Long build-up' : 'Short build-up', s => s.setup === (d > 0 ? 'Long build-up' : 'Short build-up')],
    [w + ' BOS', s => has(s, x => recent(x, x.a.events, e => e.dir === d && e.type === 'BOS'))],
    [w + ' CHoCH', s => has(s, x => recent(x, x.a.events, e => e.dir === d && e.type === 'CHoCH'))],
    [w + ' Order Block', s => has(s, x => x.a.obs.some(o => o.dir === d && o.status !== 'invalidated'))],
    [d > 0 ? 'Liquidity sweep' : 'Buy-side sweep', s => has(s, x => recent(x, x.a.sweeps, e => e.dir === d))],
    d > 0 ? ['Strong volume', s => s.volRatio >= 1.2] : ['Weak price structure', s => s.frames['1D'].a.trend < 0]
  ];
}
let picked = new Set(), minScore = 0;
function scanner(d) {
  const fl = filtersFor(d);
  $('#app').innerHTML = `<div class="filters">${fl.map((x, i) => `<label><input type="checkbox" data-i="${i}" ${picked.has(i) ? 'checked' : ''}> ${x[0]}</label>`).join('')}
  <label>Min score <input id="min" type="number" min="0" max="100" value="${minScore}" style="width:72px"></label></div><div id="res"></div>`;
  const show = () => {
    $('#res').innerHTML = board(stocks.filter(s => s.dir === d && s.score >= minScore && matches(s) && [...picked].every(i => fl[i][1](s)))
      .sort((a, b) => b.score - a.score));
    drawLinks();
  };
  $('.filters').oninput = e => {
    if (e.target.id === 'min') minScore = +e.target.value || 0;
    else picked[e.target.checked ? 'add' : 'delete'](+e.target.dataset.i);
    show();
  };
  show();
}

function mtf() {
  $('#app').innerHTML = `<p class="mute">Each timeframe is calculated on its own.</p><div class="table"><table><tr><th>Stock</th>${Object.keys(Engine.TF).reverse().map(t => `<th>${t}</th>`).join('')}<th>Score</th></tr>
  ${stocks.filter(matches).sort((a, b) => b.score - a.score).map(s => `<tr><td><a href="#/stock/${s.symbol}">${s.symbol}</a></td>${Object.keys(Engine.TF).reverse()
    .map(t => { const d = s.frames[t].a.trend; return `<td class="${cls(d)}">${word(d)}</td>`; }).join('')}<td>${s.score}</td></tr>`).join('')}</table></div>`;
}

function drawChart(cv, s, frame) {
  const { c, a } = frame, dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr); g.font = '10px system-ui';
  const count = Math.min(c.length, Math.max(40, Math.floor((W - 60) / 7))), start = c.length - count, view = c.slice(start);
  const t = s.trade;
  let hi = Math.max(...view.map(k => k.h)), lo = Math.min(...view.map(k => k.l));
  const pad = (hi - lo) * 0.08; hi += pad; lo -= pad;
  const pw = W - 56, ph = H - 80, bw = pw / count;
  const x = i => (i - start) * bw + bw / 2, y = v => 8 + (hi - v) / (hi - lo) * ph;
  const C = { up: '#22c55e', down: '#ef4444', mute: '#8b98a9', acc: '#60a5fa', liq: '#fbbf24' };
  const line = (x1, y1, x2, y2, col, dash) => { g.strokeStyle = col; g.setLineDash(dash || []); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); };
  const label = (text, px, py, col) => { g.fillStyle = col; g.fillText(text, px, py); };
  g.save(); g.beginPath(); g.rect(0, 0, pw, H); g.clip();
  a.obs.filter(z => z.status !== 'invalidated').slice(-6).forEach(z => {
    const x0 = Math.max(0, x(z.i)); g.fillStyle = z.dir > 0 ? 'rgba(34,197,94,.16)' : 'rgba(239,68,68,.16)';
    g.fillRect(x0, y(z.top), pw - x0, y(z.bottom) - y(z.top)); label(z.dir > 0 ? 'Bull OB' : 'Bear OB', x0 + 3, y(z.top) + 10, z.dir > 0 ? C.up : C.down);
  });
  const vmax = Math.max(...view.map(k => k.v));
  view.forEach((k, j) => {
    const i = start + j, col = k.c >= k.o ? C.up : C.down;
    line(x(i), y(k.h), x(i), y(k.l), col);
    g.fillStyle = col; g.fillRect(x(i) - bw * .35, y(Math.max(k.o, k.c)), bw * .7, Math.max(1, Math.abs(y(k.o) - y(k.c))));
    g.globalAlpha = .4; const vh = k.v / vmax * 55; g.fillRect(x(i) - bw * .35, H - 4 - vh, bw * .7, vh); g.globalAlpha = 1;
  });
  a.pools.filter(q => !q.taken && q.points.length > 1 && q.price < hi && q.price > lo).forEach(q => {
    line(Math.max(0, x(q.points[0])), y(q.price), pw, y(q.price), C.liq, [2, 3]);
    label(q.type === 'high' ? 'Equal highs' : 'Equal lows', Math.max(2, x(q.points[0])), y(q.price) - 3, C.liq);
  });
  a.events.filter(e => e.i >= start).slice(-8).forEach(e => {
    const col = e.dir > 0 ? C.up : C.down;
    line(Math.max(0, x(e.from)), y(e.level), x(e.i), y(e.level), col, [5, 3]); label(e.type, x(e.i) - 24, y(e.level) - 3, col);
  });
  a.sweeps.filter(e => e.i >= start).slice(-6).forEach(e => label('✕ sweep', x(e.i) - 4, e.dir < 0 ? y(c[e.i].h) - 4 : y(c[e.i].l) + 12, C.liq));
  g.restore();
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; label(f(v), pw + 4, y(v) + 3, C.mute); }
  const levels = [['S', s.support, C.mute], ['R', s.resistance, C.mute]];
  if (t) levels.push(['Entry', t.entry, C.acc], ['SL', t.stop, C.down], ['TGT', t.target, C.up]);
  levels.filter(l => l[1] != null && l[1] < hi && l[1] > lo).forEach(([name, v, col]) => { line(pw * .7, y(v), pw, y(v), col); label(name, pw * .7, y(v) - 3, col); });
}

function detail(sym) {
  const s = stocks.find(x => x.symbol === sym);
  if (!s) { $('#app').innerHTML = '<p>Stock not found or disabled.</p>'; return; }
  const t = s.trade, fr = s.frames[tf], k = fr.c.length - 1, bt = Engine.backtest(fr.c, params);
  $('#app').innerHTML = `<div class="row"><div><h2>${esc(s.name)} (${s.symbol})</h2>
  <span>${f(s.price)} <span class="${cls(s.change)}">${f(s.change)}%</span> · Vol ${f(s.volume, 0)} · OI ${f(s.oi, 0)} · <b class="${cls(s.dir)}">${word(s.dir)}</b> · ${s.setup}</span></div>
  <button id="star">${watch.includes(sym) ? '★ Watching' : '☆ Watch'}</button></div>
  <p class="tabs">${Object.keys(Engine.TF).map(x => `<button data-tf="${x}" class="${x === tf ? 'on' : ''}">${x}</button>`).join(' ')}</p>
  <canvas id="chart"></canvas>
  <p class="mute">EMA20 ${f(Engine.ema(fr.c.map(x => x.c), 20)[k])} · RSI ${f(Engine.rsi(fr.c)[k], 1)} · ATR ${f(fr.a.atr[k])}</p>
  <div class="cols">
  <div class="panel"><b>Score ${s.score}/100 · ${grade(s.score)}</b><p class="mute">A rule-based ranking, not a probability of profit.</p>
  <table>${Object.entries(s.parts).map(([n, p]) => `<tr><td>${n}</td><td>${p.pts}/${p.max}</td></tr>`).join('')}</table></div>
  <div class="panel"><b>Reasons</b><ul>${s.reasons.map(r => `<li>${r}</li>`).join('') || '<li>None</li>'}</ul>
  <b>1H setup</b><p>${t ? `Entry ${f(t.entry)}<br>Stop-loss ${f(t.stop)}<br>Target ${f(t.target)}<br>Risk/reward ${f(t.rr)}` : 'No valid setup.'}</p>
  <p class="mute">Last candle ${when(s.updated)} IST</p></div>
  <div class="panel"><b>Timeframes</b><table>${Object.keys(Engine.TF).reverse().map(x => `<tr><td>${x}</td><td class="${cls(s.frames[x].a.trend)}">${word(s.frames[x].a.trend)}</td></tr>`).join('')}</table>
  <b>Backtest (${tf}, target 2R)</b><p>${bt.trades.length} trades · ${f(bt.winRate, 0)}% wins · ${bt.totalR >= 0 ? '+' : ''}${bt.totalR}R<br><span class="mute">No costs or slippage included.</span></p></div></div>`;
  drawChart($('#chart'), s, fr);
  $('.tabs').onclick = e => { if (e.target.dataset.tf) { tf = e.target.dataset.tf; detail(sym); } };
  $('#star').onclick = () => { watch = watch.includes(sym) ? watch.filter(x => x !== sym) : [...watch, sym]; store.set('watch', watch); detail(sym); };
}

const KINDS = { above: 'Price above', below: 'Price below', ob: 'Price inside 1H Order Block', sweep: 'Recent 1H liquidity sweep', bos: 'Recent 1H BOS', choch: 'Recent 1H CHoCH' };
function triggered(al) {
  const s = stocks.find(x => x.symbol === al.symbol); if (!s) return false;
  const h = s.frames['1H'];
  if (al.kind === 'above') return s.price > al.value;
  if (al.kind === 'below') return s.price < al.value;
  if (al.kind === 'ob') return h.a.obs.some(z => z.status !== 'invalidated' && s.price >= z.bottom && s.price <= z.top);
  if (al.kind === 'sweep') return recent(h, h.a.sweeps, () => true);
  return recent(h, h.a.events, e => e.type.toLowerCase() === al.kind);
}
function watchPage() {
  const signals = stocks.filter(s => watch.includes(s.symbol))
    .flatMap(s => s.frames['1H'].a.events.slice(-3).map(e => ({ s, e, t: s.frames['1H'].c[e.i].t }))).sort((a, b) => b.t - a.t);
  $('#app').innerHTML = `<h2>Watchlist</h2>${board(stocks.filter(s => watch.includes(s.symbol)))}
  <h2>Alerts</h2><p class="mute">Checked at each update while this page is open. No phone notifications.</p>
  <form class="filters" id="add"><select name="symbol">${stocks.map(s => `<option>${s.symbol}</option>`).join('')}</select>
  <select name="kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
  <input name="value" type="number" step="any" placeholder="Price"><button>Add alert</button></form>
  <div class="table"><table>${alerts.map((a, i) => `<tr><td>${esc(a.symbol)}</td><td>${esc(KINDS[a.kind])} ${a.value || ''}</td><td>${triggered(a) ? '<b class="up">Triggered</b>' : '<span class="mute">Waiting</span>'}</td><td><button data-del="${i}">Remove</button></td></tr>`).join('')}</table></div>
  <h2>Previous signals</h2><div class="table"><table>${signals.map(x => `<tr><td>${when(x.t)}</td><td>${x.s.symbol}</td><td class="${cls(x.e.dir)}">${word(x.e.dir)} ${x.e.type}</td></tr>`).join('') || '<tr><td class="mute">Watch a stock to see its signals.</td></tr>'}</table></div>`;
  drawLinks();
  $('#add').onsubmit = e => {
    e.preventDefault(); const d = new FormData(e.target), kind = d.get('kind'), value = parseFloat(d.get('value'));
    if ((kind === 'above' || kind === 'below') && !(value > 0)) return e.target.value.focus();
    alerts.push({ symbol: d.get('symbol'), kind, value: kind === 'above' || kind === 'below' ? value : null }); store.set('alerts', alerts); watchPage();
  };
  $('#app').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { alerts.splice(+b.dataset.del, 1); store.set('alerts', alerts); watchPage(); });
}

function settings() {
  const p = { ...Engine.DEFAULTS, ...params }, off = store.get('disabled', []);
  const fields = [['bodyRatio', 'Minimum body ratio', .05], ['bodyMultiple', 'Body vs median multiple', .1], ['eqTolerance', 'Equal high/low tolerance (x ATR)', .01], ['slBuffer', 'Stop-loss buffer (x ATR)', .05], ['pivot', 'Pivot candles each side', 1]];
  $('#app').innerHTML = `<p class="mute">Saved in this browser only. There are no user accounts on a static site.</p>
  <form id="set"><h2>Strategy</h2>${fields.map(([k, l, st]) => `<p><label>${l}<br><input name="${k}" type="number" min="${st}" step="${st}" value="${p[k]}" required></label></p>`).join('')}
  <p><label><input name="fullRangeOB" type="checkbox" ${p.fullRangeOB ? 'checked' : ''}> Use the whole candle as the Order Block</label></p>
  <h2>Live data (Upstox)</h2>
  <p><label>Analytics Token (read-only)<br><input name="token" type="password" autocomplete="off" style="width:100%;max-width:420px" placeholder="${token() ? 'Saved. Paste to replace' : 'Paste here; leave empty for sample data'}"></label></p>
  <p class="mute">Stays in this browser. Use only on your own device.</p>
  ${token() ? '<p><label><input type="checkbox" name="forget"> Remove saved token</label></p>' : ''}
  <p><label>NSE symbols for live data<br><textarea name="symbols" rows="4" style="width:100%">${esc(store.get('symbols', Live.SYMBOLS))}</textarea></label></p>
  <h2>Stocks to scan (sample mode)</h2><div class="filters">${Provider.instruments().map(i => `<label><input type="checkbox" name="on" value="${i.symbol}" ${off.includes(i.symbol) ? '' : 'checked'}> ${i.symbol}</label>`).join('')}</div>
  <button>Save and rescan</button></form>`;
  $('#set').onsubmit = e => {
    e.preventDefault(); const d = new FormData(e.target), on = d.getAll('on');
    params = {}; fields.forEach(([k]) => params[k] = +d.get(k)); params.pivot = Math.max(1, Math.round(params.pivot)); params.fullRangeOB = d.has('fullRangeOB');
    store.set('params', params); store.set('disabled', Provider.instruments().map(i => i.symbol).filter(x => !on.includes(x)));
    if (d.has('forget')) store.set('token', ''); else if (d.get('token').trim()) store.set('token', d.get('token').trim());
    store.set('symbols', d.get('symbols').trim() || Live.SYMBOLS);
    location.hash = '#/'; scan();
  };
}

function route() {
  const [page, arg] = location.hash.slice(2).split('/');
  if (page !== route.last) { picked = new Set(); minScore = 0; route.last = page; window.scrollTo(0, 0); }
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#/' + (page || '')));
  if (page !== 'settings') {
    if (!ready) { $('#app').textContent = 'Loading…'; return; }
    if (!stocks.length) { $('#app').innerHTML = `<p>${esc(problem || 'No stocks to show.')}</p><p><a href="#/settings"><u>Open Settings</u></a></p>`; return; }
  }
  ({ bullish: () => scanner(1), bearish: () => scanner(-1), mtf, watch: watchPage, settings, stock: () => detail(arg) }[page] || market)();
}
$('#search').oninput = e => { query = e.target.value.trim().toLowerCase(); if (location.hash.startsWith('#/stock') || location.hash === '#/settings' || location.hash === '#/watch') location.hash = '#/'; else route(); };
function clock() {
  const d = new Date(Date.now() + 330 * 60000), m = d.getUTCHours() * 60 + d.getUTCMinutes(), day = d.getUTCDay();
  const fixedHoliday = ['01-26', '08-15', '10-02', '12-25'].includes(d.toISOString().slice(5, 10));
  const open = !fixedHoliday && day > 0 && day < 6 && m >= 555 && m < 930;
  $('#status').textContent = `NSE hours: ${open ? 'open' : 'closed'} (only fixed-date holidays checked) · ${when(d.getTime())} IST`;
}
window.addEventListener('hashchange', route);
window.addEventListener('resize', () => { clearTimeout(route.t); route.t = setTimeout(route, 150); });
clock(); setInterval(clock, 30000);
setTimeout(scan, 30);
setInterval(poll, 5000);
})();
