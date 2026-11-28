// Runs bidding commands through the real pipeline on a memoryDb, as any actor, with the standard processes seeded.

import type { Actor, RequestContext } from '@/core/auth';
import { newId, type Instant, type IsoDate, type UserId, type Version } from '@/core/brand';
import type { CommandId, CommandResult, InputOf, Inverse, OutputOf } from '@/core/commands';
import { commandLookup, runCommand } from '@/core/commands/pipeline';
import { buildWorkCalendar } from '@/core/dates';
import { memoryDb, type DraftOf } from '@/core/db';
import { inspectMemoryDb } from '@/core/db/memory';
import { DEFAULT_SETTINGS } from '@/core/settings';
import { PTDN, testActor, XTDT } from '@/core/testing/actors';
import type { LegalDocId, MissionId, PackageId, ProcessId, StepId } from '../contract';
import { STANDARD_PROCESSES } from '../domain/standard-data';
import { commands } from '../server/commands';
import { readActivity, readBidding } from '../server/reads';
import { processesTable, type ProcessRow } from '../server/tables';

export const TODAY = '2026-11-06' as IsoDate; // a Friday
export const NOW = '2026-11-06T02:00:00.000Z' as Instant;
export const admin = testActor('admin', null);
export const leader = testActor('leader', null);
export const deptLead = testActor('dept_leader', XTDT);
export const staff = testActor('user', XTDT);
export const colleague = testActor('user', XTDT);
export const outsider = testActor('user', PTDN);

export const ids = {
  mission: () => newId<'BidMission'>() as MissionId,
  pkg: () => newId<'BidPackage'>() as PackageId,
  step: () => newId<'BidStep'>() as StepId,
  process: () => newId<'BidProcess'>() as ProcessId,
  legal: () => newId<'BidLegalDoc'>() as LegalDocId,
};

const profileRow = (a: Actor) => ({
  id: a.profile.id, email: a.profile.email, fullname: a.profile.fullname, role: a.profile.role, department: a.profile.department,
  status: 'active', is_active: true, created_at: a.profile.createdAt, updated_at: a.profile.updatedAt,
});

export async function harness(now: Instant = NOW) {
  const seed: Record<string, Record<string, unknown>[]> = {
    sce_tcsk_profiles: [admin, leader, deptLead, staff, colleague, outsider].map(profileRow),
    sce_tcsk_events: [], sce_tcsk_task_groups: [], sce_tcsk_steps: [],
    sce_tcsk_bid_missions: [], sce_tcsk_bid_packages: [], sce_tcsk_bid_steps: [], sce_tcsk_bid_activity: [], sce_tcsk_bid_processes: [], sce_tcsk_bid_legal_docs: [],
    sce_tcsk_audit_logs: [],
  };
  const lookup = commandLookup({ bidding: { commands } });
  const ctx = (actor: Actor): RequestContext => ({ actor, db: memoryDb(seed, actor), settings: { ...DEFAULT_SETTINGS, version: 1 as Version }, calendar: buildWorkCalendar([]), now });
  const processes = await ctx(admin).db.table(processesTable).insertMany(
    STANDARD_PROCESSES.map((p) => ({ ...p, id: ids.process() }) as unknown as DraftOf<ProcessRow>),
  );
  const processOf = (key: string) => processes.find((p) => p.key === key)!;

  const run = <K extends CommandId>(actor: Actor, id: K, input: InputOf<K>) => runCommand(ctx(actor), lookup, id, input) as Promise<CommandResult<OutputOf<K>>>;
  const ok = async <K extends CommandId>(actor: Actor, id: K, input: InputOf<K>) => {
    const r = await run(actor, id, input);
    if (!r.ok) throw new Error(`${id} failed: ${r.kind} ${r.message} ${JSON.stringify(r.fieldErrors ?? {})}`);
    return r;
  };
  const undo = (actor: Actor, inverse: Inverse | undefined) => {
    if (!inverse) throw new Error('no inverse');
    return run(actor, inverse.command, inverse.input as never);
  };
  const mission = async (actor: Actor = staff) => (await ok(actor, 'bidding.missions.create', { id: ids.mission(), draft: { name: 'Mua sắm CNTT 2027', deadline: '2027-06-30' as IsoDate } })).value;
  const pkg = async (missionId: MissionId, actor: Actor = staff, over: { processKey?: string; processId?: ProcessId; startDate?: IsoDate; ownerUserId?: UserId | null } = {}) =>
    (await ok(actor, 'bidding.packages.create', {
      id: ids.pkg(), missionId,
      draft: { name: 'Mua sắm 10 máy tính', processId: over.processId ?? processOf(over.processKey ?? 'chi_dinh_thau').id, startDate: over.startDate ?? TODAY, ownerUserId: over.ownerUserId ?? null },
    })).value;
  const data = (actor: Actor = admin) => readBidding(ctx(actor));
  const stepsOf = async (packageId: PackageId) => (await data()).steps.filter((s) => s.packageId === packageId).toSorted((a, b) => a.sort - b.sort);
  return {
    run, ok, undo, mission, pkg, data, stepsOf, processOf,
    activity: (packageId: PackageId, actor: Actor = admin) => readActivity(ctx(actor), packageId),
    audits: () => inspectMemoryDb(seed, 'sce_tcsk_audit_logs') as ReadonlyArray<{ action: string; summary: string }>,
  };
}
