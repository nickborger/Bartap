import type { VenueEvent } from '../types.ts';

/** One event on one calendar day (a weekly event gives one of these per week). */
export interface EventOccurrence {
  event: VenueEvent;
  /** YYYY-MM-DD */
  day: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A local date as YYYY-MM-DD. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Parses YYYY-MM-DD as a local date (never UTC, so it never slips a day). */
export function parseDay(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** "21:30" -> "9:30 PM" */
export function formatClock(hhmm?: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return '';
  const h = Number(m[1]);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m[2] === '00' ? `${h12} ${suffix}` : `${h12}:${m[2]} ${suffix}`;
}

/** The time line for an event: picked times first, else the owner's typed text. */
export function eventTimeLabel(ev: VenueEvent): string {
  const start = formatClock(ev.startTime);
  if (start) {
    const end = formatClock(ev.endTime);
    return end ? `${start} – ${end}` : start;
  }
  return ev.time || '';
}

/** "Fri, Jan 9" */
export const shortDayLabel = (d: Date) =>
  d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** "Friday, January 9" */
export const longDayLabel = (d: Date) =>
  d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

/** Events that have a real calendar date. */
export const isDatedEvent = (ev: VenueEvent) => !!parseDay(ev.dateISO || '');

/** Every occurrence of the dated events between from and to (YYYY-MM-DD, both included), sorted. */
export function occurrencesBetween(events: VenueEvent[], from: string, to: string): EventOccurrence[] {
  const out: EventOccurrence[] = [];
  for (const ev of events || []) {
    const start = parseDay(ev.dateISO || '');
    if (!start) continue;
    const startKey = dayKey(start);
    if (!ev.repeatWeekly) {
      if (startKey >= from && startKey <= to) out.push({ event: ev, day: startKey });
      continue;
    }
    const until = parseDay(ev.repeatUntil || '');
    const lastKey = until && dayKey(until) < to ? dayKey(until) : to;
    // Jump to the first weekly date on or after `from`.
    let d = start;
    const fromDate = parseDay(from);
    if (fromDate && d < fromDate) {
      const weeks = Math.ceil((fromDate.getTime() - d.getTime()) / (7 * 86400000) - 1e-9);
      d = addDays(d, Math.max(0, weeks) * 7);
      while (dayKey(d) < from) d = addDays(d, 7);
    }
    for (let i = 0; i < 120 && dayKey(d) <= lastKey; i++, d = addDays(d, 7)) {
      out.push({ event: ev, day: dayKey(d) });
    }
  }
  return out.sort(
    (a, b) => a.day.localeCompare(b.day) || (a.event.startTime || '99').localeCompare(b.event.startTime || '99')
  );
}

/** The readable `date` text saved with an event (older screens show this). */
export function eventDateText(ev: Pick<VenueEvent, 'dateISO' | 'repeatWeekly'>): string {
  const d = parseDay(ev.dateISO || '');
  if (!d) return 'Upcoming';
  if (ev.repeatWeekly) return `Every ${d.toLocaleDateString('en-US', { weekday: 'long' })}`;
  return shortDayLabel(d);
}
