import React, { useEffect, useRef, useState } from 'react';
import { BarLocation } from '../types.ts';
import { relayPath, useRelayStatus } from '../services/relayService.ts';
import { RelayVideo, RelayVideoState } from './RelayVideo.tsx';
import { cleanDemoVideoUrl, demoPosterFor } from '../utils/demoFeed.ts';

interface CardFeedProps {
  bar: BarLocation;
  /** Extra classes for the photo / video (for example a hover zoom). */
  className?: string;
  /** Tells the card whether real live video is playing, so it only says "Live" when it is. */
  onLiveChange?: (live: boolean) => void;
}

/**
 * The picture at the top of a bar's card on the main page.
 * - Demo listing: plays its sample clip on a loop, muted (the card's own badge says it's a sample).
 * - Real bar with a camera streaming right now: plays the real live video, muted.
 * - Otherwise: the bar's photo, as before.
 * Video only starts while the card is on screen, to save data and battery.
 */
export const CardFeed: React.FC<CardFeedProps> = ({ bar, className = '', onLiveChange }) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [onScreen, setOnScreen] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [videoState, setVideoState] = useState<RelayVideoState>('connecting');

  const cam = bar.cameras.find((c) => c.status !== 'STANDBY');
  const demoUrl = cam ? cleanDemoVideoUrl(cam.demoVideoUrl) : '';
  const isDemo = !!demoUrl;
  const status = useRelayStatus(isDemo || !cam || !onScreen ? undefined : bar.id);
  const relayLive = !isDemo && !!cam && !!status.cameras[cam.id]?.live;

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setOnScreen(true);
      return;
    }
    const io = new IntersectionObserver((entries) => setOnScreen(entries.some((e) => e.isIntersecting)), {
      rootMargin: '200px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const showDemo = isDemo && onScreen && videoState !== 'failed';
  const showRelay = relayLive && onScreen;
  const realLivePlaying = showRelay && videoState === 'playing';

  useEffect(() => {
    onLiveChange?.(realLivePlaying);
  }, [realLivePlaying, onLiveChange]);

  return (
    <div ref={boxRef} className="absolute inset-0">
      {/* The photo sits underneath, so there's never a blank box while video loads */}
      {!imageError && bar.image ? (
        <img
          src={bar.image}
          alt={`${bar.name} Tallahassee`}
          referrerPolicy="no-referrer"
          onError={() => setImageError(true)}
          className={`absolute inset-0 w-full h-full object-cover ${className}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-neutral-900 via-neutral-800/40 to-neutral-950" />
      )}

      {showDemo && (
        <DemoLoop key={demoUrl} src={demoUrl} className={className} onState={setVideoState} />
      )}

      {showRelay && (
        <div className={`absolute inset-0 ${videoState === 'playing' ? '' : 'opacity-0'}`}>
          <RelayVideo key={`${bar.id}/${cam!.id}`} path={relayPath(bar.id, cam!.id)} onState={setVideoState} />
        </div>
      )}
    </div>
  );
};

/** Muted, inline, looping sample clip. Set on the element too, so Safari and Chrome autoplay it. */
const DemoLoop: React.FC<{ src: string; className: string; onState: (s: RelayVideoState) => void }> = ({
  src,
  className,
  onState,
}) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.play().catch(() => undefined);
  }, [src]);
  return (
    <video
      ref={ref}
      src={src}
      poster={demoPosterFor(src) || undefined}
      className={`absolute inset-0 w-full h-full object-cover bg-black transition-opacity ${playing ? 'opacity-100' : 'opacity-0'} ${className}`}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      disablePictureInPicture
      onPlaying={() => {
        setPlaying(true);
        onState('playing');
      }}
      onError={() => onState('failed')}
      data-testid="card-demo-video"
    />
  );
};
