// The pure side of the event picker: which events to list, in which sections, for a query. With hundreds of events a
// flat list cannot be scanned, so an empty query shows what the person is likely to want (the event open now, pinned
// ones, recent ones, the next ones coming up) and a query searches all of them.

import { matchesQuery } from '@/core/text';

export interface FinderEvent {
  id: string;
  name: string;
  /** YYYY-MM-DD, compared with `today`. */
  date: string;
  /** Already formatted, e.g. '04/11/2026'. */
  dateLabel: string;
  /** Short department name. */
  department: string;
  location: string;
}

export type FinderSectionId = 'current' | 'pinned' | 'recent' | 'upcoming' | 'past' | 'matches';

export interface FinderSection {
  id: FinderSectionId;
  title: string;
  events: ReadonlyArray<FinderEvent>;
}

export interface FinderView {
  sections: ReadonlyArray<FinderSection>;
  /** Events a query matched, before the cap. */
  total: number;
  shown: number;
}

/** Most results listed for a query; the rest are reached by typing more. */
export const MAX_MATCHES = 30;
const PER_SECTION = 5;
export const MAX_RECENT = 8;

const upcomingFirst = (today: string) => (a: FinderEvent, b: FinderEvent): number => {
  const [pa, pb] = [a.date < today, b.date < today];
  if (pa !== pb) return pa ? 1 : -1;
  return pa ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
};

export function finderView(input: {
  events: ReadonlyArray<FinderEvent>;
  query: string;
  currentId: string | null;
  pinned: ReadonlyArray<string>;
  recent: ReadonlyArray<string>;
  today: string;
}): FinderView {
  const { events, query, currentId, pinned, recent, today } = input;
  const byId = new Map(events.map((e) => [e.id, e]));
  const pick = (ids: ReadonlyArray<string>) => ids.map((id) => byId.get(id)).filter((e): e is FinderEvent => e !== undefined);

  if (query.trim()) {
    const all = events.filter((e) => matchesQuery(query, e.name, e.location, e.department, e.dateLabel)).toSorted(upcomingFirst(today));
    const shown = all.slice(0, MAX_MATCHES);
    return { sections: shown.length > 0 ? [{ id: 'matches', title: 'Kết quả', events: shown }] : [], total: all.length, shown: shown.length };
  }

  const used = new Set<string>();
  const take = (list: ReadonlyArray<FinderEvent>, limit: number): FinderEvent[] => {
    const out = list.filter((e) => !used.has(e.id)).slice(0, limit);
    for (const e of out) used.add(e.id);
    return out;
  };
  const rest = events.toSorted(upcomingFirst(today));
  const candidates: FinderSection[] = [
    { id: 'current', title: 'Đang xem', events: take(pick(currentId ? [currentId] : []), 1) },
    { id: 'pinned', title: 'Đã ghim', events: take(pick(pinned), pinned.length) },
    { id: 'recent', title: 'Gần đây', events: take(pick(recent), PER_SECTION) },
    { id: 'upcoming', title: 'Sắp diễn ra', events: take(rest.filter((e) => e.date >= today), PER_SECTION) },
    { id: 'past', title: 'Đã diễn ra gần đây', events: take(rest.filter((e) => e.date < today), PER_SECTION) },
  ];
  const sections = candidates.filter((s) => s.events.length > 0);
  const shown = sections.reduce((n, s) => n + s.events.length, 0);
  return { sections, total: events.length, shown };
}

/** The most recent first, no repeats, capped. */
export function pushRecent(list: ReadonlyArray<string>, id: string, max: number = MAX_RECENT): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max);
}

/** Pins an unpinned event (newest first) and unpins a pinned one. */
export function togglePinned(list: ReadonlyArray<string>, id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [id, ...list];
}

/** A stored id list; anything that is not a JSON array of strings reads as empty. */
export function parseIds(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
