const assert = require('assert'), E = require('./engine.js'), P = require('./data.js');
const c5 = P.history('ALPHABK');
assert.strictEqual(P.instruments().length, 26);
const h = E.aggregate(c5.slice(0, 75), '1H'); assert.strictEqual(h.length, 7);
assert.strictEqual(E.aggregate(c5.slice(0, 75), '4H').length, 2);
assert.strictEqual(E.aggregate(c5.slice(0, 75), '1D')[0].v, c5.slice(0, 75).reduce((s, k) => s + k.v, 0));
assert.strictEqual(E.buildUp(1, 1), 'Long build-up'); assert.strictEqual(E.buildUp(-1, 1), 'Short build-up');
assert.strictEqual(E.buildUp(1, null), 'N/A');
/* no look-ahead: events found on a truncated series must match the full series */
const full = E.analyze(h.length && c5.slice(0, 3000)), part = E.analyze(c5.slice(0, 2000));
assert.deepStrictEqual(part.events, full.events.filter(e => e.i < 2000));
assert.deepStrictEqual(part.sweeps, full.sweeps.filter(e => e.i < 2000));
const r = E.evaluate(c5); assert(r.score >= 0 && r.score <= 100);
console.log('All tests passed');
