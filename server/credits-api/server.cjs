'use strict';
/**
 * Bar Tap credits API
 * -------------------
 * The trusted part of check-ins and credits. It runs on the Oracle VM (systemd service
 * "bartap-api", see deploy/setup-credits-api.sh) and Caddy sends https://<site>/api/* here.
 *
 * Why a server: Firestore rules alone can't check a phone's distance to a bar, a rotating
 * code made from a secret, or spend credits safely. So the app can only READ these
 * collections; every write goes through this API using the Firebase Admin SDK.
 *
 * Settings come from /etc/bartap-api/api.env:
 *   PORT=8790
 *   GOOGLE_APPLICATION_CREDENTIALS=/etc/bartap-api/service-account.json
 *   CHECKIN_MASTER_SECRET=<long random text>   (makes every bar's rotating code)
 *   PUBLIC_URL=https://bartap.duckdns.org
 */
const express = require('express');
const QRCode = require('qrcode');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const L = require('./logic.cjs');

const PORT = Number(process.env.PORT || 8790);
const MASTER = process.env.CHECKIN_MASTER_SECRET || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://bartap.duckdns.org').replace(/\/+$/, '');
if (MASTER.length < 32) {
  console.error('CHECKIN_MASTER_SECRET is missing or too short (needs 32+ characters). Run deploy/setup-credits-api.sh.');
  process.exit(1);
}

initializeApp({ credential: applicationDefault() });
const db = getFirestore();
const auth = getAuth();

const BAR_CREDITS_PER_CHECKIN = 1;

// ---------------------------------------------------------------- helpers
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};
const idOk = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

let featureCache = { at: 0, value: null };
async function getFeatures() {
  if (featureCache.value && Date.now() - featureCache.at < 10000) return featureCache.value;
  const snap = await db.doc('config/features').get();
  const d = snap.exists ? snap.data() : {};
  const value = {
    checkIns: d.checkIns === true,
    barCredits: d.barCredits === true,
    barTapCredits: d.barTapCredits === true,
    drinkRewards: d.drinkRewards === true,
  };
  featureCache = { at: Date.now(), value };
  return value;
}

async function getBarTapConfig() {
  const snap = await db.doc('config/barTapCredits').get();
  const d = snap.exists ? snap.data() : {};
  const clampInt = (v, lo, hi, dflt) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : dflt);
  return {
    budgetCents: Math.round(Math.max(0, num(d.monthlyBudgetDollars) || 0) * 100),
    perUserMonthlyCap: clampInt(d.perUserMonthlyCap, 0, 100000, 0),
    creditsPerCheckIn: clampInt(d.creditsPerCheckIn, 0, 100, 1),
  };
}

async function isSuspended(uid) {
  return (await db.doc(`creditSuspensions/${uid}`).get()).exists;
}

async function getProfile(uid) {
  const snap = await db.doc(`users/${uid}`).get();
  return snap.exists ? snap.data() : {};
}
async function requireOwnerOrAdmin(uid, barId) {
  const p = await getProfile(uid);
  const role = p.role || 'user';
  if (role === 'admin') return { role };
  if (role === 'owner' && Array.isArray(p.ownedBarIds) && p.ownedBarIds.includes(barId)) return { role };
  fail(403, 'Only this bar’s owner or staff account can do that.');
}
async function requireAdmin(uid) {
  const p = await getProfile(uid);
  if (p.role !== 'admin') fail(403, 'Admins only.');
}

const lotFromSnap = (s) => {
  const d = s.data();
  return {
    id: s.id,
    ref: s.ref,
    kind: d.kind,
    barId: d.barId || null,
    remaining: Number(d.remaining) || 0,
    expiresAtMs: d.expiresAt && d.expiresAt.toMillis ? d.expiresAt.toMillis() : 0,
  };
};
const lotsFor = (lots, currency, barId) =>
  lots.filter((l) => (currency === 'bartap' ? l.kind === 'bartap' : l.kind === 'bar' && l.barId === barId));

const budgetPaused = (cfg, monthData) => cfg.budgetCents <= 0 || (Number(monthData.spentCents) || 0) >= cfg.budgetCents;

// ---------------------------------------------------------------- check-in
async function checkIn(uid, body) {
  const { barId, code } = body || {};
  const lat = num(body && body.lat);
  const lng = num(body && body.lng);
  const accuracy = num(body && body.accuracy);
  if (!idOk(barId)) fail(400, 'Missing bar.');
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail(400, 'Your location is needed to check in.');
  const features = await getFeatures();
  if (!features.checkIns) fail(403, 'Check-ins are turned off right now.');
  if (await isSuspended(uid)) fail(403, 'Check-ins and credits are paused on this account. Contact Bar Tap support.');

  const barSnap = await db.doc(`bars/${barId}`).get();
  if (!barSnap.exists || barSnap.data().isActive === false) fail(404, 'That bar isn’t on Bar Tap right now.');
  const bar = barSnap.data();
  const c = bar.coordinates;
  if (!c || num(c.lat) === null || num(c.lng) === null) fail(409, 'This bar doesn’t have a map position yet, so check-ins can’t be verified. Ask Bar Tap to add it.');
  if (accuracy !== null && accuracy > L.MAX_ACCURACY_M) {
    fail(400, `Your phone’s location is too rough right now (about ${Math.round(accuracy)} m). Turn on Wi-Fi and Precise Location, then try again.`);
  }
  const loc = L.locationCheck({ lat: c.lat, lng: c.lng }, { lat, lng, accuracy: accuracy || 0 });
  if (!loc.ok) fail(403, `You need to be at ${bar.name} to check in. Your phone says you’re about ${loc.distance} m away.`);
  if (!L.verifyCheckInCode(MASTER, barId, String(code || '').trim())) {
    fail(403, 'That code is wrong or has changed. Scan the QR code on the bar’s screen again, or type the 6 numbers shown now.');
  }

  const now = new Date();
  const night = L.nightKey(now);
  const month = L.monthKey(now);
  const hour = String(L.localHour(now));
  const btCfg = features.barTapCredits ? await getBarTapConfig() : null;

  const checkInRef = db.doc(`checkIns/${barId}_${uid}_${night}`);
  const userNightRef = db.doc(`userNights/${uid}_${night}`);
  const visitorRef = db.doc(`barVisitors/${barId}_${uid}`);
  const statsRef = db.doc(`checkInStats/${barId}/days/${night}`);
  const monthRef = db.doc(`barTapMonths/${month}`);

  return db.runTransaction(async (t) => {
    const [ci, un, vis, mon] = await Promise.all([
      t.get(checkInRef),
      t.get(userNightRef),
      t.get(visitorRef),
      btCfg ? t.get(monthRef) : Promise.resolve(null),
    ]);
    if (ci.exists) fail(409, `You already checked in at ${bar.name} tonight. You can check in again tomorrow night.`);
    const count = un.exists ? Number(un.data().count) || 0 : 0;
    if (count >= L.MAX_BARS_PER_NIGHT) fail(429, `You’ve checked in at ${L.MAX_BARS_PER_NIGHT} bars tonight, which is the most per night.`);
    const isNew = !vis.exists;

    const earned = { bar: 0, bartap: 0 };
    const lotIds = [];
    const expiresAt = Timestamp.fromMillis(now.getTime() + L.CREDIT_LIFETIME_MS);
    const addLot = (kind, amount) => {
      const lotRef = db.collection('creditLots').doc();
      lotIds.push(lotRef.id);
      t.set(lotRef, {
        uid,
        kind,
        barId: kind === 'bar' ? barId : null,
        barName: bar.name,
        amount,
        remaining: amount,
        source: 'check-in',
        checkInId: checkInRef.id,
        earnedAt: Timestamp.fromDate(now),
        expiresAt,
      });
      t.set(db.collection('creditHistory').doc(), {
        uid,
        kind,
        barId,
        barName: bar.name,
        amount,
        reason: 'check-in',
        note: kind === 'bar' ? `Checked in at ${bar.name}` : `Bar Tap credit for checking in at ${bar.name}`,
        at: Timestamp.fromDate(now),
        expiresAt,
      });
      earned[kind] += amount;
    };
    if (features.barCredits) addLot('bar', BAR_CREDITS_PER_CHECKIN);
    let barTapPaused = false;
    if (btCfg && btCfg.creditsPerCheckIn > 0) {
      if (budgetPaused(btCfg, mon && mon.exists ? mon.data() : {})) barTapPaused = true;
      else addLot('bartap', btCfg.creditsPerCheckIn);
    }

    t.set(checkInRef, {
      barId,
      barName: bar.name,
      uid,
      night,
      at: Timestamp.fromDate(now),
      distanceM: loc.distance,
      accuracyM: accuracy === null ? null : Math.round(accuracy),
      isNew,
      lotIds,
      voided: false,
    });
    t.set(userNightRef, { uid, night, count: count + 1, barIds: FieldValue.arrayUnion(barId) }, { merge: true });
    t.set(
      visitorRef,
      isNew
        ? { barId, uid, firstNight: night, lastNight: night, visits: 1 }
        : { lastNight: night, visits: FieldValue.increment(1) },
      { merge: true },
    );
    t.set(
      statsRef,
      {
        barId,
        night,
        checkIns: FieldValue.increment(1),
        newVisitors: FieldValue.increment(isNew ? 1 : 0),
        returningVisitors: FieldValue.increment(isNew ? 0 : 1),
        hours: { [hour]: FieldValue.increment(1) },
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return { ok: true, barName: bar.name, night, earned, barTapPaused, checkInsLeftTonight: L.MAX_BARS_PER_NIGHT - count - 1 };
  });
}

// ---------------------------------------------------------------- redemptions
async function startRedemption(uid, body) {
  const rewardId = body && body.rewardId;
  if (!idOk(rewardId)) fail(400, 'Missing reward.');
  const rSnap = await db.doc(`rewards/${rewardId}`).get();
  if (!rSnap.exists) fail(404, 'That reward is gone.');
  const reward = rSnap.data();
  if (reward.active === false) fail(409, 'That reward is turned off right now.');
  const currency = reward.currency === 'bartap' ? 'bartap' : 'bar';
  const cost = Number(reward.cost);
  if (!Number.isInteger(cost) || cost < 1) fail(409, 'That reward isn’t set up right.');
  if (!L.REWARD_TYPES.includes(reward.type)) fail(409, 'That reward isn’t set up right.');
  const features = await getFeatures();
  if (currency === 'bar' && !features.barCredits) fail(403, 'Bar credit rewards are paused right now. Your credits are safe.');
  if (currency === 'bartap' && !features.barTapCredits) fail(403, 'Bar Tap credit rewards are paused right now. Your credits are safe.');
  if (reward.type === 'drink' && !features.drinkRewards) fail(403, 'Drink rewards aren’t available yet.');
  if (await isSuspended(uid)) fail(403, 'Check-ins and credits are paused on this account. Contact Bar Tap support.');
  const barSnap = await db.doc(`bars/${reward.barId}`).get();
  if (!barSnap.exists || barSnap.data().isActive === false) fail(404, 'That bar isn’t on Bar Tap right now.');

  const lots = (await db.collection('creditLots').where('uid', '==', uid).get()).docs.map(lotFromSnap);
  const have = L.balanceOf(lotsFor(lots, currency, reward.barId));
  if (have < cost) fail(409, `You need ${cost} credits for this reward and have ${have}.`);

  if (currency === 'bartap') {
    const cfg = await getBarTapConfig();
    const month = L.monthKey();
    const [mon, um] = await Promise.all([db.doc(`barTapMonths/${month}`).get(), db.doc(`barTapUserMonths/${uid}_${month}`).get()]);
    const spent = mon.exists ? Number(mon.data().spentCents) || 0 : 0;
    if (budgetPaused(cfg, mon.exists ? mon.data() : {}) || spent + (Number(reward.valueCents) || 0) > cfg.budgetCents) {
      fail(409, 'Bar Tap credit rewards are paused for the rest of this month. Your credits are safe and stay until they expire.');
    }
    const used = um.exists ? Number(um.data().credits) || 0 : 0;
    if (cfg.perUserMonthlyCap > 0 && used + cost > cfg.perUserMonthlyCap) {
      fail(409, `You can use up to ${cfg.perUserMonthlyCap} Bar Tap credits a month, and you’ve used ${used}.`);
    }
  }

  // Only one live code per person: cancel any older one.
  const pending = await db.collection('redemptions').where('uid', '==', uid).where('status', '==', 'pending').get();
  if (!pending.empty) {
    const batch = db.batch();
    pending.docs.forEach((d) => {
      batch.update(d.ref, { status: 'cancelled', endedAt: FieldValue.serverTimestamp() });
      batch.delete(db.doc(`redemptionCodes/${d.data().barId}_${d.data().code}`));
    });
    await batch.commit();
  }

  const now = Date.now();
  const expiresAt = Timestamp.fromMillis(now + L.REDEEM_CODE_TTL_MS);
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = L.randomRedeemCode();
    const codeRef = db.doc(`redemptionCodes/${reward.barId}_${code}`);
    const redRef = db.collection('redemptions').doc();
    const made = await db.runTransaction(async (t) => {
      const existing = await t.get(codeRef);
      if (existing.exists && existing.data().expiresAt.toMillis() > now) return false;
      t.set(codeRef, { redemptionId: redRef.id, barId: reward.barId, expiresAt });
      t.set(redRef, {
        uid,
        barId: reward.barId,
        barName: barSnap.data().name,
        rewardId,
        rewardName: String(reward.name || 'Reward'),
        type: reward.type,
        currency,
        cost,
        valueCents: currency === 'bartap' ? Number(reward.valueCents) || 0 : 0,
        code,
        status: 'pending',
        createdAt: Timestamp.fromMillis(now),
        expiresAt,
      });
      return true;
    });
    if (made) return { ok: true, redemptionId: redRef.id, code, expiresAtMs: expiresAt.toMillis() };
  }
  fail(503, 'Couldn’t make a code. Try again.');
}

async function cancelRedemption(uid, body) {
  const id = body && body.redemptionId;
  if (!idOk(id)) fail(400, 'Missing code.');
  const ref = db.doc(`redemptions/${id}`);
  await db.runTransaction(async (t) => {
    const s = await t.get(ref);
    if (!s.exists || s.data().uid !== uid) fail(404, 'Code not found.');
    if (s.data().status !== 'pending') return;
    t.update(ref, { status: 'cancelled', endedAt: FieldValue.serverTimestamp() });
    t.delete(db.doc(`redemptionCodes/${s.data().barId}_${s.data().code}`));
  });
  return { ok: true };
}

async function confirmRedemption(staffUid, body) {
  const barId = body && body.barId;
  const code = String((body && body.code) || '').replace(/\s/g, '');
  if (!idOk(barId)) fail(400, 'Missing bar.');
  if (!/^\d{6}$/.test(code)) fail(400, 'Type the 6 numbers from the guest’s screen.');
  await requireOwnerOrAdmin(staffUid, barId);
  const features = await getFeatures();
  const codeRef = db.doc(`redemptionCodes/${barId}_${code}`);
  const now = new Date();
  const month = L.monthKey(now);
  const night = L.nightKey(now);
  const btCfg = await getBarTapConfig();

  return db.runTransaction(async (t) => {
    const codeSnap = await t.get(codeRef);
    if (!codeSnap.exists) fail(404, 'No reward with that code at this bar. Check the numbers, or ask the guest to make a new code.');
    const redRef = db.doc(`redemptions/${codeSnap.data().redemptionId}`);
    const red = await t.get(redRef);
    if (!red.exists) fail(404, 'No reward with that code at this bar.');
    const r = red.data();
    if (r.barId !== barId) fail(404, 'No reward with that code at this bar.');
    if (r.status !== 'pending') fail(409, r.status === 'used' ? 'That code was already used.' : 'That code was cancelled.');
    if (r.expiresAt.toMillis() <= now.getTime()) fail(410, 'That code expired. Ask the guest to make a new one in the app.');
    if (r.currency === 'bar' && !features.barCredits) fail(403, 'Bar credit rewards are paused right now.');
    if (r.currency === 'bartap' && !features.barTapCredits) fail(403, 'Bar Tap credit rewards are paused right now.');
    if (r.type === 'drink' && !features.drinkRewards) fail(403, 'Drink rewards aren’t available yet.');

    const lotsSnap = await t.get(db.collection('creditLots').where('uid', '==', r.uid));
    const lots = lotsSnap.docs.map(lotFromSnap);
    let monRef = null;
    let umRef = null;
    if (r.currency === 'bartap') {
      monRef = db.doc(`barTapMonths/${month}`);
      umRef = db.doc(`barTapUserMonths/${r.uid}_${month}`);
      const [mon, um] = await Promise.all([t.get(monRef), t.get(umRef)]);
      const spent = mon.exists ? Number(mon.data().spentCents) || 0 : 0;
      if (budgetPaused(btCfg, mon.exists ? mon.data() : {}) || spent + r.valueCents > btCfg.budgetCents) {
        fail(409, 'Bar Tap credit rewards are paused for the rest of this month (budget used up).');
      }
      const used = um.exists ? Number(um.data().credits) || 0 : 0;
      if (btCfg.perUserMonthlyCap > 0 && used + r.cost > btCfg.perUserMonthlyCap) fail(409, 'The guest reached the monthly Bar Tap credit limit.');
    }
    const plan = L.planSpend(lotsFor(lots, r.currency, r.barId), r.cost, now.getTime());
    if (!plan) fail(409, 'The guest doesn’t have enough credits for this reward anymore.');

    // ---- writes
    const byId = new Map(lots.map((l) => [l.id, l]));
    for (const p of plan) t.update(byId.get(p.id).ref, { remaining: byId.get(p.id).remaining - p.take });
    t.set(db.collection('creditHistory').doc(), {
      uid: r.uid,
      kind: r.currency,
      barId: r.barId,
      barName: r.barName,
      amount: -r.cost,
      reason: 'redeem',
      note: `Used for ${r.rewardName} at ${r.barName}`,
      at: Timestamp.fromDate(now),
    });
    t.update(redRef, { status: 'used', usedAt: Timestamp.fromDate(now), month, confirmedBy: staffUid });
    t.delete(codeRef);
    t.set(
      db.doc(`checkInStats/${barId}/days/${night}`),
      {
        barId,
        night,
        redemptions: FieldValue.increment(1),
        redemptionsByType: { [r.type]: FieldValue.increment(1) },
        barTapRedemptions: FieldValue.increment(r.currency === 'bartap' ? 1 : 0),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    if (r.currency === 'bartap') {
      t.set(monRef, { month, spentCents: FieldValue.increment(r.valueCents), redemptions: FieldValue.increment(1), budgetCents: btCfg.budgetCents }, { merge: true });
      t.set(umRef, { uid: r.uid, month, credits: FieldValue.increment(r.cost) }, { merge: true });
      t.set(
        db.doc(`barTapPayouts/${month}_${barId}`),
        {
          month,
          barId,
          barName: r.barName,
          redemptions: FieldValue.increment(1),
          credits: FieldValue.increment(r.cost),
          owedCents: FieldValue.increment(r.valueCents),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }
    return { ok: true, rewardName: r.rewardName, type: r.type, cost: r.cost, currency: r.currency, needsIdCheck: r.type === 'drink' };
  }).then(async (res) => {
    if (res.currency === 'bartap') {
      // Tell the app (config/barTapStatus is readable by everyone) whether the month's budget is used up.
      const mon = await db.doc(`barTapMonths/${month}`).get();
      await db.doc('config/barTapStatus').set({ month, paused: budgetPaused(btCfg, mon.data() || {}), updatedAt: FieldValue.serverTimestamp() });
    }
    return res;
  });
}

// ---------------------------------------------------------------- owner code screen
async function ownerCheckInCode(uid, barId) {
  if (!idOk(barId)) fail(400, 'Missing bar.');
  await requireOwnerOrAdmin(uid, barId);
  const features = await getFeatures();
  const { code, changesInSeconds } = L.currentCheckInCode(MASTER, barId);
  const url = `${PUBLIC_URL}/?checkin=${encodeURIComponent(barId)}&code=${code}`;
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
  return { ok: true, code, url, svg, changesInSeconds, periodSeconds: L.CODE_PERIOD_SECONDS, checkInsOn: features.checkIns };
}

// ---------------------------------------------------------------- admin tools
async function voidCheckIn(adminUid, body) {
  await requireAdmin(adminUid);
  const id = body && body.checkInId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,300}$/.test(id)) fail(400, 'Missing check-in.');
  const ref = db.doc(`checkIns/${id}`);
  return db.runTransaction(async (t) => {
    const s = await t.get(ref);
    if (!s.exists) fail(404, 'Check-in not found.');
    const c = s.data();
    if (c.voided) return { ok: true, removed: 0 };
    const lotSnaps = await Promise.all((c.lotIds || []).map((lid) => t.get(db.doc(`creditLots/${lid}`))));
    let removed = 0;
    for (const ls of lotSnaps) {
      if (!ls.exists) continue;
      const left = Number(ls.data().remaining) || 0;
      removed += left;
      t.update(ls.ref, { remaining: 0, voided: true });
      if (left > 0) {
        t.set(db.collection('creditHistory').doc(), {
          uid: c.uid,
          kind: ls.data().kind,
          barId: c.barId,
          barName: c.barName || '',
          amount: -left,
          reason: 'removed',
          note: 'Removed by Bar Tap (check-in didn’t follow the rules)',
          at: FieldValue.serverTimestamp(),
        });
      }
    }
    t.update(ref, { voided: true, voidedBy: adminUid, voidedAt: FieldValue.serverTimestamp() });
    return { ok: true, removed };
  });
}

async function setSuspended(adminUid, body) {
  await requireAdmin(adminUid);
  const uid = body && body.uid;
  if (!idOk(uid)) fail(400, 'Missing account.');
  const ref = db.doc(`creditSuspensions/${uid}`);
  if (body.suspended) await ref.set({ uid, by: adminUid, at: FieldValue.serverTimestamp() });
  else await ref.delete();
  return { ok: true, suspended: !!body.suspended };
}

// ---------------------------------------------------------------- web server
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use(express.json({ limit: '8kb' }));

const hits = new Map();
function rateLimit(key, max = 40) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + 60000 });
    return;
  }
  h.count += 1;
  if (h.count > max) fail(429, 'Too many tries. Wait a minute and try again.');
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
}, 60000).unref();

async function userFrom(req) {
  const h = req.get('authorization') || '';
  const m = h.match(/^Bearer (.+)$/);
  if (!m) fail(401, 'Sign in first.');
  try {
    const decoded = await auth.verifyIdToken(m[1]);
    return decoded.uid;
  } catch {
    fail(401, 'Your sign-in expired. Sign in again.');
  }
}

const route = (fn) => async (req, res) => {
  try {
    rateLimit(`ip:${req.ip}`, 120);
    const uid = await userFrom(req);
    rateLimit(`uid:${uid}`);
    res.set('Cache-Control', 'no-store');
    res.json(await fn(uid, req));
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    res.status(status).json({ ok: false, error: status === 500 ? 'Something went wrong on the Bar Tap server. Try again.' : e.message });
  }
};

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'bartap-credits-api', time: new Date().toISOString() }));
app.post('/api/checkin', route((uid, req) => checkIn(uid, req.body)));
app.post('/api/redeem/start', route((uid, req) => startRedemption(uid, req.body)));
app.post('/api/redeem/cancel', route((uid, req) => cancelRedemption(uid, req.body)));
app.post('/api/owner/redeem/confirm', route((uid, req) => confirmRedemption(uid, req.body)));
app.get('/api/owner/checkin-code', route((uid, req) => ownerCheckInCode(uid, String(req.query.barId || ''))));
app.post('/api/admin/void-checkin', route((uid, req) => voidCheckIn(uid, req.body)));
app.post('/api/admin/suspend', route((uid, req) => setSuspended(uid, req.body)));
app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found.' }));

app.listen(PORT, '127.0.0.1', () => console.log(`Bar Tap credits API listening on 127.0.0.1:${PORT}`));
