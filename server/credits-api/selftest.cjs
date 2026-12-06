'use strict';
// Quick checks of the check-in and credit math. Run: node selftest.cjs
const assert = require('assert');
const L = require('./logic.cjs');

const secret = 'x'.repeat(40);
const t0 = Date.UTC(2026, 11, 6, 3, 0, 0); // 10 PM Dec 5 in Tallahassee

// Rotating code: works now and one window back, not two back, and is per bar.
const { code } = L.currentCheckInCode(secret, 'bar-a', t0);
assert.match(code, /^\d{6}$/);
assert.ok(L.verifyCheckInCode(secret, 'bar-a', code, t0));
assert.ok(L.verifyCheckInCode(secret, 'bar-a', code, t0 + L.CODE_PERIOD_SECONDS * 1000));
assert.ok(!L.verifyCheckInCode(secret, 'bar-a', code, t0 + 2 * L.CODE_PERIOD_SECONDS * 1000 + 1000));
assert.ok(!L.verifyCheckInCode(secret, 'bar-b', code, t0) || L.currentCheckInCode(secret, 'bar-b', t0).code === code);
assert.ok(!L.verifyCheckInCode('y'.repeat(40), 'bar-a', code, t0) || L.currentCheckInCode('y'.repeat(40), 'bar-a', t0).code === code);
assert.ok(!L.verifyCheckInCode(secret, 'bar-a', '12345', t0));
assert.ok(!L.verifyCheckInCode(secret, 'bar-a', undefined, t0));

// Nights roll over at 6 AM Tallahassee time.
assert.strictEqual(L.nightKey(new Date(t0)), '2026-12-05');
assert.strictEqual(L.nightKey(new Date(Date.UTC(2026, 11, 6, 10, 59))), '2026-12-05'); // 5:59 AM Dec 6
assert.strictEqual(L.nightKey(new Date(Date.UTC(2026, 11, 6, 11, 1))), '2026-12-06'); // 6:01 AM Dec 6
assert.strictEqual(L.monthKey(new Date(t0)), '2026-12');
assert.strictEqual(L.localHour(new Date(t0)), 22);

// Distance: ~111 m per 0.001 degree of latitude.
const bar = { lat: 30.4383, lng: -84.2807 };
assert.ok(L.locationCheck(bar, { lat: 30.4386, lng: -84.2807, accuracy: 10 }).ok); // ~33 m
assert.ok(!L.locationCheck(bar, { lat: 30.4403, lng: -84.2807, accuracy: 10 }).ok); // ~222 m
assert.ok(L.locationCheck(bar, { lat: 30.4395, lng: -84.2807, accuracy: 40 }).ok); // ~133 m, 40 m slack
assert.ok(!L.locationCheck(bar, { lat: 30.4400, lng: -84.2807, accuracy: 5000 }).ok); // slack is capped at 50 m

// Balances skip expired lots; spending takes the soonest-expiring first.
const lots = [
  { id: 'a', remaining: 2, expiresAtMs: t0 + 1000 },
  { id: 'b', remaining: 3, expiresAtMs: t0 + 500 },
  { id: 'c', remaining: 9, expiresAtMs: t0 - 1 },
];
assert.strictEqual(L.balanceOf(lots, t0), 5);
assert.deepStrictEqual(L.planSpend(lots, 4, t0), [{ id: 'b', take: 3 }, { id: 'a', take: 1 }]);
assert.strictEqual(L.planSpend(lots, 6, t0), null);

console.log('All credit logic checks passed.');
