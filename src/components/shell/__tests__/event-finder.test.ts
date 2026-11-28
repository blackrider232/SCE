import { describe, expect, it } from 'vitest';
import { finderView, MAX_MATCHES, parseIds, pushRecent, togglePinned, type FinderEvent } from '../event-finder';

const TODAY = '2026-11-08';
const ev = (id: string, date: string, over: Partial<FinderEvent> = {}): FinderEvent => ({
  id, name: `Sự kiện ${id}`, date, dateLabel: date.split('-').reverse().join('/'), department: 'P. XTĐT', location: 'Hà Nội', ...over,
});
const EVENTS = [
  ev('old1', '2025-01-10'), ev('old2', '2026-06-01'), ev('soon1', '2026-11-10'), ev('soon2', '2026-12-01'), ev('later', '2027-03-01'),
];
const view = (over: Partial<Parameters<typeof finderView>[0]> = {}) => finderView({ events: EVENTS, query: '', currentId: null, pinned: [], recent: [], today: TODAY, ...over });
const ids = (v: ReturnType<typeof finderView>, section: string) => v.sections.find((s) => s.id === section)?.events.map((e) => e.id);

describe('finderView', () => {
  it('without a query lists the open event, pins, recents, then what is next and what just passed, without repeats', () => {
    const v = view({ currentId: 'soon2', pinned: ['old1'], recent: ['soon2', 'later', 'old1'] });
    expect(v.sections.map((s) => s.id)).toEqual(['current', 'pinned', 'recent', 'upcoming', 'past']);
    expect(ids(v, 'current')).toEqual(['soon2']);
    expect(ids(v, 'pinned')).toEqual(['old1']);
    expect(ids(v, 'recent')).toEqual(['later']);
    expect(ids(v, 'upcoming')).toEqual(['soon1']);
    expect(ids(v, 'past')).toEqual(['old2']);
    const all = v.sections.flatMap((s) => s.events.map((e) => e.id));
    expect(new Set(all).size).toBe(all.length);
  });

  it('skips ids that no longer exist and empty sections', () => {
    const v = view({ pinned: ['gone'], recent: ['gone', 'soon1'] });
    expect(v.sections.map((s) => s.id)).toEqual(['recent', 'upcoming', 'past']);
  });

  it('with a query searches every event ignoring tone marks, upcoming first by date, then past newest first', () => {
    const events = [...EVENTS, ev('t', '2026-12-20', { name: 'Hội nghị Tokyo', location: 'Khách sạn Lotte' })];
    expect(finderView({ events, query: 'toKyO lotte', currentId: null, pinned: [], recent: [], today: TODAY }).sections[0]?.events.map((e) => e.id)).toEqual(['t']);
    const all = finderView({ events, query: 'su kien', currentId: null, pinned: [], recent: [], today: TODAY });
    expect(all.sections[0]?.events.map((e) => e.id)).toEqual(['soon1', 'soon2', 'later', 'old2', 'old1']);
  });

  it('caps a query\'s results and says how many matched', () => {
    const many = Array.from({ length: 80 }, (_, i) => ev(`e${i}`, `2026-12-${String((i % 28) + 1).padStart(2, '0')}`));
    const v = finderView({ events: many, query: 'sự kiện', currentId: null, pinned: [], recent: [], today: TODAY });
    expect(v.shown).toBe(MAX_MATCHES);
    expect(v.total).toBe(80);
    expect(finderView({ events: many, query: 'khong co', currentId: null, pinned: [], recent: [], today: TODAY }).sections).toEqual([]);
  });
});

describe('recent and pinned ids', () => {
  it('moves a visited event to the front once and caps the list', () => {
    expect(pushRecent(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(pushRecent(['a', 'b'], 'z', 2)).toEqual(['z', 'a']);
  });
  it('pins newest first and unpins on a second toggle', () => {
    expect(togglePinned(['a'], 'b')).toEqual(['b', 'a']);
    expect(togglePinned(['b', 'a'], 'b')).toEqual(['a']);
  });
  it('reads anything but a JSON array of strings as empty', () => {
    expect(parseIds('["a","b"]')).toEqual(['a', 'b']);
    expect(parseIds('["a",1,null]')).toEqual(['a']);
    expect(parseIds('{"a":1}')).toEqual([]);
    expect(parseIds('not json')).toEqual([]);
  });
});
