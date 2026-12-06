/**
 * Check-ins and credits (app side).
 *
 * The app only READS credit data from Firestore. Anything that earns or spends
 * credits goes through the Bar Tap credits API on our server (/api/..., see
 * server/credits-api), which checks location, the bar's rotating code and the
 * limits. Firestore rules block every direct write to these collections.
 */
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  limit,
} from 'firebase/firestore';
import { auth, db } from '../firebase.ts';

// ------------------------------------------------------------------ switches
export interface CreditFeatures {
  checkIns: boolean;
  barCredits: boolean;
  barTapCredits: boolean;
  drinkRewards: boolean;
}
export const FEATURES_OFF: CreditFeatures = { checkIns: false, barCredits: false, barTapCredits: false, drinkRewards: false };

export function subscribeToCreditFeatures(cb: (f: CreditFeatures) => void): () => void {
  return onSnapshot(
    doc(db, 'config', 'features'),
    (snap) => {
      const d = snap.data() || {};
      cb({
        checkIns: d.checkIns === true,
        barCredits: d.barCredits === true,
        barTapCredits: d.barTapCredits === true,
        drinkRewards: d.drinkRewards === true,
      });
    },
    () => cb(FEATURES_OFF),
  );
}

/** Admins only (Firestore rules: config is admin-write). */
export async function setCreditFeature(key: keyof CreditFeatures, value: boolean, adminUid: string): Promise<void> {
  await setDoc(doc(db, 'config', 'features'), { [key]: value, updatedAt: serverTimestamp(), updatedBy: adminUid }, { merge: true });
}

export interface BarTapCreditConfig {
  monthlyBudgetDollars: number;
  perUserMonthlyCap: number;
  creditsPerCheckIn: number;
}
export const BAR_TAP_CONFIG_DEFAULT: BarTapCreditConfig = { monthlyBudgetDollars: 0, perUserMonthlyCap: 10, creditsPerCheckIn: 1 };

export function subscribeToBarTapConfig(cb: (c: BarTapCreditConfig) => void): () => void {
  return onSnapshot(
    doc(db, 'config', 'barTapCredits'),
    (snap) => {
      const d = snap.data() || {};
      cb({
        monthlyBudgetDollars: typeof d.monthlyBudgetDollars === 'number' ? d.monthlyBudgetDollars : BAR_TAP_CONFIG_DEFAULT.monthlyBudgetDollars,
        perUserMonthlyCap: typeof d.perUserMonthlyCap === 'number' ? d.perUserMonthlyCap : BAR_TAP_CONFIG_DEFAULT.perUserMonthlyCap,
        creditsPerCheckIn: typeof d.creditsPerCheckIn === 'number' ? d.creditsPerCheckIn : BAR_TAP_CONFIG_DEFAULT.creditsPerCheckIn,
      });
    },
    () => cb(BAR_TAP_CONFIG_DEFAULT),
  );
}

export async function saveBarTapConfig(c: BarTapCreditConfig, adminUid: string): Promise<void> {
  await setDoc(
    doc(db, 'config', 'barTapCredits'),
    {
      monthlyBudgetDollars: Math.max(0, Math.round(c.monthlyBudgetDollars * 100) / 100),
      perUserMonthlyCap: Math.max(0, Math.floor(c.perUserMonthlyCap)),
      creditsPerCheckIn: Math.max(0, Math.min(100, Math.floor(c.creditsPerCheckIn))),
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
    },
    { merge: true },
  );
}

/** Written by the server when a Bar Tap credit redemption uses up the month's budget. */
export function subscribeToBarTapPaused(cb: (paused: boolean) => void): () => void {
  return onSnapshot(
    doc(db, 'config', 'barTapStatus'),
    (snap) => {
      const d = snap.data();
      cb(!!d && d.paused === true && d.month === monthKey());
    },
    () => cb(false),
  );
}

// ------------------------------------------------------------------ rewards
export type RewardType = 'entry' | 'ticket' | 'food' | 'apparel' | 'other' | 'drink';
export const REWARD_TYPES: { id: RewardType; label: string }[] = [
  { id: 'entry', label: 'Entry / cover' },
  { id: 'ticket', label: 'Event ticket' },
  { id: 'food', label: 'Food' },
  { id: 'apparel', label: 'Apparel' },
  { id: 'other', label: 'Other' },
  { id: 'drink', label: 'Drink (needs ID check)' },
];
export const rewardTypeLabel = (t: string) => REWARD_TYPES.find((r) => r.id === t)?.label || 'Other';

export interface Reward {
  id: string;
  barId: string;
  name: string;
  description?: string;
  cost: number;
  type: RewardType;
  currency: 'bar' | 'bartap';
  valueCents?: number;
  active: boolean;
}

const toReward = (id: string, d: Record<string, unknown>): Reward => ({
  id,
  barId: String(d.barId || ''),
  name: String(d.name || ''),
  description: typeof d.description === 'string' ? d.description : undefined,
  cost: Number(d.cost) || 0,
  type: (REWARD_TYPES.some((r) => r.id === d.type) ? d.type : 'other') as RewardType,
  currency: d.currency === 'bartap' ? 'bartap' : 'bar',
  valueCents: typeof d.valueCents === 'number' ? d.valueCents : undefined,
  active: d.active !== false,
});

export function subscribeToBarRewards(barId: string, cb: (r: Reward[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'rewards'), where('barId', '==', barId)),
    (snap) => cb(snap.docs.map((d) => toReward(d.id, d.data())).sort((a, b) => a.cost - b.cost)),
    () => cb([]),
  );
}

export interface RewardInput {
  barId: string;
  name: string;
  description: string;
  cost: number;
  type: RewardType;
  currency: 'bar' | 'bartap';
  valueCents: number;
  active: boolean;
}

export async function saveReward(input: RewardInput, uid: string, rewardId?: string): Promise<void> {
  const data: Record<string, unknown> = {
    barId: input.barId,
    name: input.name.trim().slice(0, 60),
    description: input.description.trim().slice(0, 200),
    cost: Math.max(1, Math.min(1000, Math.floor(input.cost))),
    type: input.type,
    currency: input.currency,
    active: input.active,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  };
  if (input.currency === 'bartap') data.valueCents = Math.max(0, Math.min(100000, Math.round(input.valueCents)));
  if (rewardId) {
    await updateDoc(doc(db, 'rewards', rewardId), data);
  } else {
    await addDoc(collection(db, 'rewards'), { ...data, createdAt: serverTimestamp() });
  }
}

export async function deleteReward(rewardId: string): Promise<void> {
  await deleteDoc(doc(db, 'rewards', rewardId));
}

// ------------------------------------------------------------------ my credits
export interface CreditLot {
  id: string;
  kind: 'bar' | 'bartap';
  barId: string | null;
  barName: string;
  amount: number;
  remaining: number;
  earnedAt: number;
  expiresAt: number;
}
export interface CreditEvent {
  id: string;
  kind: 'bar' | 'bartap';
  barId: string;
  barName: string;
  amount: number;
  reason: string;
  note: string;
  at: number;
  expiresAt?: number;
}
export interface Redemption {
  id: string;
  barId: string;
  barName: string;
  rewardName: string;
  type: RewardType;
  currency: 'bar' | 'bartap';
  cost: number;
  code: string;
  status: 'pending' | 'used' | 'cancelled';
  createdAt: number;
  expiresAt: number;
}

const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : 0);

export function subscribeToMyLots(uid: string, cb: (lots: CreditLot[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'creditLots'), where('uid', '==', uid)),
    (snap) =>
      cb(
        snap.docs.map((s) => {
          const d = s.data();
          return {
            id: s.id,
            kind: d.kind === 'bartap' ? 'bartap' : 'bar',
            barId: d.barId || null,
            barName: String(d.barName || ''),
            amount: Number(d.amount) || 0,
            remaining: Number(d.remaining) || 0,
            earnedAt: ms(d.earnedAt),
            expiresAt: ms(d.expiresAt),
          } as CreditLot;
        }),
      ),
    () => cb([]),
  );
}

export function subscribeToMyHistory(uid: string, cb: (events: CreditEvent[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'creditHistory'), where('uid', '==', uid)),
    (snap) =>
      cb(
        snap.docs
          .map((s) => {
            const d = s.data();
            return {
              id: s.id,
              kind: d.kind === 'bartap' ? 'bartap' : 'bar',
              barId: String(d.barId || ''),
              barName: String(d.barName || ''),
              amount: Number(d.amount) || 0,
              reason: String(d.reason || ''),
              note: String(d.note || ''),
              at: ms(d.at),
              expiresAt: d.expiresAt ? ms(d.expiresAt) : undefined,
            } as CreditEvent;
          })
          .sort((a, b) => b.at - a.at),
      ),
    () => cb([]),
  );
}

export function subscribeToMyRedemptions(uid: string, cb: (r: Redemption[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'redemptions'), where('uid', '==', uid)),
    (snap) =>
      cb(
        snap.docs
          .map((s) => {
            const d = s.data();
            return {
              id: s.id,
              barId: String(d.barId || ''),
              barName: String(d.barName || ''),
              rewardName: String(d.rewardName || ''),
              type: d.type,
              currency: d.currency === 'bartap' ? 'bartap' : 'bar',
              cost: Number(d.cost) || 0,
              code: String(d.code || ''),
              status: d.status,
              createdAt: ms(d.createdAt),
              expiresAt: ms(d.expiresAt),
            } as Redemption;
          })
          .sort((a, b) => b.createdAt - a.createdAt),
      ),
    () => cb([]),
  );
}

/** Live balance: unexpired credits left. */
export function balances(lots: CreditLot[], now = Date.now()) {
  const perBar: Record<string, { barName: string; balance: number; nextExpiry: number | null }> = {};
  let barTap = 0;
  let barTapNextExpiry: number | null = null;
  for (const l of lots) {
    if (l.remaining <= 0 || l.expiresAt <= now) continue;
    if (l.kind === 'bartap') {
      barTap += l.remaining;
      barTapNextExpiry = barTapNextExpiry === null ? l.expiresAt : Math.min(barTapNextExpiry, l.expiresAt);
    } else if (l.barId) {
      const b = (perBar[l.barId] ||= { barName: l.barName, balance: 0, nextExpiry: null });
      b.balance += l.remaining;
      b.nextExpiry = b.nextExpiry === null ? l.expiresAt : Math.min(b.nextExpiry, l.expiresAt);
    }
  }
  return { perBar, barTap, barTapNextExpiry };
}

// ------------------------------------------------------------------ owner counts
export interface CheckInDay {
  night: string;
  checkIns: number;
  newVisitors: number;
  returningVisitors: number;
  hours: Record<string, number>;
  redemptions: number;
  redemptionsByType: Record<string, number>;
  barTapRedemptions: number;
}

export function subscribeToCheckInDays(barId: string, sinceNight: string, cb: (days: CheckInDay[]) => void, onError?: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, 'checkInStats', barId, 'days'), where('night', '>=', sinceNight), orderBy('night', 'desc')),
    (snap) =>
      cb(
        snap.docs.map((s) => {
          const d = s.data();
          return {
            night: String(d.night || s.id),
            checkIns: Number(d.checkIns) || 0,
            newVisitors: Number(d.newVisitors) || 0,
            returningVisitors: Number(d.returningVisitors) || 0,
            hours: (d.hours as Record<string, number>) || {},
            redemptions: Number(d.redemptions) || 0,
            redemptionsByType: (d.redemptionsByType as Record<string, number>) || {},
            barTapRedemptions: Number(d.barTapRedemptions) || 0,
          };
        }),
      ),
    (e) => onError?.(e),
  );
}

export interface PayoutRow {
  id: string;
  month: string;
  barId: string;
  barName: string;
  redemptions: number;
  credits: number;
  owedCents: number;
}

export function subscribeToPayouts(month: string, cb: (rows: PayoutRow[]) => void, onError?: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, 'barTapPayouts'), where('month', '==', month)),
    (snap) =>
      cb(
        snap.docs.map((s) => {
          const d = s.data();
          return {
            id: s.id,
            month: String(d.month || ''),
            barId: String(d.barId || ''),
            barName: String(d.barName || ''),
            redemptions: Number(d.redemptions) || 0,
            credits: Number(d.credits) || 0,
            owedCents: Number(d.owedCents) || 0,
          };
        }),
      ),
    (e) => onError?.(e),
  );
}

export function subscribeToBarTapMonth(month: string, cb: (m: { spentCents: number; redemptions: number }) => void) {
  return onSnapshot(
    doc(db, 'barTapMonths', month),
    (snap) => {
      const d = snap.data() || {};
      cb({ spentCents: Number(d.spentCents) || 0, redemptions: Number(d.redemptions) || 0 });
    },
    () => cb({ spentCents: 0, redemptions: 0 }),
  );
}

export interface AdminCheckIn {
  id: string;
  barId: string;
  barName: string;
  uid: string;
  night: string;
  at: number;
  distanceM: number;
  accuracyM: number | null;
  voided: boolean;
}

/** Admins only: the most recent check-ins, to spot faked ones. */
export function subscribeToRecentCheckIns(cb: (rows: AdminCheckIn[]) => void, onError?: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, 'checkIns'), orderBy('at', 'desc'), limit(60)),
    (snap) =>
      cb(
        snap.docs.map((s) => {
          const d = s.data();
          return {
            id: s.id,
            barId: String(d.barId || ''),
            barName: String(d.barName || ''),
            uid: String(d.uid || ''),
            night: String(d.night || ''),
            at: ms(d.at),
            distanceM: Number(d.distanceM) || 0,
            accuracyM: typeof d.accuracyM === 'number' ? d.accuracyM : null,
            voided: d.voided === true,
          };
        }),
      ),
    (e) => onError?.(e),
  );
}

// ------------------------------------------------------------------ server calls
async function api<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in first.');
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method || 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new Error('Couldn’t reach Bar Tap. Check your connection and try again.');
  }
  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) {
    throw new Error('The check-in server isn’t set up yet. (Bar Tap admin: run deploy/setup-credits-api.sh on the server.)');
  }
  const data = (await res.json()) as { ok?: boolean; error?: string } & T;
  if (!res.ok || data.ok === false) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

export interface CheckInResult {
  barName: string;
  night: string;
  earned: { bar: number; bartap: number };
  barTapPaused: boolean;
  checkInsLeftTonight: number;
}
export const apiCheckIn = (body: { barId: string; code: string; lat: number; lng: number; accuracy: number }) =>
  api<CheckInResult>('/api/checkin', { body });

export const apiStartRedemption = (rewardId: string) =>
  api<{ redemptionId: string; code: string; expiresAtMs: number }>('/api/redeem/start', { body: { rewardId } });

export const apiCancelRedemption = (redemptionId: string) => api<{ ok: true }>('/api/redeem/cancel', { body: { redemptionId } });

export const apiConfirmRedemption = (barId: string, code: string) =>
  api<{ rewardName: string; type: RewardType; cost: number; currency: 'bar' | 'bartap'; needsIdCheck: boolean }>(
    '/api/owner/redeem/confirm',
    { body: { barId, code } },
  );

export const apiCheckInCode = (barId: string) =>
  api<{ code: string; url: string; svg: string; changesInSeconds: number; periodSeconds: number; checkInsOn: boolean }>(
    `/api/owner/checkin-code?barId=${encodeURIComponent(barId)}`,
    { method: 'GET' },
  );

export const apiVoidCheckIn = (checkInId: string) => api<{ removed: number }>('/api/admin/void-checkin', { body: { checkInId } });
export const apiSetSuspended = (uid: string, suspended: boolean) => api<{ suspended: boolean }>('/api/admin/suspend', { body: { uid, suspended } });

// ------------------------------------------------------------------ dates
const TZ = 'America/New_York';
function ymd(d: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}
/** Same "night" as the server: 6 AM to 6 AM, Tallahassee time. */
export const nightKey = (d = new Date()) => ymd(new Date(d.getTime() - 6 * 3600 * 1000));
export const nightsAgo = (n: number) => nightKey(new Date(Date.now() - n * 24 * 3600 * 1000));
export const monthKey = (d = new Date()) => ymd(d).slice(0, 7);

export const CREDIT_RULES: string[] = [
  'Credits are earned only by checking in at bars on Bar Tap. They can never be bought.',
  'Credits have no cash value and can’t be exchanged for money.',
  'Credits can’t be transferred, sold or shared between accounts.',
  'Credits expire 12 months after you earn them.',
  'Bar credits can only be used at the bar where you earned them.',
  'Bar Tap credits depend on a monthly budget, and rewards can pause when it runs out.',
  'Bar Tap can change or end the program, with notice. Faked check-ins and their credits can be removed and the account suspended.',
  'You must be 21 or older. Rewards that include alcohol need the bar to check your ID when you use them.',
];
