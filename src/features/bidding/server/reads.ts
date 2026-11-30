// Server reads. The tables need bidding.read (RLS); which missions and packages an actor sees is bidding.view:
// everything, or its department's plus what it owns. Applied here, before anything reaches the browser.

import type { Actor, RequestContext } from '@/core/auth';
import type { EventId, IsoDate } from '@/core/brand';
import { calendarDaysBetween, todayVN } from '@/core/dates';
import { can } from '@/core/permissions';
import { listEvents } from '@/features/progress/server';
import type {
  Activity,
  BidPackage,
  BidStep,
  BiddingData,
  BiddingHomeDigest,
  EventLinkedBidPackage,
  EventSummaryRef,
  LegalDoc,
  LinkableBidMission,
  Mission,
  PackageId,
  ProcessTemplate,
} from '../contract';
import { buildBoard } from '../domain/board';
import { packageProgress } from '../domain/schedule';
import {
  activityTable, legalDocsTable, missionsTable, packagesTable, processesTable, stepsTable,
  type ActivityRow, type LegalDocRow, type MissionRow, type PackageRow, type ProcessRow, type StepRow,
} from './tables';

export const toMission = ({ id, name, deadline, ownerUserId, ownerName, department, completed, updatedAt, version }: MissionRow): Mission =>
  ({ id, name, deadline, ownerUserId, ownerName, department, completed, updatedAt, version });

export const toPackage = (r: PackageRow): BidPackage => {
  const {
    id, missionId, name, processTitle, biddingMethod, contractType, eventId, startDate, ownerUserId, ownerName, department,
    budget, winningBid, contractor, contractDate, note, completed, archived, archivedAt, updatedAt, version,
  } = r;
  return {
    id, missionId, name, processTitle, biddingMethod, contractType, eventId, startDate, ownerUserId, ownerName, department,
    budget, winningBid, contractor, contractDate, note, completed, archived, archivedAt, updatedAt, version,
  };
};

export const toStep = (r: StepRow): BidStep => {
  const {
    id, packageId, sort, name, deadline, days, dayType, completed, completedByName, completedAt,
    links, subTasks, templateForm, templateStepUid, isCustom, version,
  } = r;
  return {
    id, packageId, sort, name, deadline, days, dayType, completed, completedByName, completedAt,
    links, subTasks, templateForm, templateStepUid, isCustom, version,
  };
};

export const toProcess = ({ id, key, title, steps, sort, updatedAt, version }: ProcessRow): ProcessTemplate =>
  ({ id, key, title, steps, sort, updatedAt, version });

export const toLegalDoc = ({ id, category, number, title, links, sort, updatedAt, version }: LegalDocRow): LegalDoc =>
  ({ id, category, number, title, links, sort, updatedAt, version });

const toActivity = ({ id, packageId, at, byName, text }: ActivityRow): Activity => ({ id, packageId, at, byName, text });

const inScope = (actor: Actor, row: { department: BidPackage['department']; ownerUserId: BidPackage['ownerUserId'] }) =>
  row.ownerUserId === actor.profile.id || can(actor, 'bidding.view', { departments: row.department ? [row.department] : [] });

async function readEventRefs(ctx: RequestContext): Promise<ReadonlyArray<EventSummaryRef>> {
  if (!can(ctx.actor, 'progress.read')) return [];
  try {
    const events = await listEvents(ctx);
    return events
      .filter((e) => !e.deletedAt)
      .map((e) => ({ id: e.id, name: e.name, eventDate: e.eventDate, department: e.department }))
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  } catch {
    return [];
  }
}

/** Missions, packages and steps the actor may see, plus process templates and linkable events. */
export async function readBidding(ctx: RequestContext): Promise<BiddingData> {
  const [missions, packages, steps, processes, events] = await Promise.all([
    ctx.db.table(missionsTable).list(),
    ctx.db.table(packagesTable).list(),
    ctx.db.table(stepsTable).list(),
    ctx.db.table(processesTable).list(),
    readEventRefs(ctx),
  ]);
  const pkgs = packages.filter((p) => inScope(ctx.actor, p));
  const pkgMissions = new Set(pkgs.map((p) => p.missionId));
  const ms = missions.filter((m) => pkgMissions.has(m.id) || inScope(ctx.actor, m));
  const pkgIds = new Set(pkgs.map((p) => p.id));
  return {
    missions: ms.map(toMission),
    packages: pkgs.map(toPackage),
    steps: steps.filter((s) => pkgIds.has(s.packageId)).map(toStep),
    processes: processes.map(toProcess),
    events,
  };
}

export async function listLegalDocs(ctx: RequestContext): Promise<ReadonlyArray<LegalDoc>> {
  return (await ctx.db.table(legalDocsTable).list()).map(toLegalDoc);
}

export async function listProcesses(ctx: RequestContext): Promise<ReadonlyArray<ProcessTemplate>> {
  return (await ctx.db.table(processesTable).list()).map(toProcess);
}

/** Live bidding packages linked to an event (visible to any event member on Kế hoạch). */
export async function listEventLinkedBidPackages(ctx: RequestContext, eventId: EventId): Promise<ReadonlyArray<EventLinkedBidPackage>> {
  if (!can(ctx.actor, 'bidding.read')) return [];
  try {
    const today = todayVN(ctx.now);
    const linked = (await ctx.db.table(packagesTable).list({ eventId })).filter((p) => !p.archived);
    if (linked.length === 0) return [];
    const [missions, steps] = await Promise.all([
      ctx.db.table(missionsTable).list(),
      ctx.db.table(stepsTable).list({ packageId: linked.map((p) => p.id) }),
    ]);
    const missionTitleById = new Map(missions.map((m) => [m.id, m.name]));
    const stepsByPkg = Map.groupBy(steps, (s) => s.packageId);
    return linked.map((p) => {
      const pkg = toPackage(p);
      const pkgSteps = (stepsByPkg.get(pkg.id) ?? []).map(toStep).sort((a, b) => a.sort - b.sort);
      const prog = packageProgress(pkg, pkgSteps, today);
      return {
        id: pkg.id,
        version: pkg.version,
        missionId: pkg.missionId,
        missionTitle: missionTitleById.get(pkg.missionId) ?? '',
        name: pkg.name,
        processTitle: pkg.processTitle,
        biddingMethod: pkg.biddingMethod,
        contractType: pkg.contractType,
        department: pkg.department,
        ownerName: pkg.ownerName,
        budget: pkg.budget,
        winningBid: pkg.winningBid,
        contractor: pkg.contractor,
        completed: prog.state === 'done',
        doneSteps: prog.done,
        totalSteps: prog.total,
        currentStepName: prog.current?.name ?? null,
        nextDeadline: prog.current?.deadline ?? null,
        overdueSteps: prog.overdueSteps,
        steps: pkgSteps.map((s) => {
          const overdue = !s.completed && s.deadline < today;
          const dueSoon = !s.completed && !overdue && calendarDaysBetween(today, s.deadline) <= 2;
          return {
            id: s.id,
            name: s.name,
            deadline: s.deadline,
            completed: s.completed,
            completedAt: s.completedAt,
            completedByName: s.completedByName,
            overdue,
            dueSoon,
          };
        }),
      };
    });
  } catch {
    return [];
  }
}

/** Bidding missions with their non-archived packages so an event can link directly to them from Tài liệu sự kiện -> Gói thầu. */
export async function listLinkableBidMissions(ctx: RequestContext): Promise<ReadonlyArray<LinkableBidMission>> {
  if (!can(ctx.actor, 'bidding.read')) return [];
  try {
    const canWork = can(ctx.actor, 'bidding.work');
    const [missions, packages] = await Promise.all([
      ctx.db.table(missionsTable).list(),
      ctx.db.table(packagesTable).list(),
    ]);
    const livePkgs = packages.filter((p) => !p.archived && inScope(ctx.actor, p));
    const pkgsByMission = Map.groupBy(livePkgs, (p) => p.missionId);
    const out: LinkableBidMission[] = [];
    for (const m of missions) {
      const mPkgs = pkgsByMission.get(m.id) ?? [];
      if (mPkgs.length === 0) continue;
      out.push({
        id: m.id,
        name: m.name,
        department: m.department,
        ownerName: m.ownerName,
        packages: mPkgs.map((p) => ({
          id: p.id,
          version: p.version,
          name: p.name,
          eventId: p.eventId,
          budget: p.budget,
          winningBid: p.winningBid,
          ownerName: p.ownerName,
          canLink: canWork && (p.ownerUserId === ctx.actor.profile.id || can(ctx.actor, 'bidding.manage', { departments: p.department ? [p.department] : [] })),
        })),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** Summary widget for PlatformHome: counts + top urgent upcoming/overdue bidding steps. */
export async function biddingHomeDigest(ctx: RequestContext, today: IsoDate = todayVN(ctx.now)): Promise<BiddingHomeDigest | null> {
  if (!can(ctx.actor, 'bidding.read')) return null;
  const data = await readBidding(ctx);
  const board = buildBoard(data, today);
  const live = board.flatMap((m) =>
    m.packages
      .filter((v) => !v.pkg.archived)
      .map((v) => ({ missionTitle: m.mission.name, view: v })),
  );
  const active = live.filter((x) => x.view.progress.state !== 'done');
  const completedPackages = live.filter((x) => x.view.progress.state === 'done').length;
  const overduePackages = live.filter((x) => x.view.progress.state === 'overdue').length;

  const upcomingSteps = active
    .flatMap(({ missionTitle, view }) => {
      const cur = view.progress.current;
      if (!cur) return [];
      return [
        {
          packageId: view.pkg.id,
          packageTitle: view.pkg.name,
          missionTitle,
          stepName: cur.name,
          deadline: cur.deadline,
          daysLeft: calendarDaysBetween(today, cur.deadline),
          assigneeName: view.pkg.ownerName,
        },
      ];
    })
    .sort((a, b) => a.daysLeft - b.daysLeft || a.deadline.localeCompare(b.deadline))
    .slice(0, 6);

  return {
    totalPackages: live.length,
    activePackages: active.length,
    completedPackages,
    overduePackages,
    upcomingSteps,
  };
}

/** A package's activity, newest first, when the actor may see the package. */
export async function readActivity(ctx: RequestContext, packageId: PackageId): Promise<ReadonlyArray<Activity>> {
  const pkg = await ctx.db.table(packagesTable).get(packageId);
  const departments = pkg?.ownerUserId === ctx.actor.profile.id && ctx.actor.profile.department ? [ctx.actor.profile.department] : pkg?.department ? [pkg.department] : [];
  if (!pkg || !can(ctx.actor, 'bidding.activity.read', { departments })) return [];
  return (await ctx.db.table(activityTable).list({ packageId })).map(toActivity);
}

export { inScope };
