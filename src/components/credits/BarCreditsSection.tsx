import React, { useEffect, useMemo, useState } from 'react';
import { Coins, Gift, IdCard, Loader2, MapPin } from 'lucide-react';
import {
  CreditLot,
  Reward,
  apiStartRedemption,
  balances,
  rewardTypeLabel,
  subscribeToBarRewards,
  subscribeToBarTapPaused,
  subscribeToMyLots,
} from '../../services/creditsService.ts';
import CheckInDialog from './CheckInDialog.tsx';
import RedeemCodeDialog from './RedeemCodeDialog.tsx';
import { Notice, btnPrimary, btnSecondary, useAuthUid, useCreditFeatures } from './creditsUi.tsx';

interface Props {
  barId: string;
  barName: string;
  onRequestSignIn?: () => void;
}

/** Check in + credits + rewards, on a bar's page. Hidden while every switch is off and you have nothing here. */
const BarCreditsSection: React.FC<Props> = ({ barId, barName, onRequestSignIn }) => {
  const features = useCreditFeatures();
  const uid = useAuthUid();
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [lots, setLots] = useState<CreditLot[]>([]);
  const [barTapPaused, setBarTapPaused] = useState(false);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [busyReward, setBusyReward] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<{ id: string; code: string; expiresAtMs: number; reward: Reward } | null>(null);

  const anyOn = features.checkIns || features.barCredits || features.barTapCredits;
  useEffect(() => (anyOn ? subscribeToBarRewards(barId, setRewards) : setRewards([])), [barId, anyOn]);
  useEffect(() => (uid ? subscribeToMyLots(uid, setLots) : setLots([])), [uid]);
  useEffect(() => (features.barTapCredits ? subscribeToBarTapPaused(setBarTapPaused) : setBarTapPaused(false)), [features.barTapCredits]);

  const bal = useMemo(() => balances(lots), [lots]);
  const here = bal.perBar[barId]?.balance || 0;
  const visibleRewards = rewards.filter((r) => r.active && (r.currency === 'bar' || features.barTapCredits));

  if (!anyOn && here === 0) return null;

  const redeem = async (r: Reward) => {
    setError(null);
    if (!uid) {
      onRequestSignIn?.();
      return;
    }
    setBusyReward(r.id);
    try {
      const res = await apiStartRedemption(r.id);
      setActive({ id: res.redemptionId, code: res.code, expiresAtMs: res.expiresAtMs, reward: r });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t start that reward.');
    } finally {
      setBusyReward(null);
    }
  };

  const whyOff = (r: Reward): string | null => {
    if (r.type === 'drink' && !features.drinkRewards) return 'Not available yet';
    if (r.currency === 'bar' && !features.barCredits) return 'Paused';
    if (r.currency === 'bartap' && (!features.barTapCredits || barTapPaused)) return 'Paused this month';
    return null;
  };

  return (
    <section className="rounded-2xl border border-copper/40 bg-neutral-900/60 p-4 space-y-3" data-testid="bar-credits">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-black text-neutral-100 flex items-center gap-1.5">
          <Coins className="w-4 h-4 text-copper" /> Check in &amp; credits
        </h3>
        {uid && (
          <span className="text-xs font-bold text-tan">
            Your credits here: {here}
            {features.barTapCredits && bal.barTap > 0 ? ` · Bar Tap credits: ${bal.barTap}` : ''}
          </span>
        )}
      </div>

      {features.checkIns ? (
        <button
          className={`${btnPrimary} w-full`}
          onClick={() => (uid ? setCheckInOpen(true) : onRequestSignIn?.())}
          data-testid="check-in-button"
        >
          <MapPin className="w-4 h-4" /> {uid ? 'Check in' : 'Sign in to check in'}
        </button>
      ) : (
        <Notice>Check-ins are paused right now. Your credits are safe.</Notice>
      )}
      {features.barCredits && <p className="text-[11px] text-neutral-400">Earn 1 {barName} credit each night you check in here. Use them only at {barName}.</p>}

      {visibleRewards.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-black uppercase tracking-wide text-neutral-400 flex items-center gap-1">
            <Gift className="w-3.5 h-3.5" /> Rewards
          </h4>
          {visibleRewards.map((r) => {
            const off = whyOff(r);
            const have = r.currency === 'bartap' ? bal.barTap : here;
            return (
              <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-950 px-3 py-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-neutral-100 truncate">{r.name}</div>
                  <div className="text-[11px] text-neutral-400">
                    {rewardTypeLabel(r.type)} · {r.cost} {r.currency === 'bartap' ? 'Bar Tap credit' : 'credit'}
                    {r.cost === 1 ? '' : 's'}
                    {r.description ? ` · ${r.description}` : ''}
                  </div>
                  {r.type === 'drink' && (
                    <div className="text-[11px] text-amber-300 flex items-center gap-1 mt-0.5">
                      <IdCard className="w-3 h-3" /> 21+ only. Staff check ID when you use it.
                    </div>
                  )}
                </div>
                <button
                  className={btnSecondary}
                  disabled={!!off || busyReward === r.id || (!!uid && have < r.cost)}
                  onClick={() => redeem(r)}
                >
                  {busyReward === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  {off || (!uid ? 'Sign in' : have < r.cost ? `Need ${r.cost}` : 'Use')}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <p className="text-[10px] text-neutral-500">Credits have no cash value, can’t be transferred, and expire after 12 months. See Terms.</p>

      {checkInOpen && <CheckInDialog barId={barId} barName={barName} onClose={() => setCheckInOpen(false)} />}
      {active && (
        <RedeemCodeDialog
          redemptionId={active.id}
          code={active.code}
          expiresAtMs={active.expiresAtMs}
          rewardName={active.reward.name}
          barName={barName}
          isDrink={active.reward.type === 'drink'}
          onClose={() => setActive(null)}
        />
      )}
    </section>
  );
};

export default BarCreditsSection;
