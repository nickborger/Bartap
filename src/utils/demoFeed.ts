/**
 * Demo feed: a looping sample video for a clearly labeled demo listing
 * (for example "Bar Tap Demo Bar"). It is not a real camera and not live from
 * a real place, so everywhere it shows it says "Demo" instead of "Live".
 *
 * The sample clip ships with the website at /demo/demo-bar-loop.mp4
 * (public/demo/ in the project). To remove the demo later: delete the demo bar
 * in Admin, or clear the camera's "Demo video link" field.
 */
import type { BarLocation, CameraAngle } from '../types.ts';

/** The sample clip bundled with the site (Pixabay, free for commercial use, no sound). */
export const DEFAULT_DEMO_VIDEO_URL = '/demo/demo-bar-loop.mp4';

/** Only plain web links or links on this site are allowed. */
export function cleanDemoVideoUrl(raw: string | undefined): string {
  const url = (raw || '').trim();
  if (!url) return '';
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  if (/^https:\/\/[^\s]+$/i.test(url)) return url;
  return '';
}

export function isDemoCamera(camera: CameraAngle | undefined | null): boolean {
  return !!camera && !!cleanDemoVideoUrl(camera.demoVideoUrl);
}

/** A bar is a demo listing when any of its cameras plays a demo video. */
export function isDemoBar(bar: Pick<BarLocation, 'cameras'> | undefined | null): boolean {
  return !!bar && Array.isArray(bar.cameras) && bar.cameras.some(isDemoCamera);
}
