// Every write of the bidding feature. A user may update assigned work; only admins manage other people's work,
// process templates, step forms and the legal library.
// Each package change also adds a line to the package's activity trail.

import { z } from 'zod';
import { newId, type Instant, type IsoDate, type UserId, type Version } from '@/core/brand';
import { CommandError, defineCommands, type AuditEntry, type CommandContext, type CommandSpec, type InputOf, type Inverse, type Sig } from '@/core/commands';
import { addCalendarDays, formatVNDate } from '@/core/dates';
import { DbError, type DraftOf, type Schema } from '@/core/db';
import { can } from '@/core/permissions';
import { foldVi } from '@/core/text';
import type { DepartmentName } from '@/core/vocab';
import { listProfiles } from '@/features/core/server';
import type {
  Activity, BidPackage, BidStep, DayType, LegalDoc, LegalDocId, LinkRef, Mission, MissionId, PackageId,
  ProcessId, ProcessTemplate, StepId, SubTask, TemplateForm,
} from '../contract';
import { defaultBiddingMethodForProcess, isPdfLink } from '../domain/docx-fill';
import { scheduleSteps, cascadeFrom } from '../domain/schedule';
import {
  PACKAGE_PATCH_KEYS, dayTypeSchema, dateSchema, legalDocDraftSchema, legalDocIdSchema, linkSchema,
  missionDraftSchema, missionIdSchema, packageCreateSchema, packageIdSchema, packagePatchSchema,
  processDraftSchema, processIdSchema, processSyncSchema, stepEditSchema, stepIdSchema, templateFormSchema, versionSchema,
  type LegalDocDraft, type MissionDraft, type PackageCreate, type PackagePatch, type ProcessDraft, type ProcessSyncInput,
} from '../domain/schemas';
import { inScope, readActivity, toLegalDoc, toMission, toPackage, toProcess, toStep } from './reads';
import {
  activityTable, legalDocsTable, missionsTable, packagesTable, processesTable, stepsTable,
  type ActivityRow, type LegalDocRow, type MissionRow, type PackageRow, type ProcessRow, type StepRow,
} from './tables';

export interface SyncProcessResult {
  syncedPackages: number;
  addedSteps: number;
  updatedSteps: number;
  removedSteps: number;
}

export interface PackageSyncSnapshot {
  packageId: PackageId;
  processTitle: string;
  steps: ReadonlyArray<{
    id: StepId;
    sort: number;
    name: string;
    deadline: IsoDate;
    days: number;
    dayType: DayType;
    completed: boolean;
    completedByName: string;
    completedAt: Instant | null;
    links: ReadonlyArray<LinkRef>;
    subTasks: ReadonlyArray<SubTask>;
    templateForm: TemplateForm | null;
    templateStepUid: string | null;
    isCustom: boolean;
  }>;
}

declare module '@/core/commands' {
  interface CommandMap {
    'bidding.missions.create': Sig<{ id: MissionId; draft: MissionDraft }, Mission>;
    'bidding.missions.update': Sig<{ id: MissionId; version: Version; draft: MissionDraft }, Mission>;
    'bidding.missions.setCompleted': Sig<{ id: MissionId; version: Version; completed: boolean }, Mission>;
    /** Removes the mission with its packages, steps and activity. */
    'bidding.missions.delete': Sig<{ id: MissionId; version: Version }, { packages: number }>;
    /** A package with the steps of the chosen process, scheduled from its start date. */
    'bidding.packages.create': Sig<{ id: PackageId; missionId: MissionId; draft: PackageCreate }, BidPackage>;
    /** A new start date reschedules every step from its norm. */
    'bidding.packages.update': Sig<{ id: PackageId; version: Version; patch: PackagePatch }, BidPackage>;
    'bidding.packages.setNote': Sig<{ id: PackageId; version: Version; note: string }, BidPackage>;
    'bidding.packages.setCompleted': Sig<{ id: PackageId; version: Version; completed: boolean }, BidPackage>;
    'bidding.packages.setArchived': Sig<{ id: PackageId; version: Version; archived: boolean }, BidPackage>;
    'bidding.packages.delete': Sig<{ id: PackageId; version: Version }, null>;
    'bidding.packages.activity': Sig<{ id: PackageId }, ReadonlyArray<Activity>>;
    'bidding.steps.setCompleted': Sig<{ id: StepId; version: Version; completed: boolean; pdfLink?: LinkRef }, BidStep>;
    /** Renames a step and moves its deadline; the steps after it shift by their own norms. */
    'bidding.steps.update': Sig<{ id: StepId; version: Version; name: string; deadline: IsoDate }, BidStep>;
    'bidding.steps.add': Sig<{ id: StepId; packageId: PackageId }, BidStep>;
    'bidding.steps.delete': Sig<{ id: StepId; version: Version }, null>;
    'bidding.steps.move': Sig<{ id: StepId; direction: 'up' | 'down' }, null>;
    'bidding.steps.setLinks': Sig<{ id: StepId; version: Version; links: ReadonlyArray<LinkRef> }, BidStep>;
    'bidding.steps.setSubTasks': Sig<{ id: StepId; version: Version; subTasks: ReadonlyArray<SubTask> }, BidStep>;
    'bidding.steps.setTemplateForm': Sig<{ id: StepId; version: Version; form: TemplateForm | null }, BidStep>;
    'bidding.processes.save': Sig<{ id: ProcessId; version: Version | null; draft: ProcessDraft }, ProcessTemplate>;
    'bidding.processes.delete': Sig<{ id: ProcessId; version: Version }, null>;
    'bidding.processes.sync': Sig<ProcessSyncInput, SyncProcessResult>;
    'bidding.processes.restorePackages': Sig<{ snapshots: ReadonlyArray<PackageSyncSnapshot> }, number>;
    'bidding.legal.save': Sig<{ id: LegalDocId; version: Version | null; draft: LegalDocDraft }, LegalDoc>;
    'bidding.legal.delete': Sig<{ id: LegalDocId; version: Version }, null>;
  }
}

const asSchema = <T>(s: z.ZodType): Schema<T> => s as unknown as Schema<T>;
const inverse = <K extends Inverse['command']>(command: K, input: InputOf<K>, label: string) => ({ command, input, label }) as Inverse;
type Entity = 'bid_mission' | 'bid_package' | 'bid_step' | 'bid_process' | 'bid_legal_doc';
const audit = (action: string, summary: string, entity: Entity, entityId: string | null): AuditEntry => ({ action, summary, eventId: null, entity, entityId });
type Spec<I, O> = CommandSpec<I, O>;

const WORK = { perm: 'bidding.work', global: true } as const;
const TEMPLATES = { perm: 'bidding.templates', global: true } as const;
const q = (s: string) => `"${s.length > 80 ? `${s.slice(0, 80)}…` : s}"`;
const me = (ctx: CommandContext) => ctx.actor.profile.id as UserId;
const myName = (ctx: CommandContext) => ctx.actor.profile.fullname || ctx.actor.profile.email;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const normStepName = (s: string) => foldVi(s).replace(/[:.,;()\-–]/g, ' ').replace(/\s+/g, ' ').trim();
const fresh = (row: { version: Version }, version: Version) => {
  if (row.version !== version) throw new DbError('conflict');
};

/** Owner of the row, or bidding.manage over its department (or everywhere). */
function mayEdit(ctx: CommandContext, row: { ownerUserId: UserId | null; department: DepartmentName | null }): boolean {
  return row.ownerUserId === me(ctx) || can(ctx.actor, 'bidding.manage', { departments: row.department ? [row.department] : [] });
}
function assertEdit(ctx: CommandContext, row: { ownerUserId: UserId | null; department: DepartmentName | null }, what: string) {
  if (!mayEdit(ctx, row)) throw new CommandError('forbidden', `Chỉ chuyên viên phụ trách hoặc quản trị viên mới thao tác được ${what}.`);
}

const notFound = <R>(row: R | null): R => {
  if (!row) throw new DbError('not_found');
  return row;
};
const missionOf = async (ctx: CommandContext, id: MissionId) => notFound(await ctx.db.table(missionsTable).get(id));
const packageOf = async (ctx: CommandContext, id: PackageId) => notFound(await ctx.db.table(packagesTable).get(id));
const stepOf = async (ctx: CommandContext, id: StepId) => notFound(await ctx.db.table(stepsTable).get(id));
const processOf = async (ctx: CommandContext, id: ProcessId) => notFound(await ctx.db.table(processesTable).get(id));
const legalOf = async (ctx: CommandContext, id: LegalDocId) => notFound(await ctx.db.table(legalDocsTable).get(id));
const stepsOf = async (ctx: CommandContext, packageId: PackageId) => (await ctx.db.table(stepsTable).list({ packageId })).sort((a, b) => a.sort - b.sort);

async function log(ctx: CommandContext, packageId: PackageId, text: string) {
  await ctx.db.table(activityTable).insert({ id: newId<'BidActivity'>(), packageId, at: ctx.now, byName: myName(ctx), text } as unknown as DraftOf<ActivityRow>);
}

/** The assignee's name and department: the actor itself, or an account the actor may list (manage only). */
async function resolveOwner(ctx: CommandContext, ownerUserId: UserId | null): Promise<{ ownerUserId: UserId | null; ownerName: string; department: DepartmentName | null }> {
  const self = ctx.actor.profile;
  if (ownerUserId === null || ownerUserId === self.id) return { ownerUserId: self.id as UserId, ownerName: myName(ctx), department: self.department };
  const found = (await listProfiles(ctx)).find((p) => p.id === ownerUserId && p.status === 'active');
  if (!found) throw new CommandError('invalid', 'Không tìm thấy chuyên viên được phân công, hoặc bạn không quản lý tài khoản đó.');
  if (!can(ctx.actor, 'bidding.manage', { departments: found.department ? [found.department] : [] })) {
    throw new CommandError('forbidden', 'Bạn chỉ phân công được chuyên viên trong phạm vi mình quản lý.');
  }
  return { ownerUserId: found.id as UserId, ownerName: found.fullname || found.email, department: found.department };
}

// ---------- missions ----------

const createMission: Spec<InputOf<'bidding.missions.create'>, Mission> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: missionIdSchema, draft: missionDraftSchema })),
  authorize: WORK,
  async run(ctx, { id, draft }) {
    const row = await ctx.db.table(missionsTable).insert({
      ...draft,
      id,
      ownerUserId: me(ctx),
      ownerName: myName(ctx),
      department: ctx.actor.profile.department,
      completed: false,
    } as unknown as DraftOf<MissionRow>);
    return {
      value: toMission(row),
      audit: audit('TẠO NHIỆM VỤ ĐẤU THẦU', `Tạo nhiệm vụ ${q(row.name)}, hạn ${formatVNDate(row.deadline)}`, 'bid_mission', id),
      inverse: inverse('bidding.missions.delete', { id, version: row.version }, `Tạo nhiệm vụ ${q(row.name)}`),
    };
  },
};

const updateMission: Spec<InputOf<'bidding.missions.update'>, Mission> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: missionIdSchema, version: versionSchema, draft: missionDraftSchema })),
  authorize: WORK,
  async run(ctx, { id, version, draft }) {
    const before = await missionOf(ctx, id);
    assertEdit(ctx, before, 'nhiệm vụ này');
    fresh(before, version);
    const after = await ctx.db.table(missionsTable).update(id, draft as Partial<DraftOf<MissionRow>>, { expectedVersion: version });
    return {
      value: toMission(after),
      audit: audit('CẬP NHẬT NHIỆM VỤ ĐẤU THẦU', `Sửa nhiệm vụ ${q(after.name)}`, 'bid_mission', id),
      inverse: inverse('bidding.missions.update', { id, version: after.version, draft: { name: before.name, deadline: before.deadline } }, `Sửa nhiệm vụ ${q(after.name)}`),
    };
  },
};

const setMissionCompleted: Spec<InputOf<'bidding.missions.setCompleted'>, Mission> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: missionIdSchema, version: versionSchema, completed: z.boolean() })),
  authorize: WORK,
  async run(ctx, { id, version, completed }) {
    const before = await missionOf(ctx, id);
    assertEdit(ctx, before, 'nhiệm vụ này');
    fresh(before, version);
    const after = await ctx.db.table(missionsTable).update(id, { completed } as Partial<DraftOf<MissionRow>>, { expectedVersion: version });
    return {
      value: toMission(after),
      audit: audit('CHỐT NHIỆM VỤ ĐẤU THẦU', `${completed ? 'Chốt hoàn thành' : 'Mở lại'} nhiệm vụ ${q(after.name)}`, 'bid_mission', id),
      inverse: inverse('bidding.missions.setCompleted', { id, version: after.version, completed: !completed }, `${completed ? 'Chốt' : 'Mở lại'} nhiệm vụ ${q(after.name)}`),
    };
  },
};

async function removePackages(ctx: CommandContext, ids: ReadonlyArray<PackageId>) {
  for (let i = 0; i < ids.length; i += 100) {
    const slice = ids.slice(i, i + 100);
    await ctx.db.table(stepsTable).removeWhere({ packageId: slice });
    await ctx.db.table(packagesTable).removeWhere({ id: slice });
  }
}

const deleteMission: Spec<InputOf<'bidding.missions.delete'>, { packages: number }> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: missionIdSchema, version: versionSchema })),
  authorize: WORK,
  async run(ctx, { id, version }) {
    const m = await missionOf(ctx, id);
    assertEdit(ctx, m, 'nhiệm vụ này');
    fresh(m, version);
    const pkgs = await ctx.db.table(packagesTable).list({ missionId: id });
    if (pkgs.some((p) => !mayEdit(ctx, p))) throw new CommandError('forbidden', 'Nhiệm vụ có gói thầu của người khác mà bạn không quản lý; không xóa được.');
    await removePackages(ctx, pkgs.map((p) => p.id));
    await ctx.db.table(missionsTable).remove(id, { expectedVersion: version });
    return { value: { packages: pkgs.length }, audit: audit('XÓA NHIỆM VỤ ĐẤU THẦU', `Xóa nhiệm vụ ${q(m.name)} cùng ${pkgs.length} gói thầu`, 'bid_mission', id) };
  },
};

// ---------- packages ----------

const createPackage: Spec<InputOf<'bidding.packages.create'>, BidPackage> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: packageIdSchema, missionId: missionIdSchema, draft: packageCreateSchema })),
  authorize: WORK,
  async run(ctx, { id, missionId, draft }) {
    const d = draft as z.output<typeof packageCreateSchema>;
    const mission = await missionOf(ctx, missionId);
    if (!mayEdit(ctx, mission) && !inScope(ctx.actor, mission)) throw new CommandError('forbidden', 'Bạn không thêm được gói thầu vào nhiệm vụ này.');
    const process = await processOf(ctx, d.processId);
    const owner = await resolveOwner(ctx, d.ownerUserId);
    const biddingMethod = (d.biddingMethod || '').trim() || defaultBiddingMethodForProcess(process.key);
    const contractType = (d.contractType || '').trim() || 'Trọn gói';
    const row = await ctx.db.table(packagesTable).insert({
      id,
      missionId,
      name: d.name,
      processTitle: process.title,
      biddingMethod,
      contractType,
      eventId: d.eventId ?? null,
      startDate: d.startDate,
      ...owner,
      budget: null,
      winningBid: null,
      contractor: '',
      contractDate: null,
      note: '',
      completed: false,
      archived: false,
      archivedAt: null,
    } as unknown as DraftOf<PackageRow>);
    const deadlines = scheduleSteps(ctx.calendar, d.startDate, process.steps);
    await ctx.db.table(stepsTable).insertMany(
      process.steps.map((s, i) => ({
        id: newId<'BidStep'>(),
        packageId: id,
        sort: (i + 1) * 10,
        name: s.name,
        deadline: deadlines[i]!,
        days: s.days,
        dayType: s.dayType,
        completed: false,
        completedByName: '',
        completedAt: null,
        links: [],
        subTasks: [],
        templateForm: s.templateForm,
        templateStepUid: s.stepUid ?? null,
        isCustom: false,
      }) as unknown as DraftOf<StepRow>),
    );
    await log(ctx, id, `Khởi tạo theo quy trình "${process.title}" (${process.steps.length} bước), bắt đầu ${formatVNDate(d.startDate)}`);
    return {
      value: toPackage(row),
      audit: audit('TẠO GÓI THẦU', `Thêm gói thầu ${q(row.name)} vào ${q(mission.name)}, quy trình "${process.title}", phụ trách ${row.ownerName}`, 'bid_package', id),
    };
  },
};

const FIELD: Record<(typeof PACKAGE_PATCH_KEYS)[number], string> = {
  name: 'tên',
  startDate: 'ngày bắt đầu',
  ownerUserId: 'chuyên viên phụ trách',
  biddingMethod: 'hình thức LCNT',
  contractType: 'loại hợp đồng',
  eventId: 'sự kiện liên kết',
  budget: 'giá dự toán',
  winningBid: 'giá trúng thầu',
  contractor: 'nhà thầu',
  contractDate: 'ngày ký hợp đồng',
};

const updatePackage: Spec<InputOf<'bidding.packages.update'>, BidPackage> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: packageIdSchema, version: versionSchema, patch: packagePatchSchema })),
  authorize: WORK,
  async run(ctx, { id, version, patch }) {
    const before = await packageOf(ctx, id);
    assertEdit(ctx, before, 'gói thầu này');
    fresh(before, version);
    const keys = PACKAGE_PATCH_KEYS.filter((k) => patch[k] !== undefined && !same(patch[k], before[k]));
    if (keys.length === 0) return { value: toPackage(before), audit: audit('CẬP NHẬT GÓI THẦU', `Lưu gói thầu ${q(before.name)}: không có thay đổi`, 'bid_package', id) };
    const changes: Record<string, unknown> = Object.fromEntries(keys.filter((k) => k !== 'ownerUserId').map((k) => [k, patch[k]]));
    if (keys.includes('ownerUserId')) Object.assign(changes, await resolveOwner(ctx, patch.ownerUserId ?? null));
    const after = await ctx.db.table(packagesTable).update(id, changes as Partial<DraftOf<PackageRow>>, { expectedVersion: version });
    if (keys.includes('startDate')) {
      const steps = await stepsOf(ctx, id);
      const deadlines = scheduleSteps(ctx.calendar, after.startDate, steps);
      for (const [i, s] of steps.entries()) {
        if (s.deadline !== deadlines[i]) await ctx.db.table(stepsTable).update(s.id, { deadline: deadlines[i] } as Partial<DraftOf<StepRow>>, { overwrite: 'idempotent-set' });
      }
    }
    const what = keys.map((k) => FIELD[k]).join(', ');
    await log(ctx, id, `Sửa ${what}${keys.includes('startDate') ? `; lịch các bước tính lại từ ${formatVNDate(after.startDate)}` : ''}`);
    return { value: toPackage(after), audit: audit('CẬP NHẬT GÓI THẦU', `Sửa gói thầu ${q(after.name)}: ${what}`, 'bid_package', id) };
  },
};

function packageToggle<K extends 'note' | 'completed' | 'archived'>(field: K, action: string, describe: (v: BidPackage[K], name: string) => string) {
  return async (ctx: CommandContext, id: PackageId, version: Version, value: BidPackage[K]) => {
    const before = await packageOf(ctx, id);
    assertEdit(ctx, before, 'gói thầu này');
    fresh(before, version);
    const extra = field === 'archived' ? { archivedAt: value ? ctx.now : null } : {};
    const after = await ctx.db.table(packagesTable).update(id, { [field]: value, ...extra } as Partial<DraftOf<PackageRow>>, { expectedVersion: version });
    const text = describe(value, after.name);
    await log(ctx, id, text);
    return { before, after, audit: audit(action, text, 'bid_package', id) };
  };
}

const noteToggle = packageToggle('note', 'GHI CHÚ GÓI THẦU', (v, n) => (v ? `Cập nhật ghi chú gói thầu ${q(n)}` : `Xóa ghi chú gói thầu ${q(n)}`));
const setNote: Spec<InputOf<'bidding.packages.setNote'>, BidPackage> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: packageIdSchema, version: versionSchema, note: z.string().trim().max(4000) })),
  authorize: WORK,
  async run(ctx, { id, version, note }) {
    const r = await noteToggle(ctx, id, version, note);
    return { value: toPackage(r.after), audit: r.audit, inverse: inverse('bidding.packages.setNote', { id, version: r.after.version, note: r.before.note }, 'Sửa ghi chú') };
  },
};

const completeToggle = packageToggle('completed', 'CHỐT GÓI THẦU', (v, n) => (v ? `Chốt hoàn thành gói thầu ${q(n)}` : `Hủy chốt hoàn thành gói thầu ${q(n)}`));
const setCompleted: Spec<InputOf<'bidding.packages.setCompleted'>, BidPackage> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: packageIdSchema, version: versionSchema, completed: z.boolean() })),
  authorize: WORK,
  async run(ctx, { id, version, completed }) {
    const r = await completeToggle(ctx, id, version, completed);
    return { value: toPackage(r.after), audit: r.audit, inverse: inverse('bidding.packages.setCompleted', { id, version: r.after.version, completed: !completed }, completed ? 'Chốt gói thầu' : 'Hủy chốt') };
  },
};

const archiveToggle = packageToggle('archived', 'LƯU TRỮ GÓI THẦU', (v, n) => (v ? `Lưu trữ gói thầu ${q(n)}` : `Khôi phục gói thầu ${q(n)} từ lưu trữ`));
const setArchived: Spec<InputOf<'bidding.packages.setArchived'>, BidPackage> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: packageIdSchema, version: versionSchema, archived: z.boolean() })),
  authorize: WORK,
  async run(ctx, { id, version, archived }) {
    const r = await archiveToggle(ctx, id, version, archived);
    return { value: toPackage(r.after), audit: r.audit, inverse: inverse('bidding.packages.setArchived', { id, version: r.after.version, archived: !archived }, archived ? 'Lưu trữ gói thầu' : 'Khôi phục gói thầu') };
  },
};

const deletePackage: Spec<InputOf<'bidding.packages.delete'>, null> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: packageIdSchema, version: versionSchema })),
  authorize: WORK,
  async run(ctx, { id, version }) {
    const p = await packageOf(ctx, id);
    assertEdit(ctx, p, 'gói thầu này');
    fresh(p, version);
    await removePackages(ctx, [id]);
    return { value: null, audit: audit('XÓA GÓI THẦU', `Xóa gói thầu ${q(p.name)}`, 'bid_package', id) };
  },
};

const activity: Spec<InputOf<'bidding.packages.activity'>, ReadonlyArray<Activity>> = {
  kind: 'query',
  input: asSchema(z.object({ id: packageIdSchema })),
  authorize: { perm: 'bidding.activity.read', global: true },
  async run(ctx, { id }) {
    return { value: await readActivity(ctx, id), audit: null };
  },
};

// ---------- steps ----------

async function stepAndPackage(ctx: CommandContext, id: StepId) {
  const step = await stepOf(ctx, id);
  const pkg = await packageOf(ctx, step.packageId);
  assertEdit(ctx, pkg, 'gói thầu này');
  return { step, pkg };
}

const setStepCompleted: Spec<InputOf<'bidding.steps.setCompleted'>, BidStep> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: stepIdSchema, version: versionSchema, completed: z.boolean(), pdfLink: linkSchema.optional() })),
  authorize: WORK,
  async run(ctx, { id, version, completed, pdfLink }) {
    const { step, pkg } = await stepAndPackage(ctx, id);
    fresh(step, version);
    if (completed && (await stepsOf(ctx, pkg.id)).some((previous) => previous.sort < step.sort && !previous.completed)) {
      throw new CommandError('invalid', 'Hãy hoàn thành các bước trước đó trước.');
    }
    if (!completed && (await stepsOf(ctx, pkg.id)).some((later) => later.sort > step.sort && later.completed)) {
      throw new CommandError('invalid', 'Hãy bỏ hoàn thành các bước sau trước.');
    }
    const nextLinks =
      pdfLink && !step.links.some((l) => l.url === pdfLink.url)
        ? [...step.links, pdfLink]
        : step.links;

    if (completed && step.templateForm !== null && !nextLinks.some(isPdfLink)) {
      throw new CommandError('invalid', 'Bước này có biểu mẫu quy định. Vui lòng tải lên bản scan PDF đã ký duyệt trước khi hoàn thành.');
    }

    const patch: Partial<DraftOf<StepRow>> = {
      completed,
      completedByName: completed ? myName(ctx) : '',
      completedAt: completed ? ctx.now : null,
      ...(pdfLink ? { links: [...nextLinks] } : {}),
    };
    const after = await ctx.db.table(stepsTable).update(id, patch, { expectedVersion: version });
    await log(
      ctx,
      pkg.id,
      `${completed ? 'Hoàn thành' : 'Bỏ hoàn thành'} bước: ${step.name}${pdfLink ? ` (đính kèm ${pdfLink.name})` : ''}`,
    );
    return {
      value: toStep(after),
      audit: audit('CẬP NHẬT BƯỚC GÓI THẦU', `${completed ? 'Hoàn thành' : 'Bỏ hoàn thành'} bước ${q(step.name)} của ${q(pkg.name)}`, 'bid_step', id),
      inverse: inverse('bidding.steps.setCompleted', { id, version: after.version, completed: !completed }, `${completed ? 'Hoàn thành' : 'Bỏ hoàn thành'} bước`),
    };
  },
};

const updateStep: Spec<InputOf<'bidding.steps.update'>, BidStep> = {
  kind: 'mutation',
  input: asSchema(stepEditSchema.extend({ id: stepIdSchema, version: versionSchema })),
  authorize: WORK,
  async run(ctx, { id, version, name, deadline }) {
    const { step, pkg } = await stepAndPackage(ctx, id);
    fresh(step, version);
    const after = await ctx.db.table(stepsTable).update(id, { name, deadline } as Partial<DraftOf<StepRow>>, { expectedVersion: version });
    let shifted = 0;
    if (deadline !== step.deadline) {
      const steps = await stepsOf(ctx, pkg.id);
      const index = steps.findIndex((s) => s.id === id);
      const next = cascadeFrom(ctx.calendar, steps, index, deadline);
      for (const [k, s] of steps.slice(index + 1).entries()) {
        if (s.completed || s.deadline === next[k]) continue;
        await ctx.db.table(stepsTable).update(s.id, { deadline: next[k] } as Partial<DraftOf<StepRow>>, { overwrite: 'idempotent-set' });
        shifted += 1;
      }
    }
    await log(ctx, pkg.id, `Sửa bước "${name}"${deadline !== step.deadline ? `: hạn ${formatVNDate(step.deadline)} → ${formatVNDate(deadline)}${shifted > 0 ? `, dời ${shifted} bước sau` : ''}` : ''}`);
    return { value: toStep(after), audit: audit('CẬP NHẬT BƯỚC GÓI THẦU', `Sửa bước ${q(name)} của ${q(pkg.name)}${shifted > 0 ? `, dời lịch ${shifted} bước sau` : ''}`, 'bid_step', id) };
  },
};

const addStep: Spec<InputOf<'bidding.steps.add'>, BidStep> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: stepIdSchema, packageId: packageIdSchema })),
  authorize: WORK,
  async run(ctx, { id, packageId }) {
    const pkg = await packageOf(ctx, packageId);
    assertEdit(ctx, pkg, 'gói thầu này');
    const steps = await stepsOf(ctx, packageId);
    const last = steps.at(-1);
    const row = await ctx.db.table(stepsTable).insert({
      id,
      packageId,
      sort: (last?.sort ?? 0) + 10,
      name: 'Công việc phát sinh',
      deadline: addCalendarDays(last?.deadline ?? pkg.startDate, 1),
      days: 1,
      dayType: 'calendar',
      completed: false,
      completedByName: '',
      completedAt: null,
      links: [],
      subTasks: [],
      templateForm: null,
      templateStepUid: null,
      isCustom: true,
    } as unknown as DraftOf<StepRow>);
    await log(ctx, packageId, 'Thêm bước phát sinh');
    return { value: toStep(row), audit: audit('THÊM BƯỚC GÓI THẦU', `Thêm bước phát sinh vào ${q(pkg.name)}`, 'bid_step', id), inverse: inverse('bidding.steps.delete', { id, version: row.version }, 'Thêm bước') };
  },
};

const deleteStep: Spec<InputOf<'bidding.steps.delete'>, null> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: stepIdSchema, version: versionSchema })),
  authorize: WORK,
  async run(ctx, { id, version }) {
    const { step, pkg } = await stepAndPackage(ctx, id);
    fresh(step, version);
    await ctx.db.table(stepsTable).remove(id, { expectedVersion: version });
    await log(ctx, pkg.id, `Xóa bước: ${step.name}`);
    return { value: null, audit: audit('XÓA BƯỚC GÓI THẦU', `Xóa bước ${q(step.name)} của ${q(pkg.name)}`, 'bid_step', id) };
  },
};

const moveStep: Spec<InputOf<'bidding.steps.move'>, null> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: stepIdSchema, direction: z.enum(['up', 'down']) })),
  authorize: WORK,
  async run(ctx, { id, direction }) {
    const { step, pkg } = await stepAndPackage(ctx, id);
    const steps = await stepsOf(ctx, pkg.id);
    const i = steps.findIndex((s) => s.id === id);
    const j = direction === 'up' ? i - 1 : i + 1;
    const other = steps[j];
    if (!other) return { value: null, audit: audit('ĐỔI THỨ TỰ BƯỚC', `Bước ${q(step.name)} đã ở ${direction === 'up' ? 'đầu' : 'cuối'} danh sách`, 'bid_step', id) };
    await ctx.db.table(stepsTable).update(step.id, { sort: other.sort } as Partial<DraftOf<StepRow>>, { overwrite: 'idempotent-set' });
    await ctx.db.table(stepsTable).update(other.id, { sort: step.sort } as Partial<DraftOf<StepRow>>, { overwrite: 'idempotent-set' });
    return {
      value: null,
      audit: audit('ĐỔI THỨ TỰ BƯỚC', `Chuyển bước ${q(step.name)} ${direction === 'up' ? 'lên' : 'xuống'} trong ${q(pkg.name)}`, 'bid_step', id),
      inverse: inverse('bidding.steps.move', { id, direction: direction === 'up' ? 'down' : 'up' }, 'Đổi thứ tự bước'),
    };
  },
};

const setLinks: Spec<InputOf<'bidding.steps.setLinks'>, BidStep> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: stepIdSchema, version: versionSchema, links: z.array(linkSchema).max(20) })),
  authorize: WORK,
  async run(ctx, { id, version, links }) {
    const { step, pkg } = await stepAndPackage(ctx, id);
    fresh(step, version);
    const after = await ctx.db.table(stepsTable).update(id, { links } as Partial<DraftOf<StepRow>>, { expectedVersion: version });
    await log(ctx, pkg.id, `Cập nhật tài liệu đính kèm bước "${step.name}" (${links.length})`);
    return {
      value: toStep(after),
      audit: audit('ĐÍNH KÈM BƯỚC GÓI THẦU', `Cập nhật ${links.length} tài liệu của bước ${q(step.name)}`, 'bid_step', id),
      inverse: inverse('bidding.steps.setLinks', { id, version: after.version, links: step.links }, 'Sửa tài liệu đính kèm'),
    };
  },
};

const setSubTasks: Spec<InputOf<'bidding.steps.setSubTasks'>, BidStep> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: stepIdSchema, version: versionSchema, subTasks: z.array(z.object({ id: z.string().min(1).max(60), name: z.string().trim().min(1, 'Nhập nội dung').max(300), done: z.boolean() })).max(50) })),
  authorize: WORK,
  async run(ctx, { id, version, subTasks }) {
    const { step, pkg } = await stepAndPackage(ctx, id);
    fresh(step, version);
    const changedDone = subTasks.some((item) => item.done && !step.subTasks.some((previous) => previous.id === item.id && previous.done));
    if (changedDone && (await stepsOf(ctx, pkg.id)).some((previous) => previous.sort < step.sort && !previous.completed)) {
      throw new CommandError('invalid', 'Hãy hoàn thành các bước trước đó trước.');
    }
    const after = await ctx.db.table(stepsTable).update(id, { subTasks } as Partial<DraftOf<StepRow>>, { expectedVersion: version });
    return {
      value: toStep(after),
      audit: audit('VIỆC NHỎ BƯỚC GÓI THẦU', `Cập nhật việc nhỏ của bước ${q(step.name)}: ${subTasks.filter((s) => s.done).length}/${subTasks.length} xong`, 'bid_step', id),
      inverse: inverse('bidding.steps.setSubTasks', { id, version: after.version, subTasks: step.subTasks }, 'Sửa việc nhỏ'),
    };
  },
};

const setTemplateForm: Spec<InputOf<'bidding.steps.setTemplateForm'>, BidStep> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: stepIdSchema, version: versionSchema, form: templateFormSchema.nullable() })),
  authorize: TEMPLATES,
  async run(ctx, { id, version, form }) {
    const step = await stepOf(ctx, id);
    fresh(step, version);
    const after = await ctx.db.table(stepsTable).update(id, { templateForm: form } as Partial<DraftOf<StepRow>>, { expectedVersion: version });
    return {
      value: toStep(after),
      audit: audit('BIỂU MẪU CÔNG ĐOẠN', `${form ? `Gắn biểu mẫu "${form.name}"` : 'Gỡ biểu mẫu'} cho bước ${q(step.name)}`, 'bid_step', id),
      inverse: inverse('bidding.steps.setTemplateForm', { id, version: after.version, form: step.templateForm }, 'Sửa biểu mẫu'),
    };
  },
};

// ---------- templates, sync and legal library ----------

const saveProcess: Spec<InputOf<'bidding.processes.save'>, ProcessTemplate> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: processIdSchema, version: versionSchema.nullable(), draft: processDraftSchema })),
  authorize: TEMPLATES,
  async run(ctx, { id, version, draft }) {
    const existing = await ctx.db.table(processesTable).get(id);
    if (existing) {
      if (version === null) throw new DbError('conflict');
      fresh(existing, version);
      const after = await ctx.db.table(processesTable).update(id, draft as Partial<DraftOf<ProcessRow>>, { expectedVersion: version });
      const formsChanged = after.steps.some((next, i) => !same(existing.steps[i]?.templateForm ?? null, next.templateForm));
      let syncedPackages = 0;
      if (formsChanged) {
        const activePackages = (await ctx.db.table(packagesTable).list()).filter((pkg) => pkg.processTitle === existing.title && !pkg.archived && !pkg.completed);
        for (const pkg of activePackages) {
          const currentSteps = await stepsOf(ctx, pkg.id);
          let changed = 0;
          for (const step of currentSteps) {
            const matched =
              (step.templateStepUid && after.steps.find((ps) => ps.stepUid === step.templateStepUid)) ||
              after.steps.find((ps) => normStepName(ps.name) === normStepName(step.name)) ||
              after.steps[Math.max(0, Math.round(step.sort / 10) - 1)];
            const template = matched?.templateForm ?? null;
            if (same(step.templateForm, template)) continue;
            await ctx.db.table(stepsTable).update(step.id, { templateForm: template } as Partial<DraftOf<StepRow>>, { expectedVersion: step.version });
            changed += 1;
          }
          if (changed > 0) {
            syncedPackages += 1;
            await log(ctx, pkg.id, `Đồng bộ ${changed} biểu mẫu công đoạn theo quy trình "${after.title}"`);
          }
        }
      }
      const summary = `Lưu quy trình "${after.title}" (${after.steps.length} bước)${syncedPackages ? `; đồng bộ biểu mẫu cho ${syncedPackages} gói đang chạy` : ''}`;
      return { value: toProcess(after), audit: audit('CẬP NHẬT QUY TRÌNH MẪU', summary, 'bid_process', id) };
    }
    const all = await ctx.db.table(processesTable).list();
    const row = await ctx.db.table(processesTable).insert({ ...draft, id, key: `quy_trinh_${id.slice(0, 8)}`, sort: (all.at(-1)?.sort ?? 0) + 10 } as unknown as DraftOf<ProcessRow>);
    return { value: toProcess(row), audit: audit('TẠO QUY TRÌNH MẪU', `Tạo quy trình "${row.title}" (${row.steps.length} bước)`, 'bid_process', id), inverse: inverse('bidding.processes.delete', { id, version: row.version }, 'Tạo quy trình') };
  },
};

const deleteProcess: Spec<InputOf<'bidding.processes.delete'>, null> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: processIdSchema, version: versionSchema })),
  authorize: TEMPLATES,
  async run(ctx, { id, version }) {
    const row = await processOf(ctx, id);
    fresh(row, version);
    await ctx.db.table(processesTable).remove(id, { expectedVersion: version });
    return {
      value: null,
      audit: audit('XÓA QUY TRÌNH MẪU', `Xóa quy trình "${row.title}"; gói thầu đã tạo theo quy trình này giữ nguyên`, 'bid_process', id),
      inverse: inverse(
        'bidding.processes.save',
        {
          id,
          version: null,
          draft: {
            title: row.title,
            steps: row.steps.map((s) => ({ ...s, prevNames: s.prevNames ? [...s.prevNames] : undefined })),
          },
        },
        'Xóa quy trình',
      ),
    };
  },
};

const snapshotStepSchema = z.object({
  id: stepIdSchema,
  sort: z.number().int(),
  name: z.string().max(300),
  deadline: dateSchema('Ngày không hợp lệ'),
  days: z.number().int().min(0).max(365),
  dayType: dayTypeSchema,
  completed: z.boolean(),
  completedByName: z.string().max(200),
  completedAt: z.string().nullable().transform((v) => v as Instant | null),
  links: z.array(linkSchema).max(20),
  subTasks: z.array(z.object({ id: z.string(), name: z.string(), done: z.boolean() })),
  templateForm: templateFormSchema.nullable(),
  templateStepUid: z.string().nullable(),
  isCustom: z.boolean(),
});

const restorePackages: Spec<InputOf<'bidding.processes.restorePackages'>, number> = {
  kind: 'mutation',
  input: asSchema(
    z.object({
      snapshots: z.array(
        z.object({
          packageId: packageIdSchema,
          processTitle: z.string().max(200),
          steps: z.array(snapshotStepSchema),
        }),
      ),
    }),
  ),
  authorize: TEMPLATES,
  async run(ctx, { snapshots }) {
    let restored = 0;
    for (const snap of snapshots) {
      const pkg = await ctx.db.table(packagesTable).get(snap.packageId);
      if (!pkg) continue;
      if (pkg.processTitle !== snap.processTitle) {
        await ctx.db.table(packagesTable).update(pkg.id, { processTitle: snap.processTitle } as Partial<DraftOf<PackageRow>>, { overwrite: 'idempotent-set' });
      }
      await ctx.db.table(stepsTable).removeWhere({ packageId: snap.packageId });
      if (snap.steps.length > 0) {
        await ctx.db.table(stepsTable).insertMany(
          snap.steps.map((s) => ({
            id: s.id,
            packageId: snap.packageId,
            sort: s.sort,
            name: s.name,
            deadline: s.deadline,
            days: s.days,
            dayType: s.dayType,
            completed: s.completed,
            completedByName: s.completedByName,
            completedAt: s.completedAt,
            links: [...s.links],
            subTasks: [...s.subTasks],
            templateForm: s.templateForm,
            templateStepUid: s.templateStepUid,
            isCustom: s.isCustom,
          }) as unknown as DraftOf<StepRow>),
        );
      }
      await log(ctx, pkg.id, 'Hoàn tác đồng bộ quy trình mẫu');
      restored += 1;
    }
    return {
      value: restored,
      audit: audit('HOÀN TÁC ĐỒNG BỘ QUY TRÌNH', `Khôi phục bước trước đồng bộ cho ${restored} gói thầu`, 'bid_process', null),
    };
  },
};

const syncProcess: Spec<InputOf<'bidding.processes.sync'>, SyncProcessResult> = {
  kind: 'mutation',
  input: asSchema(processSyncSchema),
  authorize: TEMPLATES,
  async run(ctx, { processId, packageIds, updateExisting, addMissing, reorderAndRecalc, removeDeleted }) {
    const process = await processOf(ctx, processId);
    const snapshots: PackageSyncSnapshot[] = [];
    let syncedPackages = 0;
    let addedSteps = 0;
    let updatedSteps = 0;
    let removedSteps = 0;

    for (const pkgId of packageIds) {
      const pkg = await packageOf(ctx, pkgId);
      const currentSteps = await stepsOf(ctx, pkg.id);
      snapshots.push({
        packageId: pkg.id,
        processTitle: pkg.processTitle,
        steps: currentSteps.map((s) => ({
          id: s.id,
          sort: s.sort,
          name: s.name,
          deadline: s.deadline,
          days: s.days,
          dayType: s.dayType,
          completed: s.completed,
          completedByName: s.completedByName,
          completedAt: s.completedAt,
          links: s.links,
          subTasks: s.subTasks,
          templateForm: s.templateForm,
          templateStepUid: s.templateStepUid,
          isCustom: s.isCustom,
        })),
      });

      const claimed = new Set<StepId>();
      interface WorkingStep {
        id: StepId;
        sort: number;
        orderRank: number;
        name: string;
        deadline: IsoDate;
        days: number;
        dayType: DayType;
        completed: boolean;
        templateForm: TemplateForm | null;
        templateStepUid: string | null;
        isCustom: boolean;
        existing?: StepRow;
        isNew?: boolean;
      }

      const working: WorkingStep[] = [];
      let pkgUpdated = 0;
      let pkgAdded = 0;
      let pkgRemoved = 0;

      const findMatch = (procStep: (typeof process.steps)[number]): StepRow | undefined => {
        if (procStep.stepUid) {
          const byUid = currentSteps.find((s) => !claimed.has(s.id) && s.templateStepUid === procStep.stepUid);
          if (byUid) return byUid;
        }
        const targetNorm = normStepName(procStep.name);
        const byName = currentSteps.find((s) => !claimed.has(s.id) && normStepName(s.name) === targetNorm);
        if (byName) return byName;
        if (procStep.prevNames && procStep.prevNames.length > 0) {
          const prevSet = new Set(procStep.prevNames.map(normStepName));
          return currentSteps.find((s) => !claimed.has(s.id) && prevSet.has(normStepName(s.name)));
        }
        return undefined;
      };

      const initialDeadlines = scheduleSteps(ctx.calendar, pkg.startDate, process.steps);

      process.steps.forEach((procStep, idx) => {
        const matched = findMatch(procStep);
        if (matched) {
          claimed.add(matched.id);
          const nextName = updateExisting ? procStep.name : matched.name;
          const nextDays = updateExisting ? procStep.days : matched.days;
          const nextDayType = updateExisting ? procStep.dayType : matched.dayType;
          const nextForm = updateExisting ? procStep.templateForm : matched.templateForm;
          const nextUid = procStep.stepUid ?? matched.templateStepUid ?? null;
          working.push({
            id: matched.id,
            sort: matched.sort,
            orderRank: idx,
            name: nextName,
            deadline: matched.deadline,
            days: nextDays,
            dayType: nextDayType,
            completed: matched.completed,
            templateForm: nextForm,
            templateStepUid: nextUid,
            isCustom: matched.isCustom,
            existing: matched,
          });
        } else if (addMissing) {
          working.push({
            id: newId<'BidStep'>() as StepId,
            sort: (idx + 1) * 10,
            orderRank: idx,
            name: procStep.name,
            deadline: initialDeadlines[idx] ?? pkg.startDate,
            days: procStep.days,
            dayType: procStep.dayType,
            completed: false,
            templateForm: procStep.templateForm,
            templateStepUid: procStep.stepUid ?? null,
            isCustom: false,
            isNew: true,
          });
        }
      });

      const survivors: WorkingStep[] = [];
      let extraIdx = 0;
      for (const s of currentSteps) {
        if (claimed.has(s.id)) continue;
        if (removeDeleted && !s.isCustom && !s.completed) {
          await ctx.db.table(stepsTable).remove(s.id, { expectedVersion: s.version });
          pkgRemoved += 1;
          continue;
        }
        survivors.push({
          id: s.id,
          sort: s.sort,
          orderRank: 10_000 + extraIdx++,
          name: s.name,
          deadline: s.deadline,
          days: s.days,
          dayType: s.dayType,
          completed: s.completed,
          templateForm: s.templateForm,
          templateStepUid: s.templateStepUid,
          isCustom: s.isCustom,
          existing: s,
        });
      }

      const combined = [...working, ...survivors];
      if (reorderAndRecalc) {
        combined.sort((a, b) => a.orderRank - b.orderRank || a.sort - b.sort);
        combined.forEach((item, i) => {
          item.sort = (i + 1) * 10;
        });
        const recalc = scheduleSteps(ctx.calendar, pkg.startDate, combined);
        combined.forEach((item, i) => {
          if (!item.completed && recalc[i]) item.deadline = recalc[i]!;
        });
      } else {
        combined.sort((a, b) => a.sort - b.sort || a.orderRank - b.orderRank);
      }

      for (const item of combined) {
        if (item.isNew) {
          await ctx.db.table(stepsTable).insert({
            id: item.id,
            packageId: pkg.id,
            sort: item.sort,
            name: item.name,
            deadline: item.deadline,
            days: item.days,
            dayType: item.dayType,
            completed: false,
            completedByName: '',
            completedAt: null,
            links: [],
            subTasks: [],
            templateForm: item.templateForm,
            templateStepUid: item.templateStepUid,
            isCustom: false,
          } as unknown as DraftOf<StepRow>);
          pkgAdded += 1;
        } else if (item.existing) {
          const ex = item.existing;
          const patch: Partial<DraftOf<StepRow>> = {};
          if (item.sort !== ex.sort) patch.sort = item.sort;
          if (item.name !== ex.name) patch.name = item.name;
          if (item.deadline !== ex.deadline) patch.deadline = item.deadline;
          if (item.days !== ex.days) patch.days = item.days;
          if (item.dayType !== ex.dayType) patch.dayType = item.dayType;
          if (!same(item.templateForm, ex.templateForm)) patch.templateForm = item.templateForm;
          if (item.templateStepUid !== ex.templateStepUid) patch.templateStepUid = item.templateStepUid;
          if (Object.keys(patch).length > 0) {
            await ctx.db.table(stepsTable).update(ex.id, patch, { expectedVersion: ex.version });
            pkgUpdated += 1;
          }
        }
      }

      if (pkg.processTitle !== process.title) {
        await ctx.db.table(packagesTable).update(pkg.id, { processTitle: process.title } as Partial<DraftOf<PackageRow>>, { expectedVersion: pkg.version });
      }

      if (pkgAdded > 0 || pkgUpdated > 0 || pkgRemoved > 0) {
        syncedPackages += 1;
        addedSteps += pkgAdded;
        updatedSteps += pkgUpdated;
        removedSteps += pkgRemoved;
        await log(ctx, pkg.id, `Đồng bộ quy trình "${process.title}": cập nhật ${pkgUpdated}, thêm ${pkgAdded}, gỡ ${pkgRemoved} bước`);
      }
    }

    return {
      value: { syncedPackages, addedSteps, updatedSteps, removedSteps },
      audit: audit(
        'ĐỒNG BỘ QUY TRÌNH MẪU',
        `Đồng bộ "${process.title}" sang ${packageIds.length} gói (thay đổi ${syncedPackages} gói: +${addedSteps}/~${updatedSteps}/-${removedSteps} bước)`,
        'bid_process',
        processId,
      ),
      inverse: inverse('bidding.processes.restorePackages', { snapshots }, `Hoàn tác đồng bộ "${process.title}"`),
    };
  },
};

const saveLegal: Spec<InputOf<'bidding.legal.save'>, LegalDoc> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: legalDocIdSchema, version: versionSchema.nullable(), draft: legalDocDraftSchema })),
  authorize: TEMPLATES,
  async run(ctx, { id, version, draft }) {
    const all = await ctx.db.table(legalDocsTable).list();
    const twin = all.find((d) => d.number.toLowerCase() === draft.number.toLowerCase() && d.id !== id);
    if (twin) throw new CommandError('conflict', `Đã có văn bản số ${twin.number}.`);
    const existing = all.find((d) => d.id === id);
    if (existing) {
      if (version === null) throw new DbError('conflict');
      fresh(existing, version);
      const after = await ctx.db.table(legalDocsTable).update(id, draft as Partial<DraftOf<LegalDocRow>>, { expectedVersion: version });
      return { value: toLegalDoc(after), audit: audit('CẬP NHẬT VĂN BẢN PHÁP LÝ', `Sửa văn bản ${after.number}`, 'bid_legal_doc', id) };
    }
    const row = await ctx.db.table(legalDocsTable).insert({ ...draft, id, sort: (all.at(-1)?.sort ?? 0) + 10 } as unknown as DraftOf<LegalDocRow>);
    return { value: toLegalDoc(row), audit: audit('THÊM VĂN BẢN PHÁP LÝ', `Thêm văn bản ${row.number}: ${row.title}`, 'bid_legal_doc', id), inverse: inverse('bidding.legal.delete', { id, version: row.version }, 'Thêm văn bản') };
  },
};

const deleteLegal: Spec<InputOf<'bidding.legal.delete'>, null> = {
  kind: 'mutation',
  input: asSchema(z.object({ id: legalDocIdSchema, version: versionSchema })),
  authorize: TEMPLATES,
  async run(ctx, { id, version }) {
    const row = await legalOf(ctx, id);
    fresh(row, version);
    await ctx.db.table(legalDocsTable).remove(id, { expectedVersion: version });
    return {
      value: null,
      audit: audit('XÓA VĂN BẢN PHÁP LÝ', `Xóa văn bản ${row.number}`, 'bid_legal_doc', id),
      inverse: inverse('bidding.legal.save', { id, version: null, draft: { category: row.category, number: row.number, title: row.title, links: [...row.links] } }, 'Xóa văn bản'),
    };
  },
};

export const commands = defineCommands('bidding', {
  'missions.create': createMission,
  'missions.update': updateMission,
  'missions.setCompleted': setMissionCompleted,
  'missions.delete': deleteMission,
  'packages.create': createPackage,
  'packages.update': updatePackage,
  'packages.setNote': setNote,
  'packages.setCompleted': setCompleted,
  'packages.setArchived': setArchived,
  'packages.delete': deletePackage,
  'packages.activity': activity,
  'steps.setCompleted': setStepCompleted,
  'steps.update': updateStep,
  'steps.add': addStep,
  'steps.delete': deleteStep,
  'steps.move': moveStep,
  'steps.setLinks': setLinks,
  'steps.setSubTasks': setSubTasks,
  'steps.setTemplateForm': setTemplateForm,
  'processes.save': saveProcess,
  'processes.delete': deleteProcess,
  'processes.sync': syncProcess,
  'processes.restorePackages': restorePackages,
  'legal.save': saveLegal,
  'legal.delete': deleteLegal,
});
