import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Repeat, Ticket } from 'lucide-react';
import { VenueEvent } from '../types.ts';
import {
  EventOccurrence,
  addDays,
  dayKey,
  eventTimeLabel,
  isDatedEvent,
  longDayLabel,
  occurrencesBetween,
  parseDay,
  shortDayLabel,
} from '../utils/eventSchedule.ts';

/** Example events the old Business Suite made up. They may still be saved on a bar, so never show them. */
const isSeededEvent = (barId: string, ev: VenueEvent) => ev.id === `event-${barId}-1` || ev.id === `event-${barId}-2`;

/** The events guests may see for a bar (made-up examples removed). */
export const publicEvents = (barId: string, events?: VenueEvent[]) =>
  (events || []).filter((e) => e && e.title && !isSeededEvent(barId, e));

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const UPCOMING_DAYS = 120;

const EventRow: React.FC<{ occ?: EventOccurrence; ev: VenueEvent; showDay?: boolean }> = ({ occ, ev, showDay }) => {
  const time = eventTimeLabel(ev);
  const day = occ ? parseDay(occ.day) : null;
  return (
    <li className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 min-w-0 space-y-1">
      {showDay && (
        <div className="text-[11px] font-bold uppercase tracking-wider text-copper">
          {day ? shortDayLabel(day) : ev.date || 'Date to be announced'}
        </div>
      )}
      <h4 className="text-sm font-bold text-white break-words">{ev.title}</h4>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-300">
        {time && (
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3 text-neutral-400" /> {time}
          </span>
        )}
        {ev.repeatWeekly && (
          <span className="inline-flex items-center gap-1">
            <Repeat className="w-3 h-3 text-neutral-400" /> Weekly
          </span>
        )}
        {ev.coverInfo && (
          <span className="inline-flex items-center gap-1 text-tan font-semibold">
            <Ticket className="w-3 h-3" /> {ev.coverInfo}
          </span>
        )}
      </div>
      {(ev.performer || ev.genre) && (
        <div className="text-xs text-neutral-400 break-words">{[ev.performer, ev.genre].filter(Boolean).join(' · ')}</div>
      )}
      {ev.description && <p className="text-xs text-neutral-400 break-words leading-snug">{ev.description}</p>}
    </li>
  );
};

/** Short "next up" card for the venue's main tab. Renders nothing when nothing is coming up. */
export const NextEventPreview: React.FC<{ barId: string; events?: VenueEvent[]; onOpenCalendar: () => void }> = ({
  barId,
  events,
  onOpenCalendar,
}) => {
  const next = useMemo(() => {
    const today = dayKey(new Date());
    return occurrencesBetween(publicEvents(barId, events), today, dayKey(addDays(new Date(), UPCOMING_DAYS)))[0];
  }, [barId, events]);
  if (!next) return null;
  const day = parseDay(next.day);
  const time = eventTimeLabel(next.event);
  return (
    <button
      type="button"
      onClick={onOpenCalendar}
      className="w-full text-left p-4 rounded-2xl bg-neutral-950/60 border border-copper/40 hover:border-copper transition flex items-center gap-3 cursor-pointer min-w-0"
    >
      <CalendarDays className="w-5 h-5 text-copper shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">Next event</span>
        <span className="block text-sm font-bold text-white break-words">{next.event.title}</span>
        <span className="block text-xs text-neutral-300">{[day ? shortDayLabel(day) : '', time].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="shrink-0 text-xs font-bold text-copper whitespace-nowrap">Calendar →</span>
    </button>
  );
};

/** Month calendar with dots on event days, the chosen day's events, and an Upcoming list. */
export const VenueEventsCalendar: React.FC<{ barId: string; events?: VenueEvent[] }> = ({ barId, events }) => {
  const list = useMemo(() => publicEvents(barId, events), [barId, events]);
  const todayKey = dayKey(new Date());
  const [month, setMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [selected, setSelected] = useState<string>(todayKey);

  const gridStart = addDays(month, -month.getDay());
  const gridDays = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)), [gridStart.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  const byDay = useMemo(() => {
    const map = new Map<string, EventOccurrence[]>();
    for (const o of occurrencesBetween(list, dayKey(gridDays[0]), dayKey(gridDays[41]))) {
      map.set(o.day, [...(map.get(o.day) || []), o]);
    }
    return map;
  }, [list, gridDays]);

  const upcoming = useMemo(
    () => {
      // A weekly event shows once here (its next date, marked Weekly); the calendar shows every week.
      const seen = new Set<string>();
      return occurrencesBetween(list, todayKey, dayKey(addDays(new Date(), UPCOMING_DAYS)))
        .filter((o) => (seen.has(o.event.id) ? false : (seen.add(o.event.id), true)))
        .slice(0, 12);
    },
    [list, todayKey]
  );
  const undated = list.filter((e) => !isDatedEvent(e));
  const selectedEvents = byDay.get(selected) || [];
  const selectedDate = parseDay(selected);
  const thisMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const canGoBack = month > thisMonth;

  if (list.length === 0) {
    return (
      <div className="p-4 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-sm text-neutral-400 flex items-center gap-2">
        <CalendarDays className="w-4 h-4 text-neutral-500 shrink-0" />
        No upcoming events posted yet.
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="venue-events-calendar">
      {/* Month grid */}
      <div className="p-3 sm:p-4 rounded-2xl bg-neutral-950/60 border border-neutral-800">
        <div className="flex items-center justify-between gap-2 mb-2">
          <button
            type="button"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
            disabled={!canGoBack}
            className="w-9 h-9 rounded-full flex items-center justify-center bg-neutral-900 border border-neutral-800 text-neutral-200 hover:border-copper disabled:opacity-30 disabled:hover:border-neutral-800 cursor-pointer disabled:cursor-default"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-sm font-black text-white">
            {month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </div>
          <button
            type="button"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
            className="w-9 h-9 rounded-full flex items-center justify-center bg-neutral-900 border border-neutral-800 text-neutral-200 hover:border-copper cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((w, i) => (
            <div key={i} className="text-[10px] font-bold text-neutral-500 py-1">
              {w}
            </div>
          ))}
          {gridDays.map((d) => {
            const key = dayKey(d);
            const inMonth = d.getMonth() === month.getMonth();
            const has = byDay.has(key);
            const isSel = key === selected;
            const isToday = key === todayKey;
            const past = key < todayKey;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelected(key)}
                className={`relative aspect-square min-h-[38px] rounded-xl text-xs sm:text-sm font-semibold flex flex-col items-center justify-center transition cursor-pointer ${
                  isSel
                    ? 'bg-copper text-ink'
                    : has
                      ? 'bg-neutral-900 text-white border border-copper/50 hover:border-copper'
                      : 'text-neutral-300 hover:bg-neutral-900'
                } ${!inMonth ? 'opacity-35' : ''} ${past && !isSel ? 'opacity-50' : ''} ${isToday && !isSel ? 'ring-1 ring-tan' : ''}`}
                aria-label={`${longDayLabel(d)}${has ? `, ${byDay.get(key)!.length} event${byDay.get(key)!.length > 1 ? 's' : ''}` : ''}`}
                aria-pressed={isSel}
              >
                <span className="tabular-nums leading-none">{d.getDate()}</span>
                {has && <span className={`mt-1 w-1.5 h-1.5 rounded-full ${isSel ? 'bg-ink' : 'bg-copper'}`} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chosen day */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-300">
          {selectedDate ? (selected === todayKey ? `Today · ${shortDayLabel(selectedDate)}` : longDayLabel(selectedDate)) : 'Selected day'}
        </h4>
        {selectedEvents.length ? (
          <ul className="space-y-2">
            {selectedEvents.map((o) => (
              <EventRow key={`${o.event.id}-${o.day}`} occ={o} ev={o.event} />
            ))}
          </ul>
        ) : (
          <p className="text-xs text-neutral-500">No events on this day. Days with a dot have events.</p>
        )}
      </div>

      {/* Upcoming */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-300">Upcoming</h4>
        {upcoming.length === 0 && undated.length === 0 ? (
          <p className="text-xs text-neutral-500">No upcoming events posted yet.</p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((o) => (
              <EventRow key={`${o.event.id}-${o.day}`} occ={o} ev={o.event} showDay />
            ))}
            {undated.map((ev) => (
              <EventRow key={ev.id} ev={ev} showDay />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
