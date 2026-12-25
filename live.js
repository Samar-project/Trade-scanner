/* Live data from Upstox (read-only Analytics Token, entered by the user, kept in this browser). */
(function () {
'use strict';
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);   // running through live.py
const API = LOCAL ? '/upstox' : 'https://api.upstox.com';
const FILE = LOCAL ? '/instruments.json.gz' : 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz';
const SYMBOLS = 'RELIANCE TCS HDFCBANK ICICIBANK INFY SBIN BHARTIARTL ITC LT AXISBANK KOTAKBANK HINDUNILVR BAJFINANCE MARUTI SUNPHARMA TATASTEEL HCLTECH WIPRO NTPC ONGC M&M TITAN ASIANPAINT HINDALCO CIPLA';
let token = '', next = 0;
const cache = new Map();

async function get(path) {
  const wait = Math.max(0, next - Date.now()); next = Date.now() + wait + 160;   // stay under rate limits
  await new Promise(r => setTimeout(r, wait));
  let res;
  try { res = await fetch(API + path, { headers: { Accept: 'application/json', Authorization: 'Bearer ' + token }, cache: 'no-store' }); }
  catch { throw new Error(LOCAL ? 'Cannot reach live.py. Is it still running?' : 'The browser could not reach Upstox. It may be blocking calls from web pages; run live.py on a computer instead.'); }
  if (res.status === 401) throw new Error('Upstox rejected the token. Generate a new one and save it in Settings.');
  if (!res.ok) throw new Error('Upstox returned error ' + res.status + '.');
  return (await res.json()).data;
}
const parse = rows => rows.map(r => ({ t: Date.parse(r[0].slice(0, 19) + 'Z'), o: r[1], h: r[2], l: r[3], c: r[4], v: r[5], oi: r[6] || null })).sort((a, b) => a.t - b.t);
const merge = (...lists) => [...new Map(lists.flat().map(k => [k.t, k])).values()].sort((a, b) => a.t - b.t);
const date = back => new Date(Date.now() + 330 * 60000 - back * 864e5).toISOString().slice(0, 10);
const enc = encodeURIComponent;
const history = async (key, unit, n, from, to) => parse((await get(`/v3/historical-candle/${enc(key)}/${unit}/${n}/${date(to)}/${date(from)}`)).candles);
const intraday = async (key, unit, n) => parse((await get(`/v3/historical-candle/intraday/${enc(key)}/${unit}/${n}`)).candles);

async function instruments(symbols) {
  let res;
  try { res = await fetch(FILE); } catch { throw new Error('The browser could not download the Upstox instrument list. Run live.py on a computer instead.'); }
  if (!res.ok) throw new Error('Instrument list error ' + res.status);
  let buf = await res.arrayBuffer();
  if (new Uint8Array(buf)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const all = JSON.parse(new TextDecoder().decode(buf)), eq = new Map(), fut = new Map();
  for (const x of all) {
    if (x.segment === 'NSE_EQ') eq.set(x.trading_symbol, x);
    else if (x.segment === 'NSE_FO' && x.instrument_type === 'FUT' && +new Date(x.expiry) >= Date.now() - 864e5) {
      const old = fut.get(x.underlying_symbol);
      if (!old || +new Date(x.expiry) < +new Date(old.expiry)) fut.set(x.underlying_symbol, x);   // nearest expiry
    }
  }
  return symbols.filter(s => eq.has(s)).map(s => ({ symbol: s, name: eq.get(s).name, sector: fut.has(s) ? 'NSE F&O' : 'NSE Cash',
    key: eq.get(s).instrument_key, futKey: fut.get(s)?.instrument_key }));
}

async function load(i) {
  const [a, b, c, today, daily] = [await history(i.key, 'minutes', 5, 84, 57), await history(i.key, 'minutes', 5, 56, 29), await history(i.key, 'minutes', 5, 28, 0),
    await intraday(i.key, 'minutes', 5), await history(i.key, 'days', 1, 365, 0)];
  const d = { c5: merge(a, b, c, today).map(k => ({ ...k, oi: null })), daily: daily.map(k => ({ ...k, oi: null })), fut: [] };
  if (i.futKey) d.fut = merge(await history(i.futKey, 'days', 1, 20, 0), await intraday(i.futKey, 'days', 1));
  cache.set(i.symbol, d);
  return d;
}
/* newest candles for one stock */
async function refresh(i) {
  const d = cache.get(i.symbol);
  d.c5 = merge(d.c5, (await intraday(i.key, 'minutes', 5)).map(k => ({ ...k, oi: null })));
  if (i.futKey) d.fut = merge(d.fut, await intraday(i.futKey, 'days', 1));
  return d;
}
/* one request returns the last price of every stock */
async function quotes(list) {
  const data = await get('/v3/market-quote/ltp?instrument_key=' + enc(list.map(i => i.key).join(',')));
  const byKey = new Map(Object.values(data).map(q => [q.instrument_token, q.last_price]));
  return new Map(list.filter(i => byKey.has(i.key)).map(i => [i.symbol, byKey.get(i.key)]));
}
window.Live = { SYMBOLS, use: t => { token = t; }, instruments, load, refresh, quotes, data: s => cache.get(s) };
})();
