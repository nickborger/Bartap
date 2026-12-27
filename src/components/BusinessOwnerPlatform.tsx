import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  DollarSign,
  Eye,
  EyeOff,
  FileText,
  Gift,
  LogOut,
  MessageSquare,
  Music,
  Plus,
  QrCode,
  Save,
  Send,
  Star,
  Tag,
  Pencil,
  Trash2,
  TrendingUp,
  UtensilsCrossed,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AuditLogItem, BarLocation, BusinessOwnerProfile, DrinkSpecial, Review, VenueEvent } from '../types.ts';
import { LiveCameraCanvas } from './LiveCameraCanvas.tsx';
import { CameraSetupPanel } from './CameraSetupPanel.tsx';
import { VenueAnalytics } from './VenueAnalytics.tsx';
import OwnerCreditTools from './credits/OwnerCreditTools.tsx';
import { auth } from '../firebase.ts';
import { nightKey as analyticsNightKey, totalNights, useLiveViewerCount, useVenueAnalytics } from '../services/analyticsService.ts';
import { CheckInDay, nightKey as checkInNightKey, nightsAgo, subscribeToCheckInDays } from '../services/creditsService.ts';
import { SocialLinksEditor } from './SocialLinks.tsx';
import { MenuEditor } from './MenuEditor.tsx';
import { eventDateText, eventTimeLabel, parseDay } from '../utils/eventSchedule.ts';
import { SOCIAL_LABELS, SocialPlatform, normalizeSocialDrafts, socialDraftsFrom } from '../utils/socialLinks.ts';

interface BusinessOwnerPlatformProps {
  owner: BusinessOwnerProfile;
  bars: BarLocation[];
  onUpdateBar: (updatedBar: BarLocation) => void;
  onSignOut: () => void;
  onPreviewAsPatron: (barId: string) => void;
}

type TabId = 'overview' | 'specials' | 'menu' | 'hours_events' | 'cameras' | 'analytics' | 'checkins' | 'reviews' | 'profile' | 'account';

/** Example entries the old Business Suite made up. They may still be saved on a bar, so never show them. */
const SEEDED_LOG_IDS = new Set(['log-1', 'log-2', 'log-3']);
const isSeededEvent = (barId: string, ev: VenueEvent) => ev.id === `event-${barId}-1` || ev.id === `event-${barId}-2`;

const nowLabel = () =>
  new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const card = 'bg-neutral-900 border border-neutral-800 rounded-3xl p-4 sm:p-5 min-w-0';
const input =
  'w-full min-w-0 px-3 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-sm sm:text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-copper';
const label = 'text-xs font-semibold text-neutral-300';

const StatCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  source: string;
  testId?: string;
}> = ({ icon, title, value, sub, source, testId }) => (
  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3 sm:p-4 min-w-0 flex flex-col" data-testid={testId}>
    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-400 min-w-0">
      <span className="shrink-0 text-copper">{icon}</span>
      <span className="truncate">{title}</span>
    </div>
    <div className="text-xl sm:text-2xl font-black text-white mt-1 tabular-nums break-words">{value}</div>
    <div className="text-[11px] text-neutral-400 mt-0.5 break-words">{sub}</div>
    <div className="mt-auto pt-2 text-[10px] text-neutral-500 break-words">{source}</div>
  </div>
);

const EmptyNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="p-4 rounded-2xl border border-dashed border-neutral-800 text-xs text-neutral-400 text-center break-words">{children}</div>
);

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4">
    <div className="bg-neutral-900 border border-neutral-700 rounded-3xl p-4 sm:p-6 w-full max-w-md shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto overscroll-contain">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-bold text-white min-w-0 break-words">{title}</h3>
        <button onClick={onClose} className="shrink-0 p-1 text-neutral-400 hover:text-white cursor-pointer" aria-label="Close">
          <X className="w-5 h-5" />
        </button>
      </div>
      {children}
    </div>
  </div>
);

export const BusinessOwnerPlatform: React.FC<BusinessOwnerPlatformProps> = ({
  owner,
  bars,
  onUpdateBar,
  onSignOut,
  onPreviewAsPatron,
}) => {
  const [selectedBarId, setSelectedBarId] = useState<string>(() => {
    if (owner.primaryBarId && bars.some((b) => b.id === owner.primaryBarId)) return owner.primaryBarId;
    const match = bars.find((b) => (owner.managedBarIds || []).includes(b.id));
    return match?.id || bars[0]?.id || '';
  });
  const selectedBar = useMemo(() => bars.find((b) => b.id === selectedBarId) || bars[0], [bars, selectedBarId]);

  const [activeTab, setActiveTab] = useState<TabId>('overview');

  // ---------------------------------------------------------------- real numbers
  const watchingNow = useLiveViewerCount(selectedBar.id);
  const analytics = useVenueAnalytics(selectedBar.id, 6);
  const weekTotals = useMemo(() => totalNights(analytics.nights), [analytics.nights]);
  const tonightTotals = useMemo(
    () => totalNights(analytics.nights.filter((n) => n.night === analyticsNightKey())),
    [analytics.nights]
  );

  const [checkInDays, setCheckInDays] = useState<CheckInDay[] | null>(null);
  const [checkInError, setCheckInError] = useState(false);
  useEffect(() => {
    setCheckInDays(null);
    setCheckInError(false);
    const unsub = subscribeToCheckInDays(
      selectedBar.id,
      nightsAgo(6),
      (days) => setCheckInDays(days),
      () => {
        setCheckInError(true);
        setCheckInDays([]);
      }
    );
    return () => unsub();
  }, [selectedBar.id]);
  const checkInsTonightDay = (checkInDays || []).find((d) => d.night === checkInNightKey());
  const checkInsWeek = (checkInDays || []).reduce((s, d) => s + d.checkIns, 0);
  const rewardsWeek = (checkInDays || []).reduce((s, d) => s + d.redemptions, 0);

  // ---------------------------------------------------------------- editable fields
  const [hoursToday, setHoursToday] = useState(selectedBar.hoursToday);
  const [coverCharge, setCoverCharge] = useState(selectedBar.coverCharge);
  const [currentDJsBand, setCurrentDJsBand] = useState(selectedBar.currentDJsBand || '');
  const [crowdDensity, setCrowdDensity] = useState(selectedBar.crowdDensity);
  const [estimatedWaitMinutes, setEstimatedWaitMinutes] = useState(selectedBar.estimatedWaitMinutes);
  const [websiteUrl, setWebsiteUrl] = useState(selectedBar.websiteUrl);
  const [phone, setPhone] = useState(selectedBar.phone);
  const [socialDrafts, setSocialDrafts] = useState(() => socialDraftsFrom(selectedBar.socialLinks));
  const [socialErrors, setSocialErrors] = useState<Partial<Record<SocialPlatform, string>>>({});
  const [tagline, setTagline] = useState(selectedBar.tagline);
  const [category, setCategory] = useState(selectedBar.category);
  const [drinkSpecials, setDrinkSpecials] = useState<DrinkSpecial[]>(selectedBar.drinkSpecials || []);
  const [eventsList, setEventsList] = useState<VenueEvent[]>(() =>
    (selectedBar.events || []).filter((e) => !isSeededEvent(selectedBar.id, e))
  );
  const [auditLog, setAuditLog] = useState<AuditLogItem[]>(() =>
    (selectedBar.auditLog || []).filter((l) => !SEEDED_LOG_IDS.has(l.id))
  );
  const [reviewsList, setReviewsList] = useState<Review[]>(selectedBar.reviews || []);
  const [replyTextMap, setReplyTextMap] = useState<Record<string, string>>({});
  const [selectedCamId, setSelectedCamId] = useState<string>(selectedBar.cameras?.[0]?.id || '');

  // Reviews arrive live from Firestore: keep the list current.
  useEffect(() => {
    setReviewsList(selectedBar.reviews || []);
  }, [selectedBar.reviews]);

  const [saveToast, setSaveToast] = useState<string | null>(null);
  const toast = (msg: string, ms = 3500) => {
    setSaveToast(msg);
    window.setTimeout(() => setSaveToast(null), ms);
  };

  // Modals
  const [isCoverOpen, setIsCoverOpen] = useState(false);
  const [isEventOpen, setIsEventOpen] = useState(false);

  // New special form
  const [newDealTitle, setNewDealTitle] = useState('');
  const [newDealDesc, setNewDealDesc] = useState('');
  const [newDealPrice, setNewDealPrice] = useState('');
  const [newDealCategory, setNewDealCategory] = useState<DrinkSpecial['category']>('happy_hour');
  const [newDealDay, setNewDealDay] = useState('Every Day');
  const [newDealIsHH, setNewDealIsHH] = useState(true);

  // New event form
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDate, setNewEventDate] = useState('');
  const [newEventTime, setNewEventTime] = useState('');
  const [newEventPerformer, setNewEventPerformer] = useState('');
  const [newEventGenre, setNewEventGenre] = useState('');
  const [newEventCover, setNewEventCover] = useState('');
  const [newEventEnd, setNewEventEnd] = useState('');
  const [newEventRepeat, setNewEventRepeat] = useState(false);
  const [newEventUntil, setNewEventUntil] = useState('');
  const [newEventDescription, setNewEventDescription] = useState('');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  const handleSelectBar = (barId: string) => {
    setSelectedBarId(barId);
    const t = bars.find((b) => b.id === barId);
    if (!t) return;
    setHoursToday(t.hoursToday);
    setCoverCharge(t.coverCharge);
    setCurrentDJsBand(t.currentDJsBand || '');
    setCrowdDensity(t.crowdDensity);
    setEstimatedWaitMinutes(t.estimatedWaitMinutes);
    setWebsiteUrl(t.websiteUrl);
    setPhone(t.phone);
    setSocialDrafts(socialDraftsFrom(t.socialLinks));
    setSocialErrors({});
    setTagline(t.tagline);
    setCategory(t.category);
    setDrinkSpecials(t.drinkSpecials || []);
    setEventsList((t.events || []).filter((e) => !isSeededEvent(t.id, e)));
    setAuditLog((t.auditLog || []).filter((l) => !SEEDED_LOG_IDS.has(l.id)));
    setReviewsList(t.reviews || []);
    setSelectedCamId(t.cameras?.[0]?.id || '');
  };

  /** Saves every owner-editable field shown here. `overrides` wins over the screen's values. */
  const handlePublishAll = (details?: string, overrides: Partial<BarLocation> = {}) => {
    const social = normalizeSocialDrafts(socialDrafts);
    setSocialErrors(social.errors);
    const badSocial = (Object.keys(social.errors) as SocialPlatform[]).map((p) => SOCIAL_LABELS[p]);
    const socialLinks = badSocial.length ? selectedBar.socialLinks : social.links;
    if (!badSocial.length) setSocialDrafts(socialDraftsFrom(social.links));
    const nextLog: AuditLogItem[] = [
      {
        id: `log-${Date.now()}`,
        timestamp: nowLabel(),
        actor: owner.name,
        action: 'Published changes',
        details: details || 'Saved hours, cover, specials and profile.',
      },
      ...auditLog.slice(0, 15),
    ];
    const updated: BarLocation = {
      ...selectedBar,
      hoursToday,
      coverCharge,
      currentDJsBand: currentDJsBand.trim() || undefined,
      crowdDensity,
      estimatedWaitMinutes,
      websiteUrl,
      phone,
      socialLinks,
      tagline,
      category,
      drinkSpecials,
      reviews: reviewsList,
      events: eventsList,
      auditLog: nextLog,
      ...overrides,
    };
    onUpdateBar(updated);
    setAuditLog(nextLog);
    toast(
      badSocial.length
        ? `Saved, except your social links: fix the ${badSocial.join(' and ')} link in Profile.`
        : 'Saved. Your changes are live on Bar Tap.',
      badSocial.length ? 6000 : 3500
    );
  };

  // Cameras are saved straight away (same as the Live Cameras tab), so use the bar's saved list.
  const cameras = selectedBar.cameras || [];
  const camerasOn = cameras.filter((c) => c.status === 'LIVE').length;
  const handleAllCameras = (on: boolean) => {
    const next = cameras.map((c) => ({ ...c, status: (on ? 'LIVE' : 'STANDBY') as 'LIVE' | 'STANDBY' }));
    handlePublishAll(on ? 'Turned all cameras on.' : 'Turned all cameras off.', { cameras: next });
  };

  const handleReplyReview = (reviewId: string) => {
    const text = replyTextMap[reviewId]?.trim();
    if (!text) return;
    const next = reviewsList.map((r) =>
      r.id === reviewId
        ? {
            ...r,
            ownerReply: {
              date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
              text,
              author: `${owner.name} (${owner.role})`,
            },
          }
        : r
    );
    setReviewsList(next);
    setReplyTextMap((p) => ({ ...p, [reviewId]: '' }));
    onUpdateBar({ ...selectedBar, reviews: next });
    toast('Reply posted.');
  };

  const handleAddSpecial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDealTitle.trim()) return;
    const special: DrinkSpecial = {
      id: `special-${Date.now()}`,
      title: newDealTitle.trim(),
      description: newDealDesc.trim(),
      price: newDealPrice.trim() || undefined,
      category: newDealCategory,
      day: newDealDay.trim() || 'Every Day',
      isHappyHour: newDealIsHH,
      featured: true,
    };
    setDrinkSpecials((p) => [special, ...p]);
    setNewDealTitle('');
    setNewDealDesc('');
    setNewDealPrice('');
    toast('Special added. Tap Publish to make it live.');
  };

  const resetEventForm = () => {
    setEditingEventId(null);
    setNewEventTitle('');
    setNewEventPerformer('');
    setNewEventDate('');
    setNewEventTime('');
    setNewEventEnd('');
    setNewEventGenre('');
    setNewEventCover('');
    setNewEventRepeat(false);
    setNewEventUntil('');
    setNewEventDescription('');
  };

  const openNewEvent = () => {
    resetEventForm();
    setIsEventOpen(true);
  };

  /** Opens the event form filled in with a saved event. Old text-only times stay in the time box. */
  const openEditEvent = (ev: VenueEvent) => {
    resetEventForm();
    setEditingEventId(ev.id);
    setNewEventTitle(ev.title || '');
    setNewEventPerformer(ev.performer || '');
    setNewEventDate(ev.dateISO || '');
    setNewEventTime(ev.startTime || '');
    setNewEventEnd(ev.endTime || '');
    setNewEventGenre(ev.genre || '');
    setNewEventCover(ev.coverInfo || '');
    setNewEventRepeat(!!ev.repeatWeekly);
    setNewEventUntil(ev.repeatUntil || '');
    setNewEventDescription(ev.description || '');
    setIsEventOpen(true);
  };

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim()) return;
    const existing = editingEventId ? eventsList.find((x) => x.id === editingEventId) : undefined;
    const dateISO = parseDay(newEventDate) ? newEventDate : undefined;
    const repeatWeekly = !!dateISO && newEventRepeat;
    const base: VenueEvent = {
      id: existing?.id || `event-${Date.now()}`,
      title: newEventTitle.trim(),
      date: '',
      time: '',
      performer: newEventPerformer.trim(),
      genre: newEventGenre.trim() || undefined,
      coverInfo: newEventCover.trim(),
      featured: existing?.featured ?? true,
      description: newEventDescription.trim() || undefined,
      dateISO,
      startTime: newEventTime || undefined,
      endTime: (newEventTime && newEventEnd) || undefined,
      repeatWeekly: repeatWeekly || undefined,
      repeatUntil: (repeatWeekly && parseDay(newEventUntil) && newEventUntil) || undefined,
    };
    // Keep the readable date/time text too, so older screens still read well.
    base.date = dateISO ? eventDateText(base) : existing?.date || 'Upcoming';
    base.time = eventTimeLabel(base) || (existing && !existing.startTime ? existing.time : '');
    setEventsList((p) => (existing ? p.map((x) => (x.id === existing.id ? base : x)) : [base, ...p]));
    setIsEventOpen(false);
    resetEventForm();
    toast(existing ? 'Event updated. Tap Publish to save it.' : 'Event added. Tap Publish to save it.');
  };

  // ---------------------------------------------------------------- reviews maths (real ratings only)
  const reviewCount = reviewsList.length;
  const reviewAvg = reviewCount ? reviewsList.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviewCount : 0;
  const positive = reviewsList.filter((r) => Number(r.rating) >= 4).length;
  const positivePct = reviewCount ? Math.round((positive / reviewCount) * 100) : 0;
  const unanswered = reviewsList.filter((r) => !r.ownerReply).length;

  const analyticsBlocked = analytics.error === 'permission';
  const loadingViews = !analytics.loaded && !analytics.error;
  const num = (n: number) => n.toLocaleString('en-US');

  const activeCam = cameras.find((c) => c.id === selectedCamId) || cameras[0];

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'specials', label: `Specials (${drinkSpecials.length})`, icon: <Tag className="w-3.5 h-3.5" /> },
    { id: 'menu', label: 'Menu', icon: <UtensilsCrossed className="w-3.5 h-3.5" /> },
    { id: 'hours_events', label: 'Hours & Events', icon: <Clock className="w-3.5 h-3.5" /> },
    { id: 'cameras', label: 'Live Cameras', icon: <Video className="w-3.5 h-3.5" /> },
    { id: 'analytics', label: 'Viewers & Analytics', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'checkins', label: 'Check-ins & Rewards', icon: <QrCode className="w-3.5 h-3.5" /> },
    { id: 'reviews', label: `Reviews (${reviewCount})`, icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: 'profile', label: 'Profile', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'account', label: 'Account', icon: <Users className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-hidden bg-neutral-950 text-neutral-100 flex flex-col font-sans selection:bg-copper selection:text-ink pb-[max(2rem,env(safe-area-inset-bottom))]" data-testid="business-suite">
      {/* ================================================================ HEADER */}
      <header className="sticky top-0 z-40 bg-neutral-950/95 backdrop-blur border-b border-neutral-800 pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-8 py-2.5 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-[14rem]">
            <div className="w-9 h-9 rounded-xl bg-copper text-ink font-black flex items-center justify-center text-sm shrink-0">BT</div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 font-bold truncate">Business Suite</div>
              {bars.length > 1 ? (
                <div className="relative min-w-0">
                  <select
                    value={selectedBar.id}
                    onChange={(e) => handleSelectBar(e.target.value)}
                    className="w-full max-w-full appearance-none truncate bg-transparent pr-6 text-sm font-bold text-white focus:outline-none cursor-pointer"
                    aria-label="Choose venue"
                    data-testid="venue-select"
                  >
                    {bars.map((b) => (
                      <option key={b.id} value={b.id} className="bg-neutral-900">
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-neutral-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              ) : (
                <div className="text-sm font-bold text-white truncate" title={selectedBar.name}>
                  {selectedBar.name}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-end ml-auto">
            <button
              onClick={() => onPreviewAsPatron(selectedBar.id)}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold border border-neutral-700 cursor-pointer whitespace-nowrap"
              title="See your page the way guests see it"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Preview</span>
            </button>
            <button
              onClick={() => handlePublishAll()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-copper hover:bg-tan text-ink font-black text-xs cursor-pointer whitespace-nowrap"
              data-testid="publish"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>Publish</span>
            </button>
            <button
              onClick={onSignOut}
              className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 cursor-pointer shrink-0"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Tabs: scroll sideways inside their own row */}
        <nav className="max-w-[1600px] mx-auto border-t border-neutral-800/80" aria-label="Business Suite sections">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 sm:px-5 lg:px-8 py-2 text-xs font-bold snap-x" data-testid="suite-tabs">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`snap-start shrink-0 px-3 py-1.5 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                  activeTab === t.id ? 'bg-copper text-ink' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </nav>
      </header>

      {saveToast && (
        <div className="fixed z-50 left-3 right-3 sm:left-auto sm:right-6 bottom-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-sm px-4 py-3 bg-copper text-ink font-bold rounded-2xl shadow-2xl flex items-start gap-2 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{saveToast}</span>
        </div>
      )}

      <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6 min-w-0">
        {/* ================================================================ OVERVIEW */}
        {activeTab === 'overview' && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3" data-testid="kpi-cards">
              <StatCard
                testId="kpi-watching"
                icon={<Eye className="w-3.5 h-3.5" />}
                title="Watching now"
                value={watchingNow === null ? '—' : num(watchingNow)}
                sub={`${camerasOn} of ${cameras.length} camera${cameras.length === 1 ? '' : 's'} on`}
                source="Live count of people watching"
              />
              <StatCard
                testId="kpi-views"
                icon={<TrendingUp className="w-3.5 h-3.5" />}
                title="Page views"
                value={analyticsBlocked ? '—' : loadingViews ? '…' : num(tonightTotals.counts.pageViews)}
                sub={analyticsBlocked ? 'Not available for this account' : `tonight · ${num(weekTotals.counts.pageViews)} in 7 nights`}
                source="Bar Tap analytics"
              />
              <StatCard
                testId="kpi-checkins"
                icon={<QrCode className="w-3.5 h-3.5" />}
                title="Check-ins"
                value={checkInDays === null ? '…' : checkInError ? '—' : num(checkInsTonightDay?.checkIns || 0)}
                sub={checkInError ? 'Could not load' : `tonight · ${num(checkInsWeek)} in 7 nights`}
                source="Verified check-ins at your bar"
              />
              <StatCard
                testId="kpi-rewards"
                icon={<Gift className="w-3.5 h-3.5" />}
                title="Rewards used"
                value={checkInDays === null ? '…' : checkInError ? '—' : num(checkInsTonightDay?.redemptions || 0)}
                sub={checkInError ? 'Could not load' : `tonight · ${num(rewardsWeek)} in 7 nights`}
                source="Confirmed by your staff"
              />
              <StatCard
                testId="kpi-reviews"
                icon={<Star className="w-3.5 h-3.5" />}
                title="Reviews"
                value={reviewCount ? `${reviewAvg.toFixed(1)}★` : '—'}
                sub={reviewCount ? `${num(reviewCount)} review${reviewCount === 1 ? '' : 's'} · ${positivePct}% 4★ or more` : 'No reviews yet'}
                source="From guests' star ratings"
              />
              <StatCard
                testId="kpi-door"
                icon={<DollarSign className="w-3.5 h-3.5" />}
                title="Cover tonight"
                value={<span className="block text-base sm:text-lg leading-snug line-clamp-2" title={coverCharge}>{coverCharge || 'Not set'}</span>}
                sub={`Crowd ${crowdDensity}% · wait ${estimatedWaitMinutes} min`}
                source="Set by you"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
              {/* Live monitor */}
              <section className={`${card} lg:col-span-7 space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2 min-w-0">
                    <Camera className="w-4 h-4 text-copper shrink-0" />
                    <span className="truncate">Live monitor</span>
                  </h3>
                  {cameras.length > 0 && (
                    <button
                      onClick={() => handleAllCameras(camerasOn === 0)}
                      className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 text-xs font-semibold cursor-pointer"
                      data-testid="all-cameras-toggle"
                    >
                      {camerasOn === 0 ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>{camerasOn === 0 ? 'Turn cameras on' : 'Turn all cameras off'}</span>
                    </button>
                  )}
                </div>
                {activeCam ? (
                  <>
                    <div className="rounded-2xl overflow-hidden border border-neutral-800">
                      <LiveCameraCanvas barId={selectedBar.id} barName={selectedBar.name} camera={activeCam} baseImage={selectedBar.image} isCompact />
                    </div>
                    {cameras.length > 1 && (
                      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                        {cameras.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => setSelectedCamId(c.id)}
                            className={`shrink-0 max-w-[12rem] truncate px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                              c.id === activeCam.id ? 'bg-copper text-ink' : 'bg-neutral-950 border border-neutral-800 text-neutral-300'
                            }`}
                          >
                            {c.name}
                            {c.status !== 'LIVE' ? ' (off)' : ''}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <EmptyNote>
                    No cameras yet. Add one in{' '}
                    <button className="underline text-copper cursor-pointer" onClick={() => setActiveTab('cameras')}>
                      Live Cameras
                    </button>
                    .
                  </EmptyNote>
                )}
              </section>

              {/* Tonight at the door */}
              <section className={`${card} lg:col-span-5 space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2 min-w-0">
                    <DollarSign className="w-4 h-4 text-copper shrink-0" />
                    <span className="truncate">Tonight at the door</span>
                  </h3>
                  <span className="text-[10px] font-mono text-neutral-500 shrink-0">Set by you</span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    ['Hours today', hoursToday || 'Not set'],
                    ['Cover', coverCharge || 'Not set'],
                    ['Crowd', `${crowdDensity}%`],
                    ['Wait', `${estimatedWaitMinutes} min`],
                  ].map(([k, v]) => (
                    <div key={k} className="p-2.5 rounded-xl bg-neutral-950 border border-neutral-800 min-w-0">
                      <dt className="text-[10px] text-neutral-500">{k}</dt>
                      <dd className="text-white font-bold break-words">{v}</dd>
                    </div>
                  ))}
                  <div className="col-span-2 p-2.5 rounded-xl bg-neutral-950 border border-neutral-800 min-w-0">
                    <dt className="text-[10px] text-neutral-500">On stage / DJ</dt>
                    <dd className="text-white font-bold break-words">{currentDJsBand || 'Not set'}</dd>
                  </div>
                </dl>
                <p className="text-[11px] text-neutral-500">
                  Crowd and wait are what you enter. Bar Tap does not measure them from the cameras.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setIsCoverOpen(true)}
                    className="px-3 py-2 rounded-xl bg-copper hover:bg-tan text-ink font-bold text-xs cursor-pointer"
                  >
                    Update cover, crowd & wait
                  </button>
                  <button
                    onClick={() => setActiveTab('hours_events')}
                    className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 font-semibold text-xs cursor-pointer"
                  >
                    Hours & events
                  </button>
                </div>
              </section>

              {/* Shortcuts */}
              <section className={`${card} lg:col-span-7 space-y-2`}>
                <h3 className="text-sm font-bold text-white">Your page at a glance</h3>
                {[
                  { tab: 'specials' as TabId, icon: <Tag className="w-4 h-4" />, title: 'Drink specials', text: drinkSpecials.length ? `${drinkSpecials.length} listed` : 'None listed yet' },
                  { tab: 'hours_events' as TabId, icon: <Music className="w-4 h-4" />, title: 'Events', text: eventsList.length ? `${eventsList.length} saved` : 'None saved yet' },
                  { tab: 'reviews' as TabId, icon: <MessageSquare className="w-4 h-4" />, title: 'Reviews', text: reviewCount ? `${reviewCount} total · ${unanswered} without a reply` : 'No reviews yet' },
                  { tab: 'checkins' as TabId, icon: <QrCode className="w-4 h-4" />, title: 'Check-in code', text: 'Show the code at your bar so guests can check in' },
                ].map((r) => (
                  <button
                    key={r.title}
                    onClick={() => setActiveTab(r.tab)}
                    className="w-full text-left p-3 rounded-2xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 flex items-center gap-3 cursor-pointer min-w-0"
                  >
                    <span className="w-8 h-8 rounded-xl bg-neutral-800 text-copper flex items-center justify-center shrink-0">{r.icon}</span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-white truncate">{r.title}</span>
                      <span className="block text-[11px] text-neutral-400 break-words">{r.text}</span>
                    </span>
                  </button>
                ))}
              </section>

              {/* Change log (real saves only) */}
              <section className={`${card} lg:col-span-5 space-y-2`} data-testid="change-log">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-copper shrink-0" />
                  <span>Recent changes</span>
                </h3>
                {auditLog.length === 0 ? (
                  <EmptyNote>Nothing saved from this screen yet.</EmptyNote>
                ) : (
                  <ul className="space-y-2">
                    {auditLog.slice(0, 6).map((l) => (
                      <li key={l.id} className="p-2.5 rounded-xl bg-neutral-950 border border-neutral-800 text-xs min-w-0">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <span className="font-bold text-white break-words min-w-0">{l.action}</span>
                          <span className="text-[10px] font-mono text-neutral-500 shrink-0">
                            {l.timestamp === 'Just now' ? 'Earlier' : l.timestamp}
                          </span>
                        </div>
                        <div className="text-neutral-400 break-words">{l.details}</div>
                        <div className="text-[10px] text-neutral-500 truncate">{l.actor}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}

        {/* ================================================================ SPECIALS */}
        {activeTab === 'specials' && (
          <section className={`${card} space-y-4`}>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Tag className="w-4 h-4 text-copper shrink-0" />
                <span>Drink specials</span>
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">These show on your Bar Tap page. Tap Publish after you change them.</p>
            </div>

            <form onSubmit={handleAddSpecial} className="p-3 sm:p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-3">
              <div className="text-xs font-bold text-white">Add a special</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  value={newDealTitle}
                  onChange={(e) => setNewDealTitle(e.target.value)}
                  placeholder="Title, e.g. $4 local pints"
                  className={`${input} sm:col-span-2`}
                />
                <input type="text" value={newDealPrice} onChange={(e) => setNewDealPrice(e.target.value)} placeholder="Price, e.g. $4" className={input} />
                <select value={newDealCategory} onChange={(e) => setNewDealCategory(e.target.value as DrinkSpecial['category'])} className={`${input} cursor-pointer`}>
                  <option value="happy_hour">Happy hour</option>
                  <option value="beer">Beer</option>
                  <option value="cocktail">Cocktail</option>
                  <option value="shots">Shots</option>
                  <option value="package">Pitcher / bucket</option>
                </select>
                <input type="text" value={newDealDesc} onChange={(e) => setNewDealDesc(e.target.value)} placeholder="Details (optional)" className={`${input} sm:col-span-2`} />
                <input type="text" value={newDealDay} onChange={(e) => setNewDealDay(e.target.value)} placeholder="When, e.g. Mon–Fri" className={input} />
                <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                  <input type="checkbox" checked={newDealIsHH} onChange={(e) => setNewDealIsHH(e.target.checked)} className="accent-copper" />
                  <span>Happy hour</span>
                </label>
              </div>
              <button type="submit" className="px-4 py-2 bg-copper hover:bg-tan text-ink font-bold rounded-xl text-xs cursor-pointer">
                Add special
              </button>
            </form>

            {drinkSpecials.length === 0 ? (
              <EmptyNote>No specials yet.</EmptyNote>
            ) : (
              <ul className="space-y-2">
                {drinkSpecials.map((d) => (
                  <li key={d.id} className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 flex items-start gap-3 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-white break-words min-w-0">{d.title}</span>
                        {d.price && <span className="text-xs font-mono text-copper shrink-0">{d.price}</span>}
                        {d.isHappyHour && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] uppercase font-mono bg-neutral-800 text-neutral-200 border border-neutral-700 shrink-0">
                            Happy hour
                          </span>
                        )}
                      </div>
                      {d.description && <p className="text-xs text-neutral-400 mt-0.5 break-words">{d.description}</p>}
                      {d.day && <p className="text-[11px] text-neutral-500 mt-0.5 break-words">{d.day}</p>}
                    </div>
                    <button
                      onClick={() => setDrinkSpecials((p) => p.filter((s) => s.id !== d.id))}
                      className="shrink-0 p-2 rounded-xl text-neutral-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                      aria-label={`Delete ${d.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* ================================================================ HOURS & EVENTS */}
        {activeTab === 'hours_events' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <section className={`${card} space-y-4`}>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-copper shrink-0" />
                <span>Hours, cover and tonight</span>
              </h3>
              <div className="space-y-1">
                <label className={label}>Hours today</label>
                <input type="text" value={hoursToday} onChange={(e) => setHoursToday(e.target.value)} className={input} placeholder="e.g. 4:00 PM – 2:00 AM" />
              </div>
              <div className="space-y-1">
                <label className={label}>Cover charge</label>
                <input type="text" value={coverCharge} onChange={(e) => setCoverCharge(e.target.value)} className={input} placeholder="e.g. Free, or $5 after 10 PM" />
              </div>
              <div className="space-y-1">
                <label className={label}>On stage / DJ tonight</label>
                <input type="text" value={currentDJsBand} onChange={(e) => setCurrentDJsBand(e.target.value)} className={input} placeholder="Leave empty if none" />
              </div>
              <div className="space-y-1">
                <label className={label}>How full is it? {crowdDensity}% (set by you)</label>
                <input type="range" min={0} max={100} step={5} value={crowdDensity} onChange={(e) => setCrowdDensity(Number(e.target.value))} className="w-full accent-copper" />
              </div>
              <div className="space-y-1">
                <label className={label}>Wait at the door (set by you)</label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {[0, 5, 10, 15, 20, 30].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setEstimatedWaitMinutes(w)}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        estimatedWaitMinutes === w ? 'bg-copper text-ink' : 'bg-neutral-950 border border-neutral-800 text-neutral-300'
                      }`}
                    >
                      {w === 0 ? 'None' : `${w} min`}
                    </button>
                  ))}
                </div>
              </div>
              <button onClick={() => handlePublishAll('Updated hours, cover and tonight.')} className="px-4 py-2 rounded-xl bg-copper hover:bg-tan text-ink font-bold text-xs cursor-pointer">
                Publish
              </button>
            </section>

            <section className={`${card} space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-white flex items-center gap-2 min-w-0">
                  <Music className="w-4 h-4 text-copper shrink-0" />
                  <span className="truncate">Events</span>
                </h3>
                <button onClick={openNewEvent} className="shrink-0 px-3 py-1.5 rounded-xl bg-copper hover:bg-tan text-ink font-bold text-xs flex items-center gap-1 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add event</span>
                </button>
              </div>
              <p className="text-[11px] text-neutral-500">
                Events show on your page's Events calendar. Pick a date so they land on the calendar; past dates drop off Upcoming on their own. Tap Publish to save changes.
              </p>
              {eventsList.length === 0 ? (
                <EmptyNote>No events saved yet.</EmptyNote>
              ) : (
                <ul className="space-y-2">
                  {eventsList.map((ev) => (
                    <li key={ev.id} className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-bold text-white break-words min-w-0">{ev.title}</h4>
                        <span className="shrink-0 flex items-center gap-1">
                          <button
                            onClick={() => openEditEvent(ev)}
                            className="p-1 text-neutral-500 hover:text-white cursor-pointer"
                            aria-label={`Edit ${ev.title}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setEventsList((p) => p.filter((x) => x.id !== ev.id))}
                            className="p-1 text-neutral-500 hover:text-red-400 cursor-pointer"
                            aria-label={`Delete ${ev.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-neutral-300 break-words">
                        {[ev.dateISO ? eventDateText(ev) : ev.date, eventTimeLabel(ev), ev.coverInfo].filter(Boolean).join(' · ')}
                      </div>
                      {!ev.dateISO && <div className="text-[11px] text-amber-300">No calendar date yet. Tap the pencil to pick one.</div>}
                      {(ev.performer || ev.genre) && (
                        <div className="text-xs text-neutral-400 break-words">{[ev.performer, ev.genre].filter(Boolean).join(' · ')}</div>
                      )}
                      {ev.description && <p className="text-xs text-neutral-400 break-words">{ev.description}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {/* ================================================================ CAMERAS */}
        {activeTab === 'cameras' && (
          <div className="space-y-4 sm:space-y-6">
            <section className={card}>
              <CameraSetupPanel bar={selectedBar} />
            </section>
            {cameras.length > 0 && (
              <section className={`${card} space-y-3`}>
                <h3 className="text-sm font-bold text-white">What guests see</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  {cameras.map((cam) => (
                    <div key={cam.id} className="rounded-2xl overflow-hidden border border-neutral-800 min-w-0">
                      <LiveCameraCanvas barId={selectedBar.id} barName={selectedBar.name} camera={cam} baseImage={selectedBar.image} isCompact />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ================================================================ ANALYTICS */}
        {activeTab === 'analytics' && (
          <section className={card}>
            <VenueAnalytics barId={selectedBar.id} barName={selectedBar.name} audience="owner" />
          </section>
        )}

        {/* ================================================================ CHECK-INS */}
        {activeTab === 'checkins' && (
          <section className={card}>
            <OwnerCreditTools
              bars={[{ id: selectedBar.id, name: selectedBar.name }, ...bars.filter((b) => b.id !== selectedBar.id).map((b) => ({ id: b.id, name: b.name }))]}
              uid={auth.currentUser?.uid ?? owner.id}
            />
          </section>
        )}

        {/* ================================================================ REVIEWS */}
        {activeTab === 'reviews' && (
          <section className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-copper shrink-0" />
                  <span>Reviews and replies</span>
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">Your replies show publicly under each review.</p>
              </div>
              <div className="flex items-center gap-2 bg-neutral-950 px-3 py-2 rounded-xl border border-neutral-800 shrink-0">
                <span className="text-base font-black text-white">{reviewCount ? `${reviewAvg.toFixed(1)}★` : '—'}</span>
                <span className="text-xs text-neutral-400 font-mono">
                  ({reviewCount} review{reviewCount === 1 ? '' : 's'})
                </span>
              </div>
            </div>
            {reviewCount === 0 ? (
              <EmptyNote>No reviews yet.</EmptyNote>
            ) : (
              <ul className="space-y-3">
                {reviewsList.map((rev) => (
                  <li key={rev.id} className="p-3 sm:p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2 text-xs min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-bold text-white text-sm break-words min-w-0">{rev.author}</span>
                        <span className="text-copper font-mono shrink-0">{'★'.repeat(Math.max(0, Math.min(5, Math.round(rev.rating))))}</span>
                      </div>
                      <span className="text-[11px] text-neutral-500 font-mono shrink-0">{rev.date}</span>
                    </div>
                    {rev.comment && <p className="text-neutral-300 leading-relaxed break-words">{rev.comment}</p>}
                    {rev.ownerReply ? (
                      <div className="p-3 rounded-xl bg-neutral-800/80 border border-neutral-700">
                        <div className="text-[11px] text-neutral-200 font-bold break-words">
                          Reply from {rev.ownerReply.author} ({rev.ownerReply.date})
                        </div>
                        <div className="text-neutral-200 mt-1 break-words">{rev.ownerReply.text}</div>
                      </div>
                    ) : (
                      <div className="pt-2 border-t border-neutral-800 flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={replyTextMap[rev.id] || ''}
                          onChange={(e) => setReplyTextMap((p) => ({ ...p, [rev.id]: e.target.value }))}
                          placeholder="Write a public reply…"
                          className={`${input} sm:flex-1`}
                        />
                        <button
                          onClick={() => handleReplyReview(rev.id)}
                          className="shrink-0 px-3 py-2 bg-copper hover:bg-tan text-ink font-bold rounded-xl text-xs flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Reply</span>
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* ================================================================ PROFILE */}
        {/* ================================================================ MENU */}
        {activeTab === 'menu' && (
          <section className={card}>
            <MenuEditor
              key={selectedBar.id}
              barId={selectedBar.id}
              barName={selectedBar.name}
              menu={selectedBar.menu}
              onSave={(menu) => handlePublishAll(menu ? 'Updated the full menu.' : 'Removed the full menu.', { menu: menu || undefined })}
            />
          </section>
        )}

        {activeTab === 'profile' && (
          <section className={`${card} space-y-4`}>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-copper shrink-0" />
              <span>Venue profile and contact</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1 min-w-0">
                <label className={label}>Website</label>
                <input type="url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} className={`${input} font-mono`} placeholder="https://..." />
              </div>
              <div className="space-y-1 min-w-0">
                <label className={label}>Phone</label>
                <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className={`${input} font-mono`} placeholder="(850) 000-0000" />
              </div>
              <div className="space-y-1 min-w-0">
                <label className={label}>Tagline</label>
                <input type="text" value={tagline} onChange={(e) => setTagline(e.target.value)} className={input} placeholder="Short description for guests" />
              </div>
              <div className="space-y-1 min-w-0">
                <label className={label}>Category</label>
                <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className={input} placeholder="e.g. Sports bar, Brewery" />
              </div>
              <div className="md:col-span-2 space-y-2 min-w-0" data-testid="owner-social-links">
                <div>
                  <div className={label}>Social media links</div>
                  <p className="text-[11px] text-neutral-500 mt-0.5">
                    Paste a link or type your handle (like @thehub). It turns into the full link. They show as small icons near the bottom of your Bar Tap page. Tap Publish to save.
                  </p>
                </div>
                <SocialLinksEditor
                  drafts={socialDrafts}
                  onChange={setSocialDrafts}
                  errors={socialErrors}
                  onErrorsChange={setSocialErrors}
                  inputClassName={`mt-1 ${input} font-mono`}
                  labelClassName={label}
                />
              </div>
              <div className="md:col-span-2 p-3 rounded-2xl bg-neutral-950 border border-neutral-800 min-w-0">
                <div className="text-xs font-bold text-white">Address</div>
                <div className="text-xs text-neutral-400 mt-0.5 break-words">
                  {[selectedBar.address, selectedBar.city, [selectedBar.state, selectedBar.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
                </div>
                <div className="text-[11px] text-neutral-500 mt-1">To change the address, ask the Bar Tap admin.</div>
              </div>
            </div>
            <button onClick={() => handlePublishAll('Updated venue profile.')} className="px-4 py-2 rounded-xl bg-copper hover:bg-tan text-ink font-bold text-xs cursor-pointer">
              Publish
            </button>
          </section>
        )}

        {/* ================================================================ ACCOUNT */}
        {activeTab === 'account' && (
          <div className="space-y-4 sm:space-y-6">
            <section className={`${card} space-y-3`}>
              <h3 className="text-base font-bold text-white">Your account</h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  ['Name', owner.name],
                  ['Email', owner.email],
                  ['Role', owner.role],
                  ['Venues you manage', bars.map((b) => b.name).join(', ')],
                ].map(([k, v]) => (
                  <div key={k} className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 min-w-0">
                    <dt className="text-[10px] text-neutral-500">{k}</dt>
                    <dd className="text-white font-bold break-words">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-[11px] text-neutral-500 break-words">
                Plans and billing aren't handled in the app. For questions about your plan, or to give another manager access, email BarTapTallahassee@gmail.com.
              </p>
            </section>

            <section className={`${card} space-y-3`}>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-copper shrink-0" />
                <span>Cameras</span>
              </h3>
              {cameras.length === 0 ? (
                <EmptyNote>No cameras added yet.</EmptyNote>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  {cameras.map((c, i) => (
                    <li key={c.id} className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-white break-words min-w-0">
                          {i + 1}. {c.name}
                        </span>
                        <span className="shrink-0 text-[10px] font-mono text-neutral-300">{c.status === 'LIVE' ? 'Switched on' : 'Off'}</span>
                      </div>
                      <div className="text-neutral-500 text-[11px] break-words">{c.locationLabel}</div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-neutral-500">Whether a camera is actually streaming shows in Live Cameras.</p>
            </section>
          </div>
        )}
      </main>

      {/* ================================================================ MODALS */}
      {isCoverOpen && (
        <Modal title="Cover, crowd and wait" onClose={() => setIsCoverOpen(false)}>
          <div className="space-y-1">
            <label className={label}>Cover charge</label>
            <input type="text" value={coverCharge} onChange={(e) => setCoverCharge(e.target.value)} className={input} />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {['Free', '$5', '$10', '$5 after 10 PM'].map((c) => (
                <button key={c} type="button" onClick={() => setCoverCharge(c)} className="px-2.5 py-1.5 rounded-lg bg-neutral-800 text-neutral-200 text-xs cursor-pointer">
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <label className={label}>How full is it? {crowdDensity}%</label>
            <input type="range" min={0} max={100} step={5} value={crowdDensity} onChange={(e) => setCrowdDensity(Number(e.target.value))} className="w-full accent-copper" />
          </div>
          <div className="space-y-1">
            <label className={label}>Wait at the door: {estimatedWaitMinutes} min</label>
            <input type="range" min={0} max={60} step={5} value={estimatedWaitMinutes} onChange={(e) => setEstimatedWaitMinutes(Number(e.target.value))} className="w-full accent-copper" />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                handlePublishAll(`Cover "${coverCharge}", crowd ${crowdDensity}%, wait ${estimatedWaitMinutes} min.`);
                setIsCoverOpen(false);
              }}
              className="flex-1 py-2.5 bg-copper hover:bg-tan text-ink font-black rounded-xl text-xs cursor-pointer"
            >
              Publish
            </button>
            <button onClick={() => setIsCoverOpen(false)} className="px-4 py-2.5 bg-neutral-800 text-neutral-300 rounded-xl text-xs font-semibold cursor-pointer">
              Cancel
            </button>
          </div>
        </Modal>
      )}

      {isEventOpen && (
        <Modal title={editingEventId ? 'Edit event' : 'Add an event'} onClose={() => setIsEventOpen(false)}>
          <form onSubmit={handleAddEvent} className="space-y-3">
            <div className="space-y-1">
              <label className={label}>Event name</label>
              <input type="text" required value={newEventTitle} onChange={(e) => setNewEventTitle(e.target.value)} className={input} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0 sm:col-span-2">
                <label className={label}>Date</label>
                <input type="date" required value={newEventDate} onChange={(e) => setNewEventDate(e.target.value)} className={input} />
              </div>
              <div className="space-y-1 min-w-0">
                <label className={label}>Starts</label>
                <input type="time" value={newEventTime} onChange={(e) => setNewEventTime(e.target.value)} className={input} />
              </div>
              <div className="space-y-1 min-w-0">
                <label className={label}>Ends (optional)</label>
                <input type="time" value={newEventEnd} onChange={(e) => setNewEventEnd(e.target.value)} className={input} disabled={!newEventTime} />
              </div>
              <div className="sm:col-span-2 space-y-2 p-3 rounded-xl bg-neutral-950 border border-neutral-800">
                <label className="flex items-center gap-2 text-xs font-semibold text-neutral-200 cursor-pointer">
                  <input type="checkbox" checked={newEventRepeat} onChange={(e) => setNewEventRepeat(e.target.checked)} className="accent-copper w-4 h-4" />
                  Repeats every week{newEventDate && parseDay(newEventDate) ? ` (every ${parseDay(newEventDate)!.toLocaleDateString('en-US', { weekday: 'long' })})` : ''}
                </label>
                {newEventRepeat && (
                  <div className="space-y-1">
                    <label className={label}>Last date (optional)</label>
                    <input type="date" value={newEventUntil} min={newEventDate || undefined} onChange={(e) => setNewEventUntil(e.target.value)} className={input} />
                  </div>
                )}
              </div>
              <div className="space-y-1 min-w-0">
                <label className={label}>Performer</label>
                <input type="text" value={newEventPerformer} onChange={(e) => setNewEventPerformer(e.target.value)} className={input} />
              </div>
              <div className="space-y-1 min-w-0">
                <label className={label}>Genre</label>
                <input type="text" value={newEventGenre} onChange={(e) => setNewEventGenre(e.target.value)} className={input} />
              </div>
            </div>
            <div className="space-y-1">
              <label className={label}>Cover</label>
              <input type="text" value={newEventCover} onChange={(e) => setNewEventCover(e.target.value)} className={input} placeholder="e.g. $5 at the door" />
            </div>
            <div className="space-y-1">
              <label className={label}>Description (optional)</label>
              <textarea value={newEventDescription} onChange={(e) => setNewEventDescription(e.target.value)} rows={3} maxLength={500} className={input} />
            </div>
            <div className="flex gap-2">
              <button type="submit" className="flex-1 py-2.5 bg-copper hover:bg-tan text-ink font-black rounded-xl text-xs cursor-pointer">
                {editingEventId ? 'Save event' : 'Add event'}
              </button>
              <button type="button" onClick={() => setIsEventOpen(false)} className="px-4 py-2.5 bg-neutral-800 text-neutral-300 rounded-xl text-xs font-semibold cursor-pointer">
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default BusinessOwnerPlatform;
