'use strict';
const assert = require('assert');
const { DURATION_MS, DURATION_MS_DOUBLE, getTimeRemaining, formatCountdown, getUrgencyLevel } = require('../js/timer.js');

// Constants
assert.strictEqual(DURATION_MS, 105 * 60 * 1000);
assert.strictEqual(DURATION_MS_DOUBLE, 210 * 60 * 1000);

// getTimeRemaining — arrivée à l'instant (sans durationMs = default 1h45)
{
  const now = Date.now();
  const remaining = getTimeRemaining(now);
  assert.ok(remaining >= DURATION_MS - 10 && remaining <= DURATION_MS, 'should be ~DURATION_MS');
}

// getTimeRemaining — arrivée à l'instant avec durationMs explicite
{
  const now = Date.now();
  const remaining = getTimeRemaining(now, DURATION_MS_DOUBLE);
  assert.ok(remaining >= DURATION_MS_DOUBLE - 10 && remaining <= DURATION_MS_DOUBLE, 'should be ~DURATION_MS_DOUBLE');
}

// getTimeRemaining — arrivée il y a 30 minutes (simple)
{
  const checkin = Date.now() - 30 * 60 * 1000;
  const remaining = getTimeRemaining(checkin);
  const expected = 75 * 60 * 1000;
  assert.ok(Math.abs(remaining - expected) < 100, 'should be ~75 minutes remaining');
}

// getTimeRemaining — double créneau, arrivée il y a 30 minutes
{
  const checkin = Date.now() - 30 * 60 * 1000;
  const remaining = getTimeRemaining(checkin, DURATION_MS_DOUBLE);
  const expected = 180 * 60 * 1000;
  assert.ok(Math.abs(remaining - expected) < 100, 'should be ~180 minutes remaining');
}

// getTimeRemaining — temps écoulé → retourne 0 (pas négatif)
{
  const checkin = Date.now() - 200 * 60 * 1000;
  assert.strictEqual(getTimeRemaining(checkin), 0);
}

// formatCountdown
assert.strictEqual(formatCountdown(105 * 60 * 1000), '1h45');
assert.strictEqual(formatCountdown(75 * 60 * 1000),  '1h15');
assert.strictEqual(formatCountdown(60 * 60 * 1000),  '1h00');
assert.strictEqual(formatCountdown(59 * 60 * 1000 + 30 * 1000), '1h00');
assert.strictEqual(formatCountdown(45 * 60 * 1000),  '45 min');
assert.strictEqual(formatCountdown(90 * 1000),        '2 min');
assert.strictEqual(formatCountdown(61 * 1000),        '2 min');
assert.strictEqual(formatCountdown(60 * 1000),        '1 min');
assert.strictEqual(formatCountdown(5 * 1000),         '5 s');
assert.strictEqual(formatCountdown(0),                'fini');
assert.strictEqual(formatCountdown(210 * 60 * 1000), '3h30');

// getUrgencyLevel
assert.strictEqual(getUrgencyLevel(0),                      'expired');
assert.strictEqual(getUrgencyLevel(5 * 60 * 1000),          'critical');
assert.strictEqual(getUrgencyLevel(14 * 60 * 1000 + 59000), 'critical');
assert.strictEqual(getUrgencyLevel(15 * 60 * 1000),         'warning');
assert.strictEqual(getUrgencyLevel(29 * 60 * 1000),         'warning');
assert.strictEqual(getUrgencyLevel(30 * 60 * 1000),         'ok');

console.log('✓ timer.js — tous les tests passent');
