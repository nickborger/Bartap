import React, { useEffect, useRef, useState } from 'react';
import { Eye, Maximize2, Minimize2, Radio, Server, VideoOff, VolumeX } from 'lucide-react';
import { CameraAngle } from '../types.ts';
import { relayPath, useRelayStatus } from '../services/relayService.ts';
import { RelayVideo, RelayVideoState } from './RelayVideo.tsx';
import { cleanDemoVideoUrl, demoPosterFor } from '../utils/demoFeed.ts';
import { PUBLIC_VIEWER_THRESHOLD, useAnalyticsAccess, useLiveViewerCount, useWatchPresence, viewerCountLabel } from '../services/analyticsService.ts';

interface LiveCameraCanvasProps {
  /** Needed to find the camera's stream on the relay. */
  barId: string;
  barName: string;
  camera: CameraAngle;
  baseImage: string;
  isCompact?: boolean;
  onFullscreenToggle?: () => void;
  isFullscreen?: boolean;
  onOpenRelayModal?: () => void;
  /** Count this player as someone watching the bar (patron screens only, not owner previews). */
  countAsViewer?: boolean;
}

/**
 * The live camera player. Plays the real stream from the Bar Tap camera relay
 * when the bar's camera is sending one, and shows a calm "offline" card when it
 * isn't. (The name is kept from the old simulated canvas so nothing else changes.)
 */
export const LiveCameraCanvas: React.FC<LiveCameraCanvasProps> = ({
  barId,
  barName,
  camera,
  baseImage,
  isCompact = false,
  onFullscreenToggle,
  isFullscreen = false,
  onOpenRelayModal,
  countAsViewer = false,
}) => {
  const turnedOff = camera?.status === 'STANDBY';
  // Demo listing: a looping sample video instead of a real camera (see utils/demoFeed.ts).
  const demoUrl = camera && !turnedOff ? cleanDemoVideoUrl(camera.demoVideoUrl) : '';
  const isDemo = !!demoUrl;
  const status = useRelayStatus(isDemo ? undefined : barId);
  const [videoState, setVideoState] = useState<RelayVideoState>('connecting');

  const relayLive = !isDemo && !!camera && !turnedOff && !!status.cameras[camera.id]?.live;
  const showVideo = isDemo ? videoState !== 'failed' : relayLive && videoState !== 'failed';
  // Real people watching this bar right now (Realtime Database presence). Nothing is shown while
  // the feed is offline. The public sees the number only from PUBLIC_VIEWER_THRESHOLD up;
  // the bar's owner and the admin always see the exact number.
  useWatchPresence(barId, countAsViewer && showVideo);
  const liveCount = useLiveViewerCount(barId, showVideo);
  const access = useAnalyticsAccess(barId, showVideo);
  const viewerLabel = showVideo ? viewerCountLabel(liveCount, access.canSee) : null;

  let offlineTitle = 'Camera offline';
  let offlineText = 'This camera isn’t streaming right now. Check back soon.';
  if (!camera) {
    offlineTitle = 'No cameras yet';
    offlineText = `${barName} hasn’t connected a camera yet.`;
  } else if (turnedOff) {
    offlineTitle = 'Camera turned off';
    offlineText = `${barName} has this camera turned off right now.`;
  } else if (isDemo) {
    offlineTitle = 'Can’t load the sample video';
    offlineText = 'This demo listing plays a sample video, and it couldn’t load on this network.';
  } else if (!status.loaded) {
    offlineTitle = 'Checking camera…';
    offlineText = '';
  } else if (!status.reachable) {
    offlineText = 'Live video is taking a break. Try again in a minute.';
  } else if (relayLive && videoState === 'failed') {
    offlineTitle = 'Can’t load the video';
    offlineText = 'The camera is on, but the video couldn’t load on this network. Retrying…';
  }

  return (
    <div
      className={`relative w-full overflow-hidden bg-black select-none ${
        isFullscreen ? 'h-[70vh] sm:h-[78vh]' : isCompact ? 'aspect-video' : 'aspect-video'
      }`}
      data-testid="live-camera"
      data-live={showVideo ? 'yes' : 'no'}
    >
      {isDemo && (
        <DemoVideo key={`${barId}/${camera.id}/${demoUrl}`} src={demoUrl} onState={setVideoState} />
      )}

      {relayLive && (
        <RelayVideo
          key={`${barId}/${camera.id}`}
          path={relayPath(barId, camera.id)}
          onState={setVideoState}
        />
      )}

      {!showVideo && (
        <div className="absolute inset-0">
          {baseImage && (
            <img src={baseImage} alt="" className="absolute inset-0 w-full h-full object-cover opacity-25 blur-sm scale-105" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/70 to-black/90" />
          <div className="relative h-full flex flex-col items-center justify-center text-center px-6 pt-8 pb-12">
            <div className="hidden min-[360px]:flex shrink-0 w-12 h-12 rounded-full border border-copper/50 bg-black/60 flex items-center justify-center mb-3">
              <VideoOff className="w-5 h-5 text-copper" />
            </div>
            <div className={`font-black text-neutral-100 ${isCompact ? 'text-sm' : 'text-base'}`} data-testid="camera-offline">
              {offlineTitle}
            </div>
            {offlineText && !isCompact && <p className="text-xs text-neutral-400 mt-1 max-w-xs line-clamp-2">{offlineText}</p>}
          </div>
        </div>
      )}

      {/* Top overlay: live badge + camera name */}
      <div className="absolute top-0 inset-x-0 p-3 flex items-start justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent pointer-events-none">
        <div className="flex items-center gap-2 min-w-0">
          {isDemo ? (
            <span
              className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-300 text-ink text-[10px] font-black uppercase tracking-wider"
              data-testid="demo-badge"
            >
              Demo feed – sample video
            </span>
          ) : showVideo && videoState === 'playing' ? (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-copper text-ink text-[10px] font-black uppercase tracking-wider">
              <Radio className="w-3 h-3 animate-pulse" /> Live
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-md bg-neutral-800/90 text-neutral-300 text-[10px] font-bold uppercase tracking-wider">
              {showVideo ? 'Connecting' : 'Offline'}
            </span>
          )}
          {camera && (
            <span className="text-xs font-bold text-white truncate drop-shadow">
              {camera.name}
              {!isCompact && camera.locationLabel ? <span className="text-neutral-300 font-normal"> · {camera.locationLabel}</span> : null}
            </span>
          )}
        </div>
        {viewerLabel && (
          <span
            className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/60 border border-neutral-800 text-[11px] text-neutral-100 font-bold drop-shadow shrink-0"
            data-testid="viewer-count"
            title={access.canSee ? `Exact count for you. Viewers see it from ${PUBLIC_VIEWER_THRESHOLD} up.` : 'People watching right now'}
          >
            <Eye className="w-3.5 h-3.5 text-tan" /> {viewerLabel}
          </span>
        )}
      </div>

      {/* Bottom controls */}
      <div className="absolute bottom-0 inset-x-0 p-3 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent">
        <div className="text-[10px] text-neutral-400 truncate min-w-0">
          {isDemo ? `${barName} · Sample video, not a real venue or a live camera` : barName}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {showVideo && (
            <span className="p-1.5 rounded-lg bg-black/60 border border-neutral-800 text-neutral-500" title={isDemo ? 'Sample video with no sound.' : 'Video only. Bar Tap cameras never carry sound.'}>
              <VolumeX className="w-4 h-4" />
            </span>
          )}
          {onOpenRelayModal && !isCompact && (
            <button
              onClick={onOpenRelayModal}
              className="p-1.5 rounded-lg bg-black/60 border border-neutral-700 text-neutral-200 hover:text-white cursor-pointer"
              title="About Bar Tap live cameras"
            >
              <Server className="w-4 h-4" />
            </button>
          )}
          {onFullscreenToggle && (
            <button
              onClick={onFullscreenToggle}
              className="p-1.5 rounded-lg bg-black/60 border border-neutral-700 text-neutral-200 hover:text-white cursor-pointer"
              title={isFullscreen ? 'Smaller' : 'Bigger'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Demo listings only: plays the sample clip on a loop, muted, inline (so iPhones
 * autoplay it). It never claims to be live; the badge above says it is a sample.
 */
const DemoVideo: React.FC<{ src: string; onState: (s: RelayVideoState) => void }> = ({ src, onState }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    onState('connecting');
    // iPhone Safari autoplays only muted, inline video; set it on the element itself too.
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.play().catch(() => undefined);
  }, [src, onState]);
  return (
    <div className="relative w-full h-full bg-black">
      <video
        ref={ref}
        src={src}
        poster={demoPosterFor(src) || undefined}
        className="w-full h-full object-cover bg-black"
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        onPlaying={() => onState('playing')}
        onError={() => onState('failed')}
        data-testid="demo-video"
      />
    </div>
  );
};
