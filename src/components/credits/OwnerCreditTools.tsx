import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Gift, IdCard, Maximize2, QrCode, RefreshCw, X } from 'lucide-react';
import {
  CheckInDay,
  apiCheckInCode,
  apiConfirmRedemption,
  nightKey,
  nightsAgo,
  rewardTypeLabel,
  subscribeToCheckInDays,
} from '../../services/creditsService.ts';
import RewardsEditor from './RewardsEditor.tsx';
import { Notice, btnPrimary, btnSecondary, formatCountdown, inputCls, useCreditFeatures, useNow } from './creditsUi.tsx';

interface Props {
  bars: { id: string; name: string }[];
  uid: string;
  isAdmin?: boolean;
}

type Tab = 'code' | 'confirm' | 'rewards' | 'counts';

// ---------------------------------------------------------------- check-in code screen
const CheckInCodeScreen: React.FC<{ barId: string; barName: string }> = ({ barId, barName }) => {
  const now = useNow();
  const [data, setData] = useState<{ code: string; svg: string; changesAt: number; checkInsOn: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiCheckInCode(barId);
      setData({ code: r.code, svg: r.svg, changesAt: Date.now() + r.changesInSeconds * 1000, checkInsOn: r.checkInsOn });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load the code.');
    }
  }, [barId]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  // Fetch the next code right after it changes (and retry every 20 s after an error).
  useEffect(() => {
    if (data && now >= data.changesAt + 500) load();
  }, [now, data, load]);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(load, 20000);
    return () => clearTimeout(t);
  }, [error, load]);
  // Keep the screen awake on phones/tablets that support it.
  useEffect(() => {
    if (!full) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    return () => {
      lock?.release().catch(() => undefined);
    };
  }, [full]);

  const secondsLeft = data ? Math.ceil((data.changesAt - now) / 1000) : 0;

  const body = (
    <div className="flex flex-col items-center gap-3 text-center">
      {data ? (
        <>
          <div className="bg-white p-3 rounded-2xl w-full max-w-[min(80vw,420px)] aspect-square [&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: data.svg }} />
          <div className={`${full ? 'text-6xl' : 'text-4xl'} font-black tracking-[0.3em] text-neutral-100 tabular-nums`}>{data.code}</div>
          <div className="text-sm text-neutral-400">
            New code in <span className="text-tan font-bold tabular-nums">{formatCountdown(secondsLeft)}</span>
          </div>
          {!data.checkInsOn && <Notice tone="warn">Check-ins are turned off in Admin, so guests can’t check in yet.</Notice>}
        </>
      ) : error ? null : (
        <p className="text-sm text-neutral-400">Loading code…</p>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );

  if (full) {
    return (
      <div className="fixed inset-0 z-[95] bg-black flex flex-col items-center justify-center p-6 gap-4">
        <button onClick={() => setFull(false)} className="absolute top-4 right-4 p-3 rounded-xl bg-neutral-900 text-neutral-200 cursor-pointer" aria-label="Exit full screen">
          <X className="w-6 h-6" />
        </button>
        <div className="text-2xl font-black text-neutral-100">
          Check in at <span className="text-copper">{barName}</span>
        </div>
        <div className="text-sm text-neutral-400">Open your camera and scan to check in on Bar Tap</div>
        {body}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-neutral-400">
        Put this on a tablet or phone at the bar. Guests scan it to check in. The code changes every 3 minutes, so a photo of it stops working.
      </p>
      {body}
      <div className="flex gap-2 justify-center">
        <button className={btnPrimary} onClick={() => setFull(true)}>
          <Maximize2 className="w-4 h-4" /> Full screen
        </button>
        <button className={btnSecondary} onClick={load}>
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- confirm a reward
const ConfirmReward: React.FC<{ barId: string }> = ({ barId }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; idCheck?: boolean } | null>(null);

  const confirm = async () => {
    setResult(null);
    setBusy(true);
    try {
      const r = await apiConfirmRedemption(barId, code);
      setResult({ ok: true, text: `Confirmed: ${r.rewardName} (${rewardTypeLabel(r.type)}). The code is now used.`, idCheck: r.needsIdCheck });
      setCode('');
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : 'Couldn’t confirm.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-neutral-400">The guest shows a 6-number code in their app. Type it here and tap Confirm. Each code works once and expires after 5 minutes.</p>
      <Notice tone="warn">
        <span className="inline-flex items-center gap-1 font-bold">
          <IdCard className="w-3.5 h-3.5" /> Drink rewards:
        </span>{' '}
        check the guest’s ID (21+) before you confirm.
      </Notice>
      <input
        className={`${inputCls} text-center text-3xl tracking-[0.4em] font-black`}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        placeholder="000000"
        aria-label="Guest's reward code"
      />
      <button className={`${btnPrimary} w-full`} onClick={confirm} disabled={busy || code.length !== 6}>
        <CheckCircle2 className="w-4 h-4" /> {busy ? 'Checking…' : 'Confirm reward'}
      </button>
      {result && (
        <Notice tone={result.ok ? 'ok' : 'error'}>
          {result.text}
          {result.idCheck ? ' This is a drink reward: make sure you checked ID.' : ''}
        </Notice>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- counts
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;

const CheckInCounts: React.FC<{ barId: string }> = ({ barId }) => {
  const [days, setDays] = useState<CheckInDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setError(null);
    return subscribeToCheckInDays(barId, nightsAgo(30), setDays, () => setError('Couldn’t load the counts. Check that the new Firestore rules are published.'));
  }, [barId]);

  const s = useMemo(() => {
    const tonight = nightKey();
    const week = nightsAgo(6);
    const sum = (list: CheckInDay[], f: (d: CheckInDay) => number) => list.reduce((a, d) => a + f(d), 0);
    const inWeek = days.filter((d) => d.night >= week);
    const t = days.find((d) => d.night === tonight);
    const hours: number[] = Array(24).fill(0);
    const weekdays: number[] = Array(7).fill(0);
    for (const d of days) {
      for (const [h, n] of Object.entries(d.hours)) hours[Number(h)] += Number(n) || 0;
      const [y, m, dd] = d.night.split('-').map(Number);
      weekdays[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()] += d.checkIns;
    }
    const types: Record<string, number> = {};
    for (const d of days) for (const [k, n] of Object.entries(d.redemptionsByType)) types[k] = (types[k] || 0) + (Number(n) || 0);
    return {
      tonight: t?.checkIns || 0,
      week: sum(inWeek, (d) => d.checkIns),
      month: sum(days, (d) => d.checkIns),
      newM: sum(days, (d) => d.newVisitors),
      retM: sum(days, (d) => d.returningVisitors),
      redM: sum(days, (d) => d.redemptions),
      redW: sum(inWeek, (d) => d.redemptions),
      barTapM: sum(days, (d) => d.barTapRedemptions),
      hours,
      weekdays,
      types,
    };
  }, [days]);

  const maxHour = Math.max(1, ...s.hours);
  const topHours = s.hours
    .map((n, h) => ({ n, h }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3);
  const topDay = s.weekdays.some((n) => n > 0) ? DAY_NAMES[s.weekdays.indexOf(Math.max(...s.weekdays))] : null;
  const stat = (label: string, value: number) => (
    <div className="rounded-xl border border-neutral-800 bg-neutral-950 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide font-bold text-neutral-500">{label}</div>
      <div className="text-xl font-black text-neutral-100">{value}</div>
    </div>
  );

  return (
    <div className="space-y-3">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid grid-cols-3 gap-2">
        {stat('Tonight', s.tonight)}
        {stat('Last 7 nights', s.week)}
        {stat('Last 30 nights', s.month)}
        {stat('New (30 nights)', s.newM)}
        {stat('Returning (30)', s.retM)}
        {stat('Rewards used (7)', s.redW)}
      </div>
      <div className="text-xs text-neutral-400">
        Rewards used in the last 30 nights: <strong className="text-neutral-200">{s.redM}</strong>
        {Object.keys(s.types).length > 0 && ` (${Object.entries(s.types).map(([k, n]) => `${rewardTypeLabel(k)}: ${n}`).join(', ')})`}
        {s.barTapM > 0 && ` · paid with Bar Tap credits: ${s.barTapM}`}
      </div>
      <div>
        <div className="text-xs font-bold text-neutral-300 mb-1">
          Busiest times (last 30 nights){topHours.length ? `: ${topHours.map((x) => hourLabel(x.h)).join(', ')}` : ''}
          {topDay ? ` · busiest night: ${topDay}` : ''}
        </div>
        <div className="flex items-end gap-0.5 h-20" aria-label="Check-ins by hour">
          {[...Array(24).keys()].map((i) => {
            const h = (i + 12) % 24; // noon to noon, so the night reads left to right
            return (
              <div key={h} className="flex-1 bg-neutral-900 rounded-sm relative" title={`${hourLabel(h)}: ${s.hours[h]}`} style={{ height: '100%' }}>
                <div className="absolute bottom-0 left-0 right-0 bg-copper rounded-sm" style={{ height: `${(s.hours[h] / maxHour) * 100}%` }} />
              </div>
            );
          })}
        </div>
        <div className="flex justify-between text-[9px] text-neutral-500 mt-0.5">
          <span>12 PM</span>
          <span>6 PM</span>
          <span>12 AM</span>
          <span>6 AM</span>
        </div>
      </div>
      <p className="text-[11px] text-neutral-500">Counts only. Bar Tap never shows you who checked in.</p>
    </div>
  );
};

// ---------------------------------------------------------------- the panel
const OwnerCreditTools: React.FC<Props> = ({ bars, uid, isAdmin }) => {
  const features = useCreditFeatures();
  const [barId, setBarId] = useState(bars[0]?.id || '');
  const [tab, setTab] = useState<Tab>('code');
  useEffect(() => {
    if (!bars.some((b) => b.id === barId)) setBarId(bars[0]?.id || '');
  }, [bars, barId]);
  const bar = bars.find((b) => b.id === barId);
  if (!bar) return <p className="text-sm text-neutral-400">No bar linked to this account yet.</p>;

  const tabs: { id: Tab; label: string; Icon: typeof QrCode }[] = [
    { id: 'code', label: 'Check-in code', Icon: QrCode },
    { id: 'confirm', label: 'Confirm reward', Icon: CheckCircle2 },
    { id: 'rewards', label: 'Rewards', Icon: Gift },
    { id: 'counts', label: 'Check-in counts', Icon: BarChart3 },
  ];

  return (
    <div className="space-y-3" data-testid="owner-credit-tools">
      {bars.length > 1 && (
        <select className={inputCls} value={barId} onChange={(e) => setBarId(e.target.value)} aria-label="Bar">
          {bars.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
      {!features.checkIns && !features.barCredits && !features.barTapCredits && (
        <Notice tone="warn">Check-ins and credits are turned off in Bar Tap Admin. You can set up rewards now; guests see them once it’s on.</Notice>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              tab === id ? 'bg-copper text-ink' : 'bg-neutral-900 text-neutral-300 border border-neutral-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>
      <div className="rounded-2xl border border-neutral-800 bg-neutral-900/60 p-3">
        {tab === 'code' && <CheckInCodeScreen key={bar.id} barId={bar.id} barName={bar.name} />}
        {tab === 'confirm' && <ConfirmReward key={bar.id} barId={bar.id} />}
        {tab === 'rewards' && <RewardsEditor key={bar.id} barId={bar.id} uid={uid} isAdmin={isAdmin} />}
        {tab === 'counts' && <CheckInCounts key={bar.id} barId={bar.id} />}
      </div>
    </div>
  );
};

export default OwnerCreditTools;
