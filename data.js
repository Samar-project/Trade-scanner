/* Data provider. Replace this file to connect another source.
   Everything here is invented sample data: fictional companies, random prices. */
(function (root) {
'use strict';
const LIST = `ALPHABK:Alpha Bank:Banking BRAVOFIN:Bravo Finance:Banking CEDARBK:Cedar Bank:Banking DELTACAP:Delta Capital:Banking EMBERBK:Ember Bank:Banking
FALCONIT:Falcon Infotech:IT GLIDESOFT:Glide Software:IT HELIXTEC:Helix Technologies:IT IONDATA:Ion Data:IT JUNOSYS:Juno Systems:IT
KITEMOT:Kite Motors:Auto LUMENAUT:Lumen Auto:Auto MESAGEAR:Mesa Gears:Auto NOVATYRE:Nova Tyres:Auto
ORCAPHAR:Orca Pharma:Pharma PINELABS:Pine Remedies:Pharma QUARTZBIO:Quartz Bio:Pharma
RIVERPWR:River Power:Energy SOLSTICE:Solstice Energy:Energy TERRAOIL:Terra Oil:Energy
UMBERSTL:Umber Steel:Metals VERTEXAL:Vertex Alloys:Metals WILLOWCEM:Willow Cement:Metals
XENOFOOD:Xeno Foods:FMCG YARROWCO:Yarrow Consumer:FMCG ZEPHYRBV:Zephyr Beverages:FMCG`;

function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

function days(n) {
  const out = []; let t = Date.UTC(2026, 11, 24);
  while (out.length < n) { const w = new Date(t).getUTCDay(); if (w && w !== 6) out.unshift(t); t -= 864e5; }
  return out;
}
const CALENDAR = days(130);

function candles(symbol) {
  const r = rng(hash(symbol)), gauss = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
  let price = 100 + r() * 2400, oi = 1e6 + r() * 5e6, drift = 0, mom = 0;
  const vol = 0.0011 + r() * 0.0011, out = [], tick = x => Math.round(x * 20) / 20;
  for (const day of CALENDAR) {
    if (r() < 0.12) drift = (r() - 0.5) * 0.0005;
    price *= 1 + gauss() * 0.004;
    oi *= 1 + (r() - 0.47) * 0.05;
    for (let i = 0; i < 75; i++) {
      const burst = r() < 0.02 ? 3.5 : 1;
      mom = mom * 0.85 + gauss() * vol * 0.12;
      const o = price, c = o * (1 + drift + mom + gauss() * vol * burst);
      const wick = () => Math.abs(gauss()) * vol * 0.55 * o;
      out.push({ t: day + (555 + i * 5) * 60000, o: tick(o), c: tick(c), h: tick(Math.max(o, c) + wick()), l: tick(Math.min(o, c) - wick()),
        v: Math.round((2000 + r() * 8000) * burst), oi: Math.round(oi) });
      price = c;
    }
  }
  return out;
}

const Provider = {
  name: 'Sample data (fictional)',
  instruments: () => LIST.split(/\n|(?<=:(?:Banking|IT|Auto|Pharma|Energy|Metals|FMCG)) /).filter(Boolean).map(x => {
    const [symbol, name, sector] = x.split(':'); return { symbol, name, sector };
  }),
  history: candles
};
if (typeof module !== 'undefined') module.exports = Provider; else root.Provider = Provider;
})(this);
