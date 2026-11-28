// The board's read model: missions with their packages and each package's progress, filtered and sorted so late work
// comes first. Pure.

import type { IsoDate } from '@/core/brand';
import { resolveNasAssetUrl } from '@/core/nas/connector';
import { matchesQuery } from '@/core/text';
import type { BidPackage, BidStep, BiddingData, Mission } from '../contract';
import { STATE_WEIGHT, packageProgress, type PackageProgress, type PackageState } from './schedule';

export interface PackageView { pkg: BidPackage; steps: BidStep[]; progress: PackageProgress }
export interface MissionView { mission: Mission; packages: PackageView[]; state: PackageState | null; overdue: number }

export type Shelf = 'active' | 'archived' | 'all';
export type Quick = 'all' | 'doing' | 'overdue' | 'done';
export interface BoardFilter {
  q: string;
  department: string;
  owner: string;
  shelf: Shelf;
  quick: Quick;
  fromDate?: IsoDate | '';
  toDate?: IsoDate | '';
}
export const NO_FILTER: BoardFilter = { q: '', department: '', owner: '', shelf: 'active', quick: 'all', fromDate: '', toDate: '' };

export function buildBoard(data: BiddingData, today: IsoDate): MissionView[] {
  const stepsOf = Map.groupBy(data.steps, (s) => s.packageId);
  const pkgsOf = Map.groupBy(data.packages, (p) => p.missionId);
  return data.missions
    .map((mission) => {
      const packages = (pkgsOf.get(mission.id) ?? [])
        .map((pkg) => {
          const steps = (stepsOf.get(pkg.id) ?? []).sort((a, b) => a.sort - b.sort);
          return { pkg, steps, progress: packageProgress(pkg, steps, today) };
        })
        .sort(
          (a, b) =>
            STATE_WEIGHT[a.progress.state] - STATE_WEIGHT[b.progress.state] ||
            (a.progress.current?.deadline ?? '9999').localeCompare(b.progress.current?.deadline ?? '9999'),
        );
      const live = packages.filter((p) => p.progress.state !== 'archived');
      const state =
        live.length === 0
          ? null
          : live.reduce<PackageState>(
              (s, p) => (STATE_WEIGHT[p.progress.state] < STATE_WEIGHT[s] ? p.progress.state : s),
              'done',
            );
      return { mission, packages, state, overdue: live.filter((p) => p.progress.state === 'overdue').length };
    })
    .sort(
      (a, b) =>
        Number(a.mission.completed) - Number(b.mission.completed) ||
        STATE_WEIGHT[a.state ?? 'doing'] - STATE_WEIGHT[b.state ?? 'doing'] ||
        a.mission.deadline.localeCompare(b.mission.deadline),
    );
}

const quickMatch = (v: PackageView, quick: Quick) =>
  quick === 'all' ||
  (quick === 'done'
    ? v.progress.state === 'done'
    : quick === 'overdue'
      ? v.progress.state === 'overdue'
      : v.progress.state === 'doing' || v.progress.state === 'soon');

function dateRangeMatch(steps: ReadonlyArray<BidStep>, fromDate?: IsoDate | '', toDate?: IsoDate | ''): boolean {
  const from = fromDate || '';
  const to = toDate || '';
  if (!from && !to) return true;
  return steps.some((s) => (!from || s.deadline >= from) && (!to || s.deadline <= to));
}

function packageMatches(m: Mission, v: PackageView, f: BoardFilter): boolean {
  if (f.shelf === 'active' && v.pkg.archived) return false;
  if (f.shelf === 'archived' && !v.pkg.archived) return false;
  if (f.department && v.pkg.department !== f.department) return false;
  if (f.owner && v.pkg.ownerName !== f.owner) return false;
  if (!quickMatch(v, f.quick)) return false;
  if (!dateRangeMatch(v.steps, f.fromDate, f.toDate)) return false;
  return matchesQuery(
    f.q,
    m.name,
    v.pkg.name,
    v.pkg.note,
    v.pkg.contractor,
    v.pkg.ownerName,
    v.pkg.processTitle,
    v.pkg.biddingMethod,
    ...v.steps.map((s) => s.name),
  );
}

/** Missions narrowed by the filter; a mission stays when one of its packages does, or it matches and has none. */
export function filterBoard(board: ReadonlyArray<MissionView>, f: BoardFilter): MissionView[] {
  const narrowing =
    f.department !== '' ||
    f.owner !== '' ||
    f.quick !== 'all' ||
    f.shelf === 'archived' ||
    Boolean(f.fromDate) ||
    Boolean(f.toDate);
  return board.flatMap((m) => {
    const packages = m.packages.filter((v) => packageMatches(m.mission, v, f));
    const keepEmpty = m.packages.length === 0 && !narrowing && matchesQuery(f.q, m.mission.name);
    return packages.length > 0 || keepEmpty ? [{ ...m, packages }] : [];
  });
}

export interface BoardFigures { missions: number; doing: number; overdue: number; done: number }
/** Counts over the board narrowed by everything but the quick status filter, like the old chips. */
export function boardFigures(board: ReadonlyArray<MissionView>, f: BoardFilter): BoardFigures {
  const base = filterBoard(board, { ...f, quick: 'all' });
  const pkgs = base.flatMap((m) => m.packages);
  return {
    missions: base.filter((m) => !m.mission.completed).length,
    doing: pkgs.filter((p) => p.progress.state === 'doing' || p.progress.state === 'soon').length,
    overdue: pkgs.filter((p) => p.progress.state === 'overdue').length,
    done: pkgs.filter((p) => p.progress.state === 'done').length,
  };
}

export const ownerNames = (data: BiddingData) =>
  [...new Set(data.packages.map((p) => p.ownerName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));

/** "Tiết kiệm 120.000.000 đ (6,5%)" basis: the budget minus the winning bid, when both are known. */
export function savingOf(pkg: Pick<BidPackage, 'budget' | 'winningBid'>): { amount: number; percent: number } | null {
  if (pkg.budget === null || pkg.winningBid === null || pkg.budget <= 0) return null;
  const amount = pkg.budget - pkg.winningBid;
  return { amount, percent: Math.round((amount / pkg.budget) * 1000) / 10 };
}

/** A Google Docs link opened as "make a copy", so the officer drafts in their own Drive. */
export function googleCopyUrl(url: string): string | null {
  const m = /^https:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([\w-]+)/.exec(url);
  return m ? `https://docs.google.com/${m[1]}/d/${m[2]}/copy` : null;
}

/** Turn supported cloud template links and local/NAS paths into download URLs without opening the source in an editor. */
export function templateDownloadUrl(raw: string): string {
  const resolved = resolveNasAssetUrl(raw);
  try {
    const url = new URL(resolved);
    if (url.protocol !== 'https:') return resolved;
    if (url.hostname === 'docs.google.com') {
      const google = /^\/(document|spreadsheets|presentation)\/d\/([\w-]+)/.exec(url.pathname);
      if (google) {
        const ext = google[1] === 'document' ? 'docx' : google[1] === 'spreadsheets' ? 'xlsx' : 'pptx';
        url.pathname = `/${google[1]}/d/${google[2]}/export`;
        url.search = `?format=${ext}`;
        url.hash = '';
        return url.toString();
      }
    }
    if (url.hostname === 'drive.google.com') {
      const drive = /^\/file\/d\/([\w-]+)/.exec(url.pathname);
      if (drive) return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(drive[1]!)}`;
      const id = url.pathname === '/open' ? url.searchParams.get('id') : null;
      if (id) return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
    }
    if (url.pathname.includes('/storage/v1/object/')) {
      const filename = url.pathname.split('/').at(-1) || 'template';
      url.searchParams.set('download', decodeURIComponent(filename));
      return url.toString();
    }
    return resolved;
  } catch {
    return resolved;
  }
}
