import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  REWARD_TYPES,
  Reward,
  RewardType,
  deleteReward,
  rewardTypeLabel,
  saveReward,
  subscribeToBarRewards,
} from '../../services/creditsService.ts';
import { Notice, btnPrimary, btnSecondary, inputCls, useCreditFeatures } from './creditsUi.tsx';

interface Props {
  barId: string;
  uid: string;
  /** Admins can also set Bar Tap credit rewards (paid back by Bar Tap). */
  isAdmin?: boolean;
}

interface Draft {
  id?: string;
  name: string;
  description: string;
  cost: string;
  type: RewardType;
  currency: 'bar' | 'bartap';
  value: string;
  active: boolean;
}
const EMPTY: Draft = { name: '', description: '', cost: '5', type: 'entry', currency: 'bar', value: '', active: true };

const RewardsEditor: React.FC<Props> = ({ barId, uid, isAdmin }) => {
  const features = useCreditFeatures();
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => subscribeToBarRewards(barId, setRewards), [barId]);

  const editable = (r: Reward) => isAdmin || r.currency === 'bar';

  const save = async () => {
    if (!draft) return;
    setError(null);
    const cost = Number(draft.cost);
    if (!draft.name.trim()) return setError('Give the reward a name.');
    if (!Number.isInteger(cost) || cost < 1 || cost > 1000) return setError('Credit cost must be a whole number from 1 to 1000.');
    const valueCents = Math.round(Number(draft.value || 0) * 100);
    if (draft.currency === 'bartap' && (!Number.isFinite(valueCents) || valueCents <= 0)) {
      return setError('Bar Tap credit rewards need the dollar amount Bar Tap pays the bar back.');
    }
    setSaving(true);
    try {
      await saveReward(
        {
          barId,
          name: draft.name,
          description: draft.description,
          cost,
          type: draft.type,
          currency: draft.currency,
          valueCents: draft.currency === 'bartap' ? valueCents : 0,
          active: draft.active,
        },
        uid,
        draft.id,
      );
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (r: Reward) => {
    if (!window.confirm(`Delete the reward "${r.name}"? Codes already shown for it will stop working.`)) return;
    try {
      await deleteReward(r.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t delete.');
    }
  };

  return (
    <div className="space-y-3">
      {rewards.length === 0 && !draft && <p className="text-sm text-neutral-400">No rewards yet. Add one so guests have something to use their credits on.</p>}
      {rewards.map((r) => (
        <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-950 px-3 py-2">
          <div className="min-w-0">
            <div className="text-sm font-bold text-neutral-100 truncate">
              {r.name} {!r.active && <span className="text-[10px] text-neutral-500 font-bold">(off)</span>}
            </div>
            <div className="text-[11px] text-neutral-400">
              {rewardTypeLabel(r.type)} · {r.cost} {r.currency === 'bartap' ? 'Bar Tap credits' : 'bar credits'}
              {r.currency === 'bartap' && r.valueCents ? ` · Bar Tap pays $${(r.valueCents / 100).toFixed(2)}` : ''}
              {r.type === 'drink' && !features.drinkRewards ? ' · hidden until drink rewards are turned on' : ''}
            </div>
          </div>
          {editable(r) && (
            <div className="flex gap-1 shrink-0">
              <button
                className={btnSecondary}
                aria-label={`Edit ${r.name}`}
                onClick={() =>
                  setDraft({
                    id: r.id,
                    name: r.name,
                    description: r.description || '',
                    cost: String(r.cost),
                    type: r.type,
                    currency: r.currency,
                    value: r.valueCents ? (r.valueCents / 100).toFixed(2) : '',
                    active: r.active,
                  })
                }
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button className={btnSecondary} aria-label={`Delete ${r.name}`} onClick={() => remove(r)}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      ))}

      {draft ? (
        <div className="rounded-2xl border border-copper/40 bg-neutral-900 p-3 space-y-2">
          <label className="block text-xs font-bold text-neutral-400">
            Reward name
            <input className={`${inputCls} mt-1`} value={draft.name} maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Free cover on Friday" />
          </label>
          <label className="block text-xs font-bold text-neutral-400">
            Details (optional)
            <input className={`${inputCls} mt-1`} value={draft.description} maxLength={200} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Before 11 PM" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-bold text-neutral-400">
              Credit cost
              <input className={`${inputCls} mt-1`} value={draft.cost} inputMode="numeric" onChange={(e) => setDraft({ ...draft, cost: e.target.value.replace(/\D/g, '') })} />
            </label>
            <label className="block text-xs font-bold text-neutral-400">
              Type
              <select className={`${inputCls} mt-1`} value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as RewardType })}>
                {REWARD_TYPES.map((t) => (
                  <option key={t.id} value={t.id} disabled={t.id === 'drink' && !features.drinkRewards}>
                    {t.label}
                    {t.id === 'drink' && !features.drinkRewards ? ' (off)' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {isAdmin && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-bold text-neutral-400">
                Paid with
                <select
                  className={`${inputCls} mt-1`}
                  value={draft.currency}
                  disabled={!!draft.id}
                  onChange={(e) => setDraft({ ...draft, currency: e.target.value as 'bar' | 'bartap' })}
                >
                  <option value="bar">This bar’s credits</option>
                  <option value="bartap">Bar Tap credits</option>
                </select>
              </label>
              {draft.currency === 'bartap' && (
                <label className="block text-xs font-bold text-neutral-400">
                  Bar Tap pays the bar ($)
                  <input className={`${inputCls} mt-1`} value={draft.value} inputMode="decimal" onChange={(e) => setDraft({ ...draft, value: e.target.value.replace(/[^\d.]/g, '') })} placeholder="5.00" />
                </label>
              )}
            </div>
          )}
          {draft.type === 'drink' && <Notice tone="warn">Drink rewards: staff must check the guest’s ID before confirming the code.</Notice>}
          <label className="flex items-center gap-2 text-xs font-bold text-neutral-300">
            <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /> Show this reward to guests
          </label>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex gap-2">
            <button className={btnPrimary} onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save reward'}
            </button>
            <button className={btnSecondary} onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button className={btnSecondary} onClick={() => setDraft({ ...EMPTY })}>
          <Plus className="w-3.5 h-3.5" /> Add a reward
        </button>
      )}
      {!draft && error && <Notice tone="error">{error}</Notice>}
    </div>
  );
};

export default RewardsEditor;
