import React, { useState } from 'react';
import { Loader2, MapPin, QrCode } from 'lucide-react';
import { apiCheckIn, CheckInResult } from '../../services/creditsService.ts';
import { ModalShell, Notice, btnPrimary, inputCls } from './creditsUi.tsx';

interface Props {
  barId: string;
  barName: string;
  /** Filled in when the guest scanned the bar's QR code. */
  initialCode?: string;
  onClose: () => void;
}

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser can’t share your location, so you can’t check in here.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, (err) => {
      if (err.code === err.PERMISSION_DENIED) {
        reject(
          new Error(
            'Bar Tap needs your location to check you in. On iPhone: Settings → Privacy & Security → Location Services → Safari Websites → While Using the App, then try again.',
          ),
        );
      } else if (err.code === err.TIMEOUT) {
        reject(new Error('Finding your location took too long. Try again.'));
      } else {
        reject(new Error('Couldn’t find your location. Try again.'));
      }
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}

const CheckInDialog: React.FC<Props> = ({ barId, barName, initialCode, onClose }) => {
  const [code, setCode] = useState((initialCode || '').replace(/\D/g, '').slice(0, 6));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckInResult | null>(null);

  const submit = async () => {
    setError(null);
    if (!/^\d{6}$/.test(code)) {
      setError('Type the 6 numbers shown on the bar’s check-in screen, or scan its QR code with your camera.');
      return;
    }
    setBusy(true);
    try {
      const pos = await getPosition();
      const res = await apiCheckIn({
        barId,
        code,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check-in failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title={`Check in at ${barName}`} onClose={onClose} zClass="z-[90]">
      {result ? (
        <div className="space-y-3 text-center">
          <div className="text-4xl">✓</div>
          <p className="text-lg font-black text-neutral-100">You’re checked in at {result.barName}.</p>
          {result.earned.bar > 0 && (
            <p className="text-sm text-tan font-bold">
              +{result.earned.bar} {result.barName} credit{result.earned.bar === 1 ? '' : 's'}
            </p>
          )}
          {result.earned.bartap > 0 && (
            <p className="text-sm text-tan font-bold">
              +{result.earned.bartap} Bar Tap credit{result.earned.bartap === 1 ? '' : 's'}
            </p>
          )}
          {result.barTapPaused && <Notice tone="warn">Bar Tap credits are paused for the rest of this month, so none were added.</Notice>}
          {result.earned.bar === 0 && result.earned.bartap === 0 && !result.barTapPaused && (
            <Notice>Credits aren’t being given out right now, but your check-in counts.</Notice>
          )}
          <p className="text-xs text-neutral-400">
            You can check in at {result.checkInsLeftTonight} more bar{result.checkInsLeftTonight === 1 ? '' : 's'} tonight. Credits expire 12 months after you earn them.
          </p>
          <button className={`${btnPrimary} w-full`} onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <ol className="space-y-2 text-sm text-neutral-300">
            <li className="flex gap-2">
              <QrCode className="w-4 h-4 text-copper shrink-0 mt-0.5" />
              <span>Scan the QR code on the bar’s check-in screen with your camera, or type the 6 numbers under it.</span>
            </li>
            <li className="flex gap-2">
              <MapPin className="w-4 h-4 text-copper shrink-0 mt-0.5" />
              <span>Allow location when asked. You need to be at the bar (within about 100 meters). Your location is only used to check you in.</span>
            </li>
          </ol>
          <label className="block">
            <span className="text-xs font-bold text-neutral-400">Check-in code</span>
            <input
              className={`${inputCls} mt-1 text-center text-2xl tracking-[0.4em] font-black`}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              aria-label="Check-in code"
            />
          </label>
          {error && <Notice tone="error">{error}</Notice>}
          <button className={`${btnPrimary} w-full`} onClick={submit} disabled={busy}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
            {busy ? 'Checking…' : 'Check in'}
          </button>
          <p className="text-[11px] text-neutral-500">One check-in per bar per night, up to 3 bars a night. Bar owners only see counts, never who checked in.</p>
        </div>
      )}
    </ModalShell>
  );
};

export default CheckInDialog;
