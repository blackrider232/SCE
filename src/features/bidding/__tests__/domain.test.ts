import { describe, expect, it } from 'vitest';
import type { Instant, IsoDate, Version, Vnd } from '@/core/brand';
import { buildWorkCalendar } from '@/core/dates';
import type { BidPackage, BidStep, BiddingData, Mission, MissionId, PackageId, StepId } from '../contract';
import { NO_FILTER, boardFigures, buildBoard, filterBoard, googleCopyUrl, savingOf, templateDownloadUrl } from '../domain/board';
import { cascadeFrom, dueText, packageProgress, scheduleSteps } from '../domain/schedule';
import { STANDARD_LEGAL_DOCS, STANDARD_PROCESSES } from '../domain/standard-data';

const TODAY = '2026-11-06' as IsoDate;
const cal = buildWorkCalendar([]);
const M = 'm1' as MissionId;
const mission = (over: Partial<Mission> = {}): Mission => ({
  id: M, name: 'CNTT 2027', deadline: '2027-06-30' as IsoDate, ownerUserId: null, ownerName: 'An', department: null, completed: false, updatedAt: '' as Instant, version: 1 as Version, ...over,
});
const pkg = (id: string, over: Partial<BidPackage> = {}): BidPackage => ({
  id: id as PackageId, missionId: M, name: `Gói ${id}`, processTitle: 'Chỉ định thầu', biddingMethod: 'Chỉ định thầu rút gọn', contractType: 'Trọn gói', eventId: null,
  startDate: TODAY, ownerUserId: null, ownerName: 'An', department: null, budget: null, winningBid: null, contractor: '', contractDate: null, note: '',
  completed: false, archived: false, archivedAt: null, updatedAt: '' as Instant, version: 1 as Version, ...over,
});
const step = (packageId: string, sort: number, deadline: string, completed = false, name = `Bước ${sort}`): BidStep => ({
  id: `${packageId}-${sort}` as StepId, packageId: packageId as PackageId, sort, name, deadline: deadline as IsoDate, days: 1, dayType: 'workday', completed,
  completedByName: '', completedAt: null, links: [], subTasks: [], templateForm: null, templateStepUid: null, isCustom: false, version: 1 as Version,
});

describe('standard data', () => {
  it('carries the four V2 processes (99 steps) and nine legal documents', () => {
    expect(STANDARD_PROCESSES.map((p) => p.key)).toEqual(['chi_dinh_thau', 'rong_rai', 'rong_rai_cntt', 'mua_sam_duoi_100tr']);
    expect(STANDARD_PROCESSES.reduce((a, p) => a + p.steps.length, 0)).toBe(99);
    expect(STANDARD_LEGAL_DOCS).toHaveLength(9);
  });
});

describe('schedule', () => {
  it('chains deadlines in working or calendar days, a 0-day step sharing the previous one', () => {
    const steps = [{ days: 1, dayType: 'workday' as const }, { days: 0, dayType: 'workday' as const }, { days: 3, dayType: 'calendar' as const }, { days: 1, dayType: 'workday' as const }];
    expect(scheduleSteps(cal, TODAY, steps)).toEqual(['2026-11-09', '2026-11-09', '2026-11-12', '2026-11-13']);
    expect(cascadeFrom(cal, steps, 1, '2026-11-20' as IsoDate)).toEqual(['2026-11-23', '2026-11-24']);
  });

  it('a package is late when an open step is past due, done when every step is or it was closed, archived above all', () => {
    const late = [step('a', 10, '2026-11-02', true), step('a', 20, '2026-11-05')];
    expect(packageProgress(pkg('a'), late, TODAY)).toMatchObject({ state: 'overdue', done: 1, total: 2, overdueSteps: 1, current: { sort: 20 } });
    expect(packageProgress(pkg('a'), [step('a', 10, '2026-11-08')], TODAY).state).toBe('soon');
    expect(packageProgress(pkg('a'), [step('a', 10, '2026-11-30')], TODAY).state).toBe('doing');
    expect(packageProgress(pkg('a', { completed: true }), late, TODAY).state).toBe('done');
    expect(packageProgress(pkg('a', { archived: true }), late, TODAY).state).toBe('archived');
    expect([dueText('2026-11-06' as IsoDate, TODAY), dueText('2026-11-09' as IsoDate, TODAY), dueText('2026-11-04' as IsoDate, TODAY)]).toEqual(['Hôm nay', 'Còn 3 ngày', 'Trễ 2 ngày']);
  });
});

describe('board', () => {
  const data: BiddingData = {
    missions: [mission()],
    packages: [pkg('ok', { name: 'Máy tính' }), pkg('late', { name: 'Cổng thông tin', note: 'chờ thẩm định' }), pkg('old', { archived: true })],
    steps: [step('ok', 10, '2026-11-30'), step('late', 10, '2026-11-01', false, 'Thẩm định'), step('old', 10, '2026-10-01')],
    processes: [],
  };

  it('puts late packages first, hides archived ones by default and counts the figures', () => {
    const board = filterBoard(buildBoard(data, TODAY), NO_FILTER);
    expect(board[0]!.packages.map((p) => p.pkg.name)).toEqual(['Cổng thông tin', 'Máy tính']);
    expect(board[0]!.overdue).toBe(1);
    expect(boardFigures(buildBoard(data, TODAY), NO_FILTER)).toEqual({ missions: 1, doing: 1, overdue: 1, done: 0 });
    expect(filterBoard(buildBoard(data, TODAY), { ...NO_FILTER, shelf: 'archived' })[0]!.packages.map((p) => p.pkg.id)).toEqual(['old']);
  });

  it('searches names, notes, step names without tone marks, and filters by step deadline range', () => {
    const find = (q: string) => filterBoard(buildBoard(data, TODAY), { ...NO_FILTER, q }).flatMap((m) => m.packages.map((p) => p.pkg.id));
    expect(find('tham dinh')).toEqual(['late']);
    expect(find('may tinh')).toEqual(['ok']);
    expect(find('khong co')).toEqual([]);

    const byDate = filterBoard(buildBoard(data, TODAY), { ...NO_FILTER, fromDate: '2026-11-15' as IsoDate, toDate: '2026-12-05' as IsoDate }).flatMap((m) => m.packages.map((p) => p.pkg.id));
    expect(byDate).toEqual(['ok']);
  });

  it('computes saving, Google Docs copy links, and local template download URLs', () => {
    expect(savingOf({ budget: 1_000_000 as Vnd, winningBid: 935_000 as Vnd })).toEqual({ amount: 65_000, percent: 6.5 });
    expect(savingOf({ budget: null, winningBid: 1 as Vnd })).toBeNull();
    expect(googleCopyUrl('https://docs.google.com/document/d/abc123/edit?usp=sharing')).toBe('https://docs.google.com/document/d/abc123/copy');
    expect(googleCopyUrl('https://example.com/mau.docx')).toBeNull();
    expect(templateDownloadUrl('./bieu_mau_goc/01/BM01A.docx')).toBe('/bieu_mau_goc/01/BM01A.docx');
  });
});
