/**
 * Demo feed: a looping sample video for a clearly labeled demo listing
 * (for example "Bar Tap Demo Bar"). It is not a real camera and not live from
 * a real place, so everywhere it shows it says "Demo" instead of "Live".
 *
 * The sample clips ship with the website in /demo/ (public/demo/ in the project):
 * The Line, Live Stage and Main Bar. To remove the demo later: delete the demo bar
 * in Admin, or clear the camera's "Demo video link" field.
 */
import type { BarLocation, CameraAngle } from '../types.ts';

/** The main sample clip bundled with the site (free stock footage, no sound). */
export const DEFAULT_DEMO_VIDEO_URL = '/demo/demo-bar-loop.mp4';

export interface DemoSampleVideo {
  key: string;
  /** Shown in the Admin picker. */
  label: string;
  url: string;
  poster: string;
  viewName: string;
  locationLabel: string;
  viewType: CameraAngle['viewType'];
}

/**
 * The three sample clips bundled with the site (public/demo/). Free stock footage
 * (Pexels and Pixabay licenses: free for commercial use, no credit required), sound removed.
 * Sources are listed in public/demo/README.txt.
 */
export const DEMO_SAMPLE_VIDEOS: DemoSampleVideo[] = [
  {
    key: 'line',
    label: 'The Line (crowd outside)',
    url: '/demo/demo-line-loop.mp4',
    poster: '/demo/demo-line-poster.jpg',
    viewName: 'The Line',
    locationLabel: 'Front entrance',
    viewType: 'entrance',
  },
  {
    key: 'stage',
    label: 'Live Stage (band and crowd)',
    url: '/demo/demo-stage-loop.mp4',
    poster: '/demo/demo-stage-poster.jpg',
    viewName: 'Live Stage',
    locationLabel: 'Stage',
    viewType: 'stage',
  },
  {
    key: 'bar',
    label: 'Main Bar (busy bar)',
    url: DEFAULT_DEMO_VIDEO_URL,
    poster: '/demo/demo-bar-poster.jpg',
    viewName: 'Main Bar',
    locationLabel: 'Main bar',
    viewType: 'main_bar',
  },
];

/** The still image to show while a bundled sample clip loads (empty for other links). */
export function demoPosterFor(url: string): string {
  return DEMO_SAMPLE_VIDEOS.find((v) => v.url === url)?.poster || '';
}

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
