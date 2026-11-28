import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  EyeOff,
  Mail,
  MapPin,
  MessageCircle,
  Tag,
  Video,
  VolumeX,
  Wine,
} from 'lucide-react';
import { FOUNDERS_TEXT, MINIMUM_AGE, OPERATOR_LOCATION, OPERATOR_NAME, PRIVACY_PATH, TERMS_PATH } from '../legal/legalConfig.ts';
import { friendlyAuthError, signInWithGoogle } from '../services/authService.ts';

/**
 * The first screen a signed-out visitor sees. The bar list stays hidden until they sign in.
 * Google sign-in uses the same signInWithGoogle() as the sign-in window; the email and
 * bar-owner buttons open that same sign-in window (AuthModal).
 */
interface WelcomePageProps {
  /** False until Firebase has said whether someone is already signed in. */
  authReady: boolean;
  /** Opens the existing sign-in window on the given tab. */
  onOpenAuth: (tab: 'user' | 'business') => void;
}

/** The first venue shown on the welcome page. Change the words here if you add more bars. */
const FIRST_VENUE = "Bowden's at CollegeTown";
const CITY = OPERATOR_LOCATION.split(',')[0];

/** A small tap-handle mark that sits next to the name. */
const TapMark: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <span
    aria-hidden="true"
    className={`${className} shrink-0 rounded-xl bg-gradient-to-br from-tan via-copper to-copper-dark flex items-center justify-center shadow-lg shadow-copper/20 ring-1 ring-tan/40`}
  >
    <Wine className="w-1/2 h-1/2 text-ink" strokeWidth={2.5} />
  </span>
);

const Logo: React.FC<{ className?: string }> = ({ className = 'text-5xl sm:text-6xl' }) => (
  <h1 className={`${className} font-black tracking-tight text-neutral-100`}>
    Bar <span className="text-copper">Tap</span>
  </h1>
);

/** Shown for a moment while Firebase checks for an existing sign-in, so no screen flashes. */
export const AppLoadingScreen: React.FC = () => (
  <div className="min-h-[100dvh] w-full bg-neutral-950 flex flex-col items-center justify-center gap-4">
    <Logo className="text-4xl" />
    <div className="w-6 h-6 rounded-full border-2 border-neutral-800 border-t-copper animate-spin" aria-label="Loading" />
  </div>
);

const GoogleIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-4 h-4" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

/**
 * A drawn picture of what a bar page looks like: a dim room, a copper glow and the
 * "video only" labels. It is an illustration, not a real feed, and shows no made-up numbers.
 */
const FeedPreview: React.FC = () => (
  <div aria-hidden="true" className="relative w-full max-w-sm mx-auto">
    <div className="absolute -inset-6 rounded-[2.5rem] bg-copper/20 blur-3xl" />
    <div className="relative rounded-[2rem] border border-neutral-800 bg-neutral-900/90 p-3 shadow-2xl shadow-black/60 backdrop-blur">
      {/* The "video" */}
      <div className="relative aspect-[4/3] overflow-hidden rounded-[1.4rem] bg-[#120f0d]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,rgba(201,155,114,0.45),transparent_55%),radial-gradient(ellipse_at_80%_70%,rgba(168,107,69,0.35),transparent_60%)]" />
        {/* Pendant lights */}
        <div className="absolute top-0 left-[18%] w-px h-[22%] bg-tan/40" />
        <div className="absolute top-[22%] left-[18%] -translate-x-1/2 w-5 h-5 rounded-full bg-tan shadow-[0_0_30px_12px_rgba(201,155,114,0.45)]" />
        <div className="absolute top-0 left-[50%] w-px h-[16%] bg-tan/40" />
        <div className="absolute top-[16%] left-[50%] -translate-x-1/2 w-4 h-4 rounded-full bg-tan shadow-[0_0_26px_10px_rgba(201,155,114,0.4)]" />
        <div className="absolute top-0 left-[80%] w-px h-[24%] bg-tan/40" />
        <div className="absolute top-[24%] left-[80%] -translate-x-1/2 w-5 h-5 rounded-full bg-tan shadow-[0_0_30px_12px_rgba(201,155,114,0.45)]" />
        {/* Back shelf with bottles */}
        <div className="absolute left-[8%] right-[8%] top-[48%] flex items-end justify-between">
          {[14, 20, 16, 22, 12, 18, 15, 21, 13, 19].map((h, i) => (
            <span
              key={i}
              className="w-[5%] rounded-t-sm bg-gradient-to-t from-copper-dark/70 to-tan/50"
              style={{ height: `${h * 1.6}px` }}
            />
          ))}
        </div>
        <div className="absolute left-[6%] right-[6%] top-[calc(48%+1px)] h-1 rounded bg-neutral-700/80" />
        {/* Bar counter */}
        <div className="absolute inset-x-0 bottom-0 h-[30%] bg-gradient-to-t from-black via-[#1d1612] to-[#2a1f19]" />
        <div className="absolute inset-x-[4%] bottom-[30%] h-1.5 rounded-full bg-gradient-to-r from-copper-dark via-tan to-copper-dark opacity-80" />
        {/* Labels */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-cream backdrop-blur">
          <Video className="w-3 h-3 text-tan" />
          Live view
        </div>
        <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-semibold text-neutral-200 backdrop-blur">
          <VolumeX className="w-3 h-3" />
          No sound
        </div>
      </div>
      {/* Venue row */}
      <div className="flex items-center justify-between gap-3 px-2 pt-3 pb-1">
        <div className="min-w-0 text-left">
          <div className="truncate text-sm font-bold text-neutral-100">{FIRST_VENUE}</div>
          <div className="flex items-center gap-1 text-[11px] text-neutral-400">
            <MapPin className="w-3 h-3 text-copper" />
            {CITY}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-700 bg-neutral-950">
            <Tag className="w-3.5 h-3.5 text-tan" />
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-700 bg-neutral-950">
            <MessageCircle className="w-3.5 h-3.5 text-tan" />
          </span>
        </div>
      </div>
    </div>
  </div>
);

const FEATURES = [
  {
    icon: Video,
    title: 'Live video',
    text: "See the room before you go. Video only, with no sound, and it's never recorded.",
  },
  {
    icon: Tag,
    title: 'Specials and deals',
    text: "Tonight's drink specials and events, straight from the bar.",
  },
  {
    icon: MessageCircle,
    title: 'Live chat',
    text: 'Each bar has its own chat room. Ask what the crowd is like.',
  },
  {
    icon: Wine,
    title: 'Free for you',
    text: 'No paywall on the feeds. Bar Tap is free for everyone who goes out.',
  },
];

const STEPS = [
  { title: 'Sign in', text: 'Use Google or your email. It takes a few seconds.' },
  { title: 'Pick a bar', text: 'Browse the bars near you and their specials.' },
  { title: 'See the room', text: 'Watch the live view, then head out.' },
];

export const WelcomePage: React.FC<WelcomePageProps> = ({ authReady, onOpenAuth }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setBusy(true);
    setError(null);
    try {
      // When this finishes, the app notices the sign-in and shows the bars.
      await signInWithGoogle();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-neutral-950 text-neutral-100 flex flex-col font-sans relative overflow-hidden">
      {/* Background: copper glows and a faint grid that fades out */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-48 left-1/2 -translate-x-1/2 w-[900px] h-[700px] rounded-full bg-copper/15 blur-3xl" />
        <div className="absolute top-[40%] -right-40 w-[480px] h-[480px] rounded-full bg-tan/10 blur-3xl" />
        <div className="absolute bottom-0 -left-40 w-[420px] h-[420px] rounded-full bg-copper-dark/15 blur-3xl" />
        <div className="absolute inset-0 opacity-[0.07] bg-[linear-gradient(to_right,#c99b72_1px,transparent_1px),linear-gradient(to_bottom,#c99b72_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
      </div>

      {/* Top bar */}
      <header className="relative z-10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <TapMark className="w-8 h-8" />
            <span className="text-lg font-black tracking-tight">
              Bar <span className="text-copper">Tap</span>
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-copper/40 bg-copper/10 text-[11px] font-bold uppercase tracking-wider text-tan">
            <span className="relative flex w-1.5 h-1.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-copper opacity-75 animate-ping" />
              <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-copper" />
            </span>
            Live in {CITY}
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1" data-testid="welcome-page">
        {/* Hero */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-6 pb-14 lg:pt-14 lg:pb-20 grid lg:grid-cols-[1.05fr_1fr] gap-12 lg:gap-16 items-center">
          <div className="text-center lg:text-left">
            <Logo className="sr-only" />
            <h2 className="text-[2.6rem] leading-[1.05] sm:text-6xl lg:text-[4.25rem] font-black tracking-tight text-neutral-100">
              See the room
              <br />
              <span className="bg-gradient-to-r from-tan via-copper to-tan bg-clip-text text-transparent">before you go.</span>
            </h2>

            <p className="mt-5 text-base sm:text-lg text-neutral-300 leading-relaxed max-w-md mx-auto lg:mx-0">
              See which bars are busy right now, with live video, specials and chat.
            </p>

            {/* Sign-in card */}
            <div className="mt-8 w-full max-w-md mx-auto lg:mx-0 p-5 sm:p-6 rounded-3xl bg-neutral-900/80 border border-neutral-800 shadow-2xl shadow-black/50 backdrop-blur space-y-3 text-center">
              {!authReady ? (
                <div className="text-xs text-neutral-400 py-3">Checking your sign-in…</div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleGoogle}
                    disabled={busy}
                    className="group w-full py-3.5 bg-gradient-to-r from-copper to-copper-dark hover:from-tan hover:to-copper text-ink font-black text-sm rounded-2xl transition shadow-lg shadow-copper/20 ring-1 ring-tan/30 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-wait"
                  >
                    <span className="w-6 h-6 rounded-full bg-cream flex items-center justify-center">
                      <GoogleIcon />
                    </span>
                    <span>{busy ? 'Signing in…' : 'Sign in with Google'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenAuth('user')}
                    className="w-full py-3 bg-neutral-950/80 hover:bg-neutral-800 border border-neutral-700 text-neutral-100 font-bold text-xs rounded-2xl transition cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Mail className="w-4 h-4 text-neutral-400" />
                    Sign in with email
                  </button>

                  {error && (
                    <p role="alert" className="text-xs text-red-300 bg-red-950/40 border border-red-900/60 rounded-xl px-3 py-2">
                      {error}
                    </p>
                  )}
                </>
              )}

              <p className="text-[11px] text-neutral-400 leading-relaxed pt-1">
                By continuing, you confirm you're {MINIMUM_AGE} or older and agree to Bar Tap's{' '}
                <a href={TERMS_PATH} target="_blank" rel="noopener" className="text-neutral-300 underline hover:text-white">
                  Terms of Use
                </a>{' '}
                and{' '}
                <a href={PRIVACY_PATH} target="_blank" rel="noopener" className="text-neutral-300 underline hover:text-white">
                  Privacy Policy
                </a>
                .
              </p>
            </div>

            {/* First venue */}
            <div className="mt-6 inline-flex items-center gap-2 text-sm text-neutral-300">
              <MapPin className="w-4 h-4 text-copper" />
              <span>
                First venue: <span className="font-bold text-neutral-100">{FIRST_VENUE}</span>
              </span>
            </div>
          </div>

          <FeedPreview />
        </section>

        {/* Trust strip */}
        <section className="border-y border-neutral-800/80 bg-neutral-900/40">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-4 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-xs sm:text-sm text-neutral-300">
            <span className="flex items-center gap-2">
              <VolumeX className="w-4 h-4 text-copper" /> No sound on any feed
            </span>
            <span className="flex items-center gap-2">
              <EyeOff className="w-4 h-4 text-copper" /> Never recorded
            </span>
            <span className="flex items-center gap-2">
              <Wine className="w-4 h-4 text-copper" /> Free for drinkers
            </span>
          </div>
        </section>

        {/* Features */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 py-14 lg:py-20">
          <div className="text-center max-w-xl mx-auto">
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-copper">What you get</div>
            <h3 className="mt-2 text-2xl sm:text-3xl font-black tracking-tight">Everything you need to pick tonight's spot</h3>
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li
                key={title}
                className="group rounded-3xl border border-neutral-800 bg-neutral-900/60 p-5 text-left transition hover:border-copper/50 hover:bg-neutral-900"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-copper/15 ring-1 ring-copper/30">
                  <Icon className="w-5 h-5 text-tan" />
                </span>
                <div className="mt-4 font-bold text-neutral-100">{title}</div>
                <p className="mt-1.5 text-sm text-neutral-400 leading-relaxed">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* How it works */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-14 lg:pb-20">
          <ol className="grid gap-4 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex items-start gap-4 rounded-3xl border border-neutral-800/80 p-5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-tan to-copper text-sm font-black text-ink">
                  {i + 1}
                </span>
                <div className="text-left">
                  <div className="font-bold text-neutral-100">{s.title}</div>
                  <p className="mt-1 text-sm text-neutral-400">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Bar owners */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-16 lg:pb-24">
          <div className="relative overflow-hidden rounded-[2rem] border border-copper/30 bg-gradient-to-br from-neutral-900 via-neutral-900 to-[#2b2019] p-6 sm:p-10">
            <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 w-72 h-72 rounded-full bg-copper/20 blur-3xl" />
            <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 text-center lg:text-left">
              <div className="max-w-xl">
                <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-copper">
                  <Building2 className="w-4 h-4" /> For bar owners
                </div>
                <h3 className="mt-2 text-2xl sm:text-3xl font-black tracking-tight">Show people your room tonight</h3>
                <p className="mt-2 text-sm sm:text-base text-neutral-300 leading-relaxed">
                  Stream from cameras you already have where possible. Post your specials and events, and answer your reviews, all from one place.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenAuth('business')}
                disabled={!authReady}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl border border-copper/60 bg-neutral-950/70 text-sm font-bold text-cream hover:bg-copper hover:text-ink transition cursor-pointer disabled:opacity-50 disabled:cursor-wait"
              >
                <Building2 className="w-4 h-4" />
                Own a bar? Business sign-in
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-neutral-800/80 py-6 text-xs text-neutral-500">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <TapMark className="w-5 h-5 rounded-md" />
            <span>
              © {new Date().getFullYear()} {OPERATOR_NAME} · {OPERATOR_LOCATION}
              <span className="block text-neutral-400 mt-0.5">
                Founded by <span className="text-tan font-semibold">{FOUNDERS_TEXT}</span>
              </span>
            </span>
          </span>
          <span className="flex items-center gap-4">
            <a href={PRIVACY_PATH} className="text-neutral-400 hover:text-white">
              Privacy Policy
            </a>
            <a href={TERMS_PATH} className="text-neutral-400 hover:text-white">
              Terms of Use
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
};
