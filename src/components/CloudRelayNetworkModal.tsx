import React from 'react';
import { Camera, Radio, X } from 'lucide-react';
import { BarLocation } from '../types.ts';
import { useRelayStatus } from '../services/relayService.ts';

interface CloudRelayNetworkModalProps {
  isOpen: boolean;
  onClose: () => void;
  bars: BarLocation[];
  onSelectBarFeed?: (bar: BarLocation, cameraIndex?: number) => void;
}

/** One bar's cameras, with what the camera relay really reports right now. */
const BarCameraRows: React.FC<{ bar: BarLocation; onOpen?: (bar: BarLocation, index: number) => void }> = ({ bar, onOpen }) => {
  const cams = bar.cameras || [];
  const isDemoBar = cams.length > 0 && cams.every((c) => !!c.demoVideoUrl);
  const status = useRelayStatus(isDemoBar ? undefined : bar.id, 15000);
  return (
    <li className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 min-w-0">
      <div className="text-sm font-bold text-white break-words">{bar.name}</div>
      <ul className="mt-2 space-y-1.5">
        {cams.map((cam, i) => {
          const off = cam.status === 'STANDBY';
          const demo = !!cam.demoVideoUrl;
          const live = !demo && !off && !!status.cameras[cam.id]?.live;
          const state = off ? 'Off' : demo ? 'Sample' : live ? 'Live' : status.loaded ? (status.reachable ? 'Offline' : 'No status') : '…';
          return (
            <li key={cam.id}>
              <button
                onClick={() => onOpen?.(bar, i)}
                className="w-full text-left flex items-center gap-2 p-2 rounded-xl hover:bg-neutral-900 cursor-pointer min-w-0"
              >
                <Camera className="w-3.5 h-3.5 text-copper shrink-0" />
                <span className="min-w-0 flex-1 text-xs text-neutral-200 truncate" title={cam.name}>{cam.name}</span>
                <span
                  className={`shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    live ? 'bg-copper text-ink font-bold' : 'bg-neutral-800 text-neutral-300'
                  }`}
                >
                  {state}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </li>
  );
};

/** Lists the cameras on Bar Tap and whether each one is streaming. No made-up network stats. */
export const CloudRelayNetworkModal: React.FC<CloudRelayNetworkModalProps> = ({ isOpen, onClose, bars, onSelectBarFeed }) => {
  if (!isOpen) return null;
  const withCams = bars.filter((b) => (b.cameras || []).length > 0);
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-neutral-900 border border-neutral-700 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Live cameras"
      >
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-neutral-800">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Radio className="w-4 h-4 text-copper shrink-0" />
              <span>Live cameras</span>
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">Video only, no sound, nothing recorded. Tap a camera to watch.</p>
          </div>
          <button onClick={onClose} className="shrink-0 p-1 text-neutral-400 hover:text-white cursor-pointer" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {withCams.length === 0 ? (
            <div className="p-4 rounded-2xl border border-dashed border-neutral-800 text-xs text-neutral-400 text-center">
              No venue has a camera set up yet.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {withCams.map((b) => (
                <BarCameraRows
                  key={b.id}
                  bar={b}
                  onOpen={(bar, i) => {
                    onSelectBarFeed?.(bar, i);
                    onClose();
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default CloudRelayNetworkModal;
