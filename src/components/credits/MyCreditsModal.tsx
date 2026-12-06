import React, { useEffect, useMemo, useState } from 'react';
import { Coins, History, ScrollText, Ticket } from 'lucide-react';
import {
  CREDIT_RULES,
  CreditEvent,
  CreditLot,
  Redemption,
  balances,
  subscribeToMyHistory,
  subscribeToMyLots,
  subscribeToMyRedemptions,
} from '../../services/creditsService.ts';
import RedeemCodeDialog from './RedeemCodeDialog.tsx';
import { ModalShell, Notice, btnSecondary, formatDate, useCreditFeatures, useNow } from './creditsUi.tsx';

interface Props {
  uid: string;
  onClose: () => void;
}

const MyCreditsModal: React.FC<Props> = ({ uid, onClose }) => {
  const features = useCreditFeatures();
  const now = useNow(5000);
  const [lots, setLots] = useState<CreditLot[]>([]);
  const [history, setHistory] = useState<CreditEvent[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [showCode, setShowCode] = useState<Redemption | null>(null);
  const [tab, setTab] = useState<'balances' | 'history' | 'rules'>('balances');

  useEffect(() => subscribeToMyLots(uid, setLots), [uid]);
  useEffect(() => subscribeToMyHistory(uid, setHistory), [uid]);
  useEffect(() => subscribeToMyRedemptions(uid, setRedemptions), [uid]);

  const bal = useMemo(() => balances(lots, now), [lots, now]);
  const barRows = Object.entries(bal.perBar).sort((a, b) => b[1].balance - a[1].balance);
  const liveCodes = redemptions.filter((r) => r.status === 'pending' && r.expiresAt > now);
  const expiredLots = lots.filter((l) => l.remaining > 0 && l.expiresAt <= now);

  const tabBtn = (id: typeof tab, label: string, Icon: typeof Coins) => (
    <button
      onClick={() => setTab(id)}
      className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-xs font-bold cursor-pointer ${
        tab === id ? 'bg-copper text-ink' : 'bg-neutral-900 text-neutral-300 border border-neutral-800'
      }`}
    >
      <Icon className="w-3.5 h-3.5" /> {label}
    </button>
  );

  return (
    <ModalShell title="My credits" onClose={onClose}>
      <div className="space-y-3">
        <div className="flex gap-2">
          {tabBtn('balances', 'Balances', Coins)}
          {tabBtn('history', 'History', History)}
          {tabBtn('rules', 'Rules', ScrollText)}
        </div>

        {!features.barCredits && !features.barTapCredits && (
          <Notice>Earning and using credits is paused right now. Your balances are kept.</Notice>
        )}

        {tab === 'balances' && (
          <div className="space-y-2">
            {liveCodes.map((r) => (
              <button
                key={r.id}
                onClick={() => setShowCode(r)}
                className="w-full text-left rounded-xl border border-copper bg-copper/10 px-3 py-2 cursor-pointer"
              >
                <div className="text-sm font-bold text-neutral-100 flex items-center gap-1.5">
                  <Ticket className="w-4 h-4 text-copper" /> Open code: {r.rewardName}
                </div>
                <div className="text-[11px] text-neutral-400">{r.barName} · tap to show it to staff</div>
              </button>
            ))}

            {(features.barTapCredits || bal.barTap > 0) && (
              <div className="rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2 flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-neutral-100">Bar Tap credits</div>
                  <div className="text-[11px] text-neutral-400">
                    Use at any partner bar{bal.barTapNextExpiry ? ` · next expiry ${formatDate(bal.barTapNextExpiry)}` : ''}
                  </div>
                </div>
                <div className="text-xl font-black text-tan">{bal.barTap}</div>
              </div>
            )}

            {barRows.length === 0 ? (
              <p className="text-sm text-neutral-400 py-3">No bar credits yet. Check in at a bar on Bar Tap to start earning.</p>
            ) : (
              barRows.map(([barId, b]) => (
                <div key={barId} className="rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2 flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-neutral-100 truncate">{b.barName}</div>
                    <div className="text-[11px] text-neutral-400">
                      Only at {b.barName}
                      {b.nextExpiry ? ` · next expiry ${formatDate(b.nextExpiry)}` : ''}
                    </div>
                  </div>
                  <div className="text-xl font-black text-tan">{b.balance}</div>
                </div>
              ))
            )}
            {expiredLots.length > 0 && (
              <p className="text-[11px] text-neutral-500">
                {expiredLots.reduce((s, l) => s + l.remaining, 0)} credit(s) expired and are no longer counted.
              </p>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-1.5">
            {history.length === 0 && <p className="text-sm text-neutral-400 py-3">Nothing yet.</p>}
            {history.map((h) => (
              <div key={h.id} className="flex items-center justify-between gap-2 border-b border-neutral-900 py-1.5">
                <div className="min-w-0">
                  <div className="text-xs text-neutral-200 truncate">{h.note}</div>
                  <div className="text-[10px] text-neutral-500">
                    {formatDate(h.at)}
                    {h.kind === 'bartap' ? ' · Bar Tap credit' : ''}
                    {h.amount > 0 && h.expiresAt ? ` · expires ${formatDate(h.expiresAt)}` : ''}
                  </div>
                </div>
                <div className={`text-sm font-black ${h.amount >= 0 ? 'text-emerald-300' : 'text-neutral-400'}`}>
                  {h.amount > 0 ? `+${h.amount}` : h.amount}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'rules' && (
          <ul className="space-y-2 text-sm text-neutral-300 list-disc pl-5">
            {CREDIT_RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
            <li>Full rules are in the Terms of Use, under “Check-ins and credits.”</li>
          </ul>
        )}
        <button className={`${btnSecondary} w-full`} onClick={onClose}>
          Close
        </button>
      </div>
      {showCode && (
        <RedeemCodeDialog
          redemptionId={showCode.id}
          code={showCode.code}
          expiresAtMs={showCode.expiresAt}
          rewardName={showCode.rewardName}
          barName={showCode.barName}
          isDrink={showCode.type === 'drink'}
          onClose={() => setShowCode(null)}
        />
      )}
    </ModalShell>
  );
};

export default MyCreditsModal;
