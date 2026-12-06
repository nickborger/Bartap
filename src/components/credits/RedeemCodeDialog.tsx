import React, { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { IdCard } from 'lucide-react';
import { db } from '../../firebase.ts';
import { apiCancelRedemption } from '../../services/creditsService.ts';
import { ModalShell, Notice, btnSecondary, formatCountdown, useNow } from './creditsUi.tsx';

interface Props {
  redemptionId: string;
  code: string;
  expiresAtMs: number;
  rewardName: string;
  barName: string;
  isDrink: boolean;
  onClose: () => void;
}

/** The one-time code the guest shows staff. Updates live when staff confirm it. */
const RedeemCodeDialog: React.FC<Props> = ({ redemptionId, code, expiresAtMs, rewardName, barName, isDrink, onClose }) => {
  const now = useNow();
  const [status, setStatus] = useState<string>('pending');
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'redemptions', redemptionId),
        (s) => setStatus(String(s.data()?.status || 'pending')),
        () => undefined,
      ),
    [redemptionId],
  );
  const secondsLeft = Math.ceil((expiresAtMs - now) / 1000);
  const expired = status === 'pending' && secondsLeft <= 0;

  const cancel = async () => {
    try {
      await apiCancelRedemption(redemptionId);
    } catch {
      /* the code expires on its own anyway */
    }
    onClose();
  };

  return (
    <ModalShell title="Show this to staff" onClose={onClose} zClass="z-[90]">
      <div className="space-y-3 text-center">
        <p className="text-sm text-neutral-300">
          <strong className="text-neutral-100">{rewardName}</strong> at {barName}
        </p>
        {status === 'used' ? (
          <>
            <div className="text-4xl">✓</div>
            <p className="text-lg font-black text-emerald-300">Confirmed by staff. Enjoy!</p>
          </>
        ) : status === 'cancelled' ? (
          <Notice>This code was cancelled. Your credits weren’t used.</Notice>
        ) : expired ? (
          <Notice tone="warn">This code expired and your credits weren’t used. Make a new code when you’re with staff.</Notice>
        ) : (
          <>
            <div className="rounded-2xl bg-white text-black py-5">
              <div className="text-5xl font-black tracking-[0.25em] tabular-nums">{code}</div>
            </div>
            <p className="text-sm text-neutral-300">
              Staff type this code in Bar Tap’s owner tools. It works once and expires in{' '}
              <strong className="text-tan tabular-nums">{formatCountdown(secondsLeft)}</strong>.
            </p>
            <p className="text-xs text-neutral-500">Your credits are only used when staff confirm it.</p>
          </>
        )}
        {isDrink && status !== 'used' && (
          <Notice tone="warn">
            <span className="inline-flex items-center gap-1 font-bold">
              <IdCard className="w-3.5 h-3.5" /> Drink reward:
            </span>{' '}
            staff will check your ID before it’s used.
          </Notice>
        )}
        <div className="flex gap-2 justify-center">
          {status === 'pending' && !expired && (
            <button className={btnSecondary} onClick={cancel}>
              Cancel code
            </button>
          )}
          <button className={btnSecondary} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

export default RedeemCodeDialog;
