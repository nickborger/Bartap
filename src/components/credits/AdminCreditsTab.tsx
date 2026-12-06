import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  AdminCheckIn,
  BAR_TAP_CONFIG_DEFAULT,
  BarTapCreditConfig,
  CreditFeatures,
  PayoutRow,
  apiSetSuspended,
  apiVoidCheckIn,
  monthKey,
  saveBarTapConfig,
  setCreditFeature,
  subscribeToBarTapConfig,
  subscribeToBarTapMonth,
  subscribeToPayouts,
  subscribeToRecentCheckIns,
} from '../../services/creditsService.ts';
import OwnerCreditTools from './OwnerCreditTools.tsx';
import { Notice, btnPrimary, btnSecondary, inputCls, useCreditFeatures } from './creditsUi.tsx';

interface Props {
  adminUid: string;
  bars: { id: string; name: string }[];
}

const SWITCHES: { key: keyof CreditFeatures; label: string; help: string }[] = [
  { key: 'checkIns', label: 'Check-ins', help: 'Guests can check in at bars (location + rotating code).' },
  { key: 'barCredits', label: 'Bar credits', help: 'Each check-in earns 1 credit for that bar; bar rewards can be used.' },
  { key: 'barTapCredits', label: 'Bar Tap credits', help: 'Credits usable at any partner bar, paid back by Bar Tap. Set a budget first.' },
  { key: 'drinkRewards', label: 'Drink rewards', help: 'Lets bars offer drink rewards. Staff must check ID. Leave off until you’ve checked the rules with a lawyer.' },
];

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

const AdminCreditsTab: React.FC<Props> = ({ adminUid, bars }) => {
  const features = useCreditFeatures();
  const [cfg, setCfg] = useState<BarTapCreditConfig>(BAR_TAP_CONFIG_DEFAULT);
  const [draft, setDraft] = useState({ budget: '', cap: '', per: '' });
  const [month, setMonth] = useState({ spentCents: 0, redemptions: 0 });
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [checkIns, setCheckIns] = useState<AdminCheckIn[]>([]);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [suspendUid, setSuspendUid] = useState('');
  const [payoutMonth, setPayoutMonth] = useState(monthKey());

  useEffect(
    () =>
      subscribeToBarTapConfig((c) => {
        setCfg(c);
        setDraft({ budget: String(c.monthlyBudgetDollars), cap: String(c.perUserMonthlyCap), per: String(c.creditsPerCheckIn) });
      }),
    [],
  );
  useEffect(() => subscribeToBarTapMonth(monthKey(), setMonth), []);
  useEffect(() => subscribeToPayouts(payoutMonth, setPayouts), [payoutMonth]);
  useEffect(() => subscribeToRecentCheckIns(setCheckIns), []);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: 'ok', text: ok });
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'That didn’t work.' });
    }
  };

  const budgetCents = Math.round(cfg.monthlyBudgetDollars * 100);
  const paused = features.barTapCredits && (budgetCents <= 0 || month.spentCents >= budgetCents);

  const exportCsv = () => {
    const rows = [['Month', 'Bar', 'Bar ID', 'Redemptions', 'Credits', 'Owed (USD)'], ...payouts.map((p) => [p.month, p.barName, p.barId, String(p.redemptions), String(p.credits), (p.owedCents / 100).toFixed(2)])];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `bartap-credit-payouts-${payoutMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const card = 'rounded-2xl border border-neutral-800 bg-neutral-900/60 p-4 space-y-3';
  return (
    <div className="space-y-4" data-testid="admin-credits">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <section className={card}>
        <h3 className="text-sm font-black text-neutral-100">Switches</h3>
        <p className="text-xs text-neutral-400">When a switch is off, nobody can earn or use that kind of credit, but balances stay visible. The check-in server must be set up first (see the setup steps).</p>
        {SWITCHES.map((s) => (
          <label key={s.key} className="flex items-start gap-3 rounded-xl border border-neutral-800 bg-neutral-950 px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 accent-[#a86b45] w-4 h-4"
              checked={features[s.key]}
              onChange={(e) => run(() => setCreditFeature(s.key, e.target.checked, adminUid), `${s.label} turned ${e.target.checked ? 'on' : 'off'}.`)}
              data-testid={`switch-${s.key}`}
            />
            <span>
              <span className="block text-sm font-bold text-neutral-100">
                {s.label} <span className={features[s.key] ? 'text-emerald-300' : 'text-neutral-500'}>{features[s.key] ? 'ON' : 'OFF'}</span>
              </span>
              <span className="block text-[11px] text-neutral-400">{s.help}</span>
            </span>
          </label>
        ))}
      </section>

      <section className={card}>
        <h3 className="text-sm font-black text-neutral-100">Bar Tap credits: budget and limits</h3>
        <div className="grid grid-cols-3 gap-2">
          <label className="text-xs font-bold text-neutral-400">
            Monthly budget ($)
            <input className={`${inputCls} mt-1`} value={draft.budget} inputMode="decimal" onChange={(e) => setDraft({ ...draft, budget: e.target.value.replace(/[^\d.]/g, '') })} />
          </label>
          <label className="text-xs font-bold text-neutral-400">
            Per person / month (credits, 0 = no limit)
            <input className={`${inputCls} mt-1`} value={draft.cap} inputMode="numeric" onChange={(e) => setDraft({ ...draft, cap: e.target.value.replace(/\D/g, '') })} />
          </label>
          <label className="text-xs font-bold text-neutral-400">
            Credits per check-in
            <input className={`${inputCls} mt-1`} value={draft.per} inputMode="numeric" onChange={(e) => setDraft({ ...draft, per: e.target.value.replace(/\D/g, '') })} />
          </label>
        </div>
        <button
          className={btnPrimary}
          onClick={() =>
            run(
              () => saveBarTapConfig({ monthlyBudgetDollars: Number(draft.budget || 0), perUserMonthlyCap: Number(draft.cap || 0), creditsPerCheckIn: Number(draft.per || 0) }, adminUid),
              'Bar Tap credit settings saved.',
            )
          }
        >
          Save limits
        </button>
        <p className="text-xs text-neutral-300">
          This month: {money(month.spentCents)} of {money(budgetCents)} used · {month.redemptions} redemption{month.redemptions === 1 ? '' : 's'}
          {paused && <strong className="text-amber-300"> · paused (budget used up or $0). Earning and using Bar Tap credits stops until next month or a higher budget.</strong>}
        </p>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-black text-neutral-100">What Bar Tap owes each bar</h3>
          <div className="flex gap-2">
            <input className={`${inputCls} w-28`} value={payoutMonth} onChange={(e) => setPayoutMonth(e.target.value)} placeholder="2026-12" aria-label="Month (YYYY-MM)" />
            <button className={btnSecondary} onClick={exportCsv} disabled={payouts.length === 0}>
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>
        </div>
        {payouts.length === 0 ? (
          <p className="text-xs text-neutral-400">No Bar Tap credit redemptions in {payoutMonth}.</p>
        ) : (
          payouts.map((p) => (
            <div key={p.id} className="flex justify-between text-xs border-b border-neutral-800 py-1">
              <span className="text-neutral-200">{p.barName}</span>
              <span className="text-neutral-400">
                {p.redemptions} used · {p.credits} credits · <strong className="text-tan">{money(p.owedCents)}</strong>
              </span>
            </div>
          ))
        )}
      </section>

      <section className={card}>
        <h3 className="text-sm font-black text-neutral-100">Rewards, check-in code and counts for any bar</h3>
        {bars.length === 0 ? <p className="text-xs text-neutral-400">Add a bar first.</p> : <OwnerCreditTools bars={bars} uid={adminUid} isAdmin />}
      </section>

      <section className={card}>
        <h3 className="text-sm font-black text-neutral-100">Recent check-ins (admins only)</h3>
        <p className="text-[11px] text-neutral-400">For spotting faked check-ins. “Remove” takes back any credits from that check-in that weren’t used yet.</p>
        {checkIns.length === 0 && <p className="text-xs text-neutral-400">None yet.</p>}
        {checkIns.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-2 text-xs border-b border-neutral-800 py-1">
            <span className="min-w-0 truncate text-neutral-300">
              {new Date(c.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {c.barName} · {c.distanceM} m
              {c.accuracyM !== null ? ` (±${c.accuracyM})` : ''} · user {c.uid.slice(0, 8)}…
            </span>
            {c.voided ? (
              <span className="text-neutral-500">removed</span>
            ) : (
              <button className={btnSecondary} onClick={() => window.confirm('Remove this check-in and its unused credits?') && run(() => apiVoidCheckIn(c.id), 'Check-in removed.')}>
                Remove
              </button>
            )}
          </div>
        ))}
        <div className="flex gap-2 pt-2">
          <input className={inputCls} value={suspendUid} onChange={(e) => setSuspendUid(e.target.value.trim())} placeholder="User ID to pause or un-pause" />
          <button className={btnSecondary} disabled={!suspendUid} onClick={() => run(() => apiSetSuspended(suspendUid, true), 'Account paused from check-ins and credits.')}>
            Pause
          </button>
          <button className={btnSecondary} disabled={!suspendUid} onClick={() => run(() => apiSetSuspended(suspendUid, false), 'Account un-paused.')}>
            Un-pause
          </button>
        </div>
      </section>
    </div>
  );
};

export default AdminCreditsTab;
