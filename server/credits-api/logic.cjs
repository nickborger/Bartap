'use strict';
/**
 * Pure helpers for the Bar Tap credits API (no Firebase here, so they can be tested alone).
 */
const crypto = require('crypto');

const TIME_ZONE = 'America/New_York';
/** A "night" runs from 6 AM to 6 AM, so a 1 AM check-in counts for the night before. */
const NIGHT_ROLLOVER_HOURS = 6;
/** The check-in code on the bar's screen changes this often. */
const CODE_PERIOD_SECONDS = 180;
/** Check-in radius around the bar, in meters. */
const CHECKIN_RADIUS_M = 100;
/** We give a little slack for GPS error, up to this many meters. */
const MAX_ACCURACY_SLACK_M = 50;
/** Locations less precise than this are refused (ask the user to try again outside / with Wi-Fi on). */
const MAX_ACCURACY_M = 250;
const MAX_BARS_PER_NIGHT = 3;
const REDEEM_CODE_TTL_MS = 5 * 60 * 1000;
const CREDIT_LIFETIME_MS = 365 * 24 * 60 * 60 * 1000;
const REWARD_TYPES = ['entry', 'ticket', 'food', 'apparel', 'other', 'drink'];

function localParts(date) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = {};
  for (const p of fmt.formatToParts(date)) parts[p.type] = p.value;
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: Number(parts.hour) % 24,
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday),
  };
}

/** "2026-12-05" for anything from 6 AM Dec 5 to 5:59 AM Dec 6 (Tallahassee time). */
function nightKey(date = new Date()) {
  const p = localParts(new Date(date.getTime() - NIGHT_ROLLOVER_HOURS * 3600 * 1000));
  return `${p.year}-${p.month}-${p.day}`;
}

/** "2026-12" (Tallahassee time), for monthly budgets and caps. */
function monthKey(date = new Date()) {
  const p = localParts(date);
  return `${p.year}-${p.month}`;
}

function localHour(date = new Date()) {
  return localParts(date).hour;
}

/** Distance in meters between two points (haversine). */
function distanceMeters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Is the phone close enough? Returns { ok, distance }. */
function locationCheck(bar, phone) {
  const distance = distanceMeters(bar, phone);
  const slack = Math.min(Math.max(phone.accuracy || 0, 0), MAX_ACCURACY_SLACK_M);
  return { ok: distance - slack <= CHECKIN_RADIUS_M, distance: Math.round(distance) };
}

/** Each bar gets its own secret, worked out from the server's master secret. Never leaves the server. */
function barSecret(masterSecret, barId) {
  return crypto.createHmac('sha256', masterSecret).update(`checkin:${barId}`).digest();
}

/** The 6-digit check-in code for a time window (like an authenticator app). */
function checkInCode(masterSecret, barId, windowIndex) {
  const mac = crypto.createHmac('sha256', barSecret(masterSecret, barId)).update(String(windowIndex)).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const num = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(num % 1000000).padStart(6, '0');
}

function windowIndex(nowMs = Date.now()) {
  return Math.floor(nowMs / 1000 / CODE_PERIOD_SECONDS);
}

/** The code now and when it changes. */
function currentCheckInCode(masterSecret, barId, nowMs = Date.now()) {
  const w = windowIndex(nowMs);
  const changesAt = (w + 1) * CODE_PERIOD_SECONDS * 1000;
  return { code: checkInCode(masterSecret, barId, w), changesInSeconds: Math.ceil((changesAt - nowMs) / 1000) };
}

/** Accepts this window's code or the one just before it (so a code that just changed still works). */
function verifyCheckInCode(masterSecret, barId, code, nowMs = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return false;
  const w = windowIndex(nowMs);
  for (const i of [w, w - 1]) {
    const expected = Buffer.from(checkInCode(masterSecret, barId, i));
    if (crypto.timingSafeEqual(expected, Buffer.from(code))) return true;
  }
  return false;
}

function randomRedeemCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

/**
 * Balance from credit lots: only unexpired lots with credits left count.
 * lots: [{ remaining, expiresAtMs }]
 */
function balanceOf(lots, nowMs = Date.now()) {
  return lots.reduce((sum, l) => (l.expiresAtMs > nowMs && l.remaining > 0 ? sum + l.remaining : sum), 0);
}

/**
 * Which lots to take credits from: the ones that expire first.
 * Returns [{ id, take }] or null when there aren't enough credits.
 */
function planSpend(lots, cost, nowMs = Date.now()) {
  const usable = lots
    .filter((l) => l.expiresAtMs > nowMs && l.remaining > 0)
    .sort((a, b) => a.expiresAtMs - b.expiresAtMs);
  let left = cost;
  const plan = [];
  for (const l of usable) {
    if (left <= 0) break;
    const take = Math.min(l.remaining, left);
    plan.push({ id: l.id, take });
    left -= take;
  }
  return left > 0 ? null : plan;
}

module.exports = {
  TIME_ZONE,
  CODE_PERIOD_SECONDS,
  CHECKIN_RADIUS_M,
  MAX_ACCURACY_M,
  MAX_BARS_PER_NIGHT,
  REDEEM_CODE_TTL_MS,
  CREDIT_LIFETIME_MS,
  REWARD_TYPES,
  nightKey,
  monthKey,
  localHour,
  distanceMeters,
  locationCheck,
  currentCheckInCode,
  verifyCheckInCode,
  randomRedeemCode,
  balanceOf,
  planSpend,
};
