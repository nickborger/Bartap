import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { X } from 'lucide-react';
import { auth } from '../../firebase.ts';
import { CreditFeatures, FEATURES_OFF, subscribeToCreditFeatures } from '../../services/creditsService.ts';

/** The admin switches (config/features), live. All off until loaded. */
export function useCreditFeatures(): CreditFeatures {
  const [f, setF] = useState<CreditFeatures>(FEATURES_OFF);
  useEffect(() => subscribeToCreditFeatures(setF), []);
  return f;
}

/** The signed-in Firebase user's id, live. */
export function useAuthUid(): string | null {
  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);
  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid ?? null)), []);
  return uid;
}

/** Ticks every second, for countdowns. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export const formatDate = (msVal: number) =>
  msVal ? new Date(msVal).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';

export const formatCountdown = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const btnPrimary =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-copper hover:bg-tan text-ink text-sm font-black transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[44px]';
export const btnSecondary =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-100 text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[40px]';
export const inputCls =
  'w-full rounded-xl bg-neutral-950 border border-neutral-700 focus:border-copper outline-none px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500';

export const ModalShell: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  zClass?: string;
}> = ({ title, onClose, children, wide, zClass = 'z-[80]' }) => (
  <div
    className={`fixed inset-0 ${zClass} bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4`}
    role="dialog"
    aria-modal="true"
    aria-label={title}
    onClick={onClose}
  >
    <div
      className={`w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} max-h-[92dvh] overflow-y-auto bg-neutral-950 border border-neutral-800 rounded-t-3xl sm:rounded-3xl shadow-2xl`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="sticky top-0 bg-neutral-950/95 backdrop-blur border-b border-neutral-800 px-4 py-3 flex items-center justify-between gap-2 z-10">
        <h2 className="text-base font-black text-neutral-100">{title}</h2>
        <button onClick={onClose} className="p-2 rounded-xl hover:bg-neutral-800 text-neutral-300 cursor-pointer" aria-label="Close">
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="p-4">{children}</div>
    </div>
  </div>
);

export const Notice: React.FC<{ tone?: 'info' | 'error' | 'ok' | 'warn'; children: React.ReactNode }> = ({ tone = 'info', children }) => {
  const cls =
    tone === 'error'
      ? 'border-red-800 bg-red-950/50 text-red-200'
      : tone === 'ok'
        ? 'border-emerald-800 bg-emerald-950/40 text-emerald-200'
        : tone === 'warn'
          ? 'border-amber-700 bg-amber-950/40 text-amber-200'
          : 'border-neutral-800 bg-neutral-900/70 text-neutral-300';
  return <div className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${cls}`}>{children}</div>;
};
