// A chuyên viên works on an event only through the steps assigned to their account (grant `assigned`): no assigned
// step and not the creator means the event does not exist for them; inside a visible event they tick off their own
// steps only. Trưởng phòng, lãnh đạo and admin keep department and all access.

import { describe, expect, it } from 'vitest';
import { newId, type EventId, type IsoDate, type Version } from '@/core/brand';
import type { Actor } from '@/core/auth';
import type { CommandId, CommandResult, InputOf, OutputOf } from '@/core/commands';
import { commandLookup, runCommand } from '@/core/commands/pipeline';
import { memoryDb } from '@/core/db';
import { can } from '@/core/permissions';
import { testActor, PTDN, XTDT } from '@/core/testing/actors';
import { commands as guestCommands } from '@/features/guests/server';
import { commands as venueCommands } from '@/features/venue/server';
import { CHAIR_DEPARTMENTS } from '../domain/schemas';
import { commands } from '../server/commands';
import { homeDigest } from '../server/home-digest';
import { listEventPlans, listEvents, readEventPlan } from '../server/reads';
import { screenData } from '../server/screen-data';
import { harness } from './harness';

const xtdtLeader = testActor('dept_leader', XTDT);
const vien = testActor('user', XTDT);
const other = testActor('user', XTDT);
const ptdnUser = testActor('user', PTDN);
const admin = testActor('admin', null);
const lanhDao = testActor('leader', null);
const SOON = '2026-11-10' as IsoDate;

async function setup() {
  const h = harness([xtdtLeader, vien, other, ptdnUser]);
  // Led by XTĐT and, like every imported legacy event, supported by every other chairing department.
  const legacyShape = await h.createEvent(xtdtLeader, { name: 'HN có bước giao', eventDate: SOON, supportingDepartments: CHAIR_DEPARTMENTS.filter((d) => d !== XTDT) });
  const second = await h.createEvent(xtdtLeader, { name: 'HN không giao ai', eventDate: SOON });
  const [mine, notMine] = (await h.plan(xtdtLeader, legacyShape))!.groups.find((g) => g.steps.length >= 2)!.steps;
  return { h, legacyShape, second, mine: mine!, notMine: notMine! };
}

async function assign(h: ReturnType<typeof harness>, eventId: EventId, stepId: string, to: Actor | null) {
  const step = (await h.plan(admin, eventId))!.groups.flatMap((g) => g.steps).find((s) => s.id === stepId)!;
  return h.run(xtdtLeader, 'progress.updateStep', { eventId, stepId: step.id, version: step.version, patch: { assigneeUserId: to?.profile.id ?? null } });
}

describe('a chuyên viên with no assigned step', () => {
  it('sees no event, on the events screen or on the home screen', async () => {
    const { h } = await setup();
    expect(await listEvents(h.ctx(vien))).toEqual([]);
    const digest = await homeDigest(h.ctx(vien));
    expect(digest.upcoming).toEqual([]);
    expect(digest.tasks).toEqual([]);
  });

  it('cannot tick a step off, neither through the command nor past the emulated RLS', async () => {
    const { h, legacyShape, mine } = await setup();
    expect((await h.run(vien, 'progress.setStepDone', { eventId: legacyShape, stepId: mine.id, done: true })).ok).toBe(false);
    expect(await h.runWithoutRls(vien, 'progress.setStepDone', { eventId: legacyShape, stepId: mine.id, done: true })).toMatchObject({ ok: false, kind: 'forbidden' });
    expect((await h.plan(admin, legacyShape))!.groups.find((g) => g.steps.length >= 2)!.steps[0]!.completedAt).toBeNull();
  });

  it('cannot write guests or seating on the event', async () => {
    const { h, legacyShape } = await setup();
    const lookup = commandLookup({ progress: { commands }, guests: { commands: guestCommands }, venue: { commands: venueCommands } });
    const as = <K extends CommandId>(actor: Actor, id: K, input: InputOf<K>, rls = true) =>
      runCommand({ ...h.ctx(actor), ...(rls ? {} : { db: memoryDb(h.seed, admin) }) }, lookup, id, input) as Promise<CommandResult<OutputOf<K>>>;
    const guest = { eventId: legacyShape, id: newId<'Guest'>(), version: 1 as Version };
    // Through RLS the event does not exist for them; past it, the command's own authorize refuses.
    for (const [rls, kind] of [[true, 'not_found'], [false, 'forbidden']] as const) {
      expect(await as(vien, 'guests.delete', guest, rls)).toMatchObject({ ok: false, kind });
      expect(await as(ptdnUser, 'guests.delete', guest, rls)).toMatchObject({ ok: false, kind });
      expect(await as(vien, 'venue.clearSeats', { eventId: legacyShape }, rls)).toMatchObject({ ok: false, kind });
    }
  });
});

describe('a chuyên viên assigned to one step', () => {
  it('is named on the step by account, and the step keeps the display name', async () => {
    const { h, legacyShape, mine } = await setup();
    expect((await assign(h, legacyShape, mine.id, vien)).ok).toBe(true);
    const step = (await h.plan(admin, legacyShape))!.groups.find((g) => g.steps.length >= 2)!.steps[0]!;
    expect(step).toMatchObject({ assigneeUserId: vien.profile.id, assignee: vien.profile.fullname });
  });

  it('sees that event only, and the home screen lists only their step', async () => {
    const { h, legacyShape, mine } = await setup();
    await assign(h, legacyShape, mine.id, vien);
    expect((await listEvents(h.ctx(vien))).map((e) => e.name)).toEqual(['HN có bước giao']);
    const digest = await homeDigest(h.ctx(vien));
    expect(digest.tasks.map((t) => [t.stepId, t.canComplete])).toEqual([[mine.id, true]]);
    expect(await listEvents(h.ctx(other))).toEqual([]);
  });

  it('ticks off their own step and is refused on another step of the same event', async () => {
    const { h, legacyShape, mine, notMine } = await setup();
    await assign(h, legacyShape, mine.id, vien);
    expect(await h.run(vien, 'progress.setStepDone', { eventId: legacyShape, stepId: mine.id, done: true })).toMatchObject({ ok: true, value: { completedBy: vien.profile.fullname } });
    expect(await h.run(vien, 'progress.setStepDone', { eventId: legacyShape, stepId: notMine.id, done: true })).toMatchObject({ ok: false, kind: 'forbidden' });
    expect((await h.plan(admin, legacyShape))!.groups.find((g) => g.steps.length >= 2)!.steps[1]!.completedAt).toBeNull();
  });

  it('cannot reassign a step, to themselves included', async () => {
    const { h, legacyShape, mine, notMine } = await setup();
    await assign(h, legacyShape, mine.id, vien);
    const plan = (await readEventPlan(h.ctx(vien), legacyShape))!;
    const [a, b] = plan.groups.find((g) => g.steps.length >= 2)!.steps;
    for (const [step, to] of [[a!, other], [b!, vien]] as const) {
      const r = await h.run(vien, 'progress.updateStep', { eventId: legacyShape, stepId: step.id, version: step.version, patch: { assigneeUserId: to.profile.id } });
      expect(r).toMatchObject({ ok: false, kind: 'forbidden' });
    }
    expect((await h.plan(admin, legacyShape))!.groups.find((g) => g.steps.length >= 2)!.steps.map((s) => s.assigneeUserId).slice(0, 2)).toEqual([vien.profile.id, null]);
    expect(notMine.id).toBe(b!.id);
  });
});

describe('everyone else', () => {
  it('a trưởng phòng keeps seeing and completing every step of the department', async () => {
    const { h, legacyShape, notMine } = await setup();
    expect((await listEvents(h.ctx(xtdtLeader))).map((e) => e.name).sort()).toEqual(['HN có bước giao', 'HN không giao ai']);
    expect((await h.run(xtdtLeader, 'progress.setStepDone', { eventId: legacyShape, stepId: notMine.id, done: true })).ok).toBe(true);
    expect((await homeDigest(h.ctx(xtdtLeader))).tasks.every((t) => t.canComplete)).toBe(true);
  });

  it('the chuyên viên who creates an event sees it at once', async () => {
    const h = harness([vien]);
    const id = await h.createEvent(vien, { name: 'HN tự tạo' });
    expect((await listEvents(h.ctx(vien))).map((e) => e.id)).toEqual([id]);
    expect(await listEvents(h.ctx(other))).toEqual([]);
  });
});

describe('choosing the account of a step', () => {
  const firstStep = async (h: ReturnType<typeof harness>, eventId: EventId, actor: Actor) => (await h.plan(actor, eventId))!.groups.find((g) => g.steps.length > 0)!.steps[0]!;
  const officersOf = async (h: ReturnType<typeof harness>, actor: Actor) => (await screenData(h.ctx(actor), await listEventPlans(h.ctx(actor)), [])).officers.map((o) => o.id);
  const supported = (h: ReturnType<typeof harness>) => h.createEvent(xtdtLeader, { name: 'HN phối hợp', eventDate: SOON, supportingDepartments: [PTDN] });

  it('a lãnh đạo sees the accounts of the event and assigns one', async () => {
    const h = harness([xtdtLeader, vien, ptdnUser, lanhDao]);
    const eventId = await supported(h);
    expect(await officersOf(h, lanhDao)).toEqual(expect.arrayContaining([vien.profile.id, ptdnUser.profile.id]));
    const step = await firstStep(h, eventId, lanhDao);
    await h.ok(lanhDao, 'progress.updateStep', { eventId, stepId: step.id, version: step.version, patch: { assigneeUserId: vien.profile.id } });
    expect((await firstStep(h, eventId, lanhDao)).assigneeUserId).toBe(vien.profile.id);
  });

  it('a trưởng phòng assigns an account of a supporting department, and undoes deleting that step', async () => {
    const h = harness([xtdtLeader, vien, ptdnUser]);
    const eventId = await supported(h);
    const step = await firstStep(h, eventId, xtdtLeader);
    await h.ok(xtdtLeader, 'progress.updateStep', { eventId, stepId: step.id, version: step.version, patch: { assigneeUserId: ptdnUser.profile.id } });
    const assigned = await firstStep(h, eventId, xtdtLeader);
    const deleted = await h.ok(xtdtLeader, 'progress.deleteStep', { eventId, stepId: assigned.id, version: assigned.version });
    expect((await h.undo(xtdtLeader, deleted.inverse)).ok).toBe(true);
    expect((await firstStep(h, eventId, xtdtLeader)).assigneeUserId).toBe(ptdnUser.profile.id);
  });

  it('refuses an account outside the departments of the event', async () => {
    const h = harness([xtdtLeader, ptdnUser, lanhDao]);
    const eventId = await h.createEvent(xtdtLeader, { name: 'HN riêng', eventDate: SOON });
    const step = await firstStep(h, eventId, lanhDao);
    const refused = await h.run(lanhDao, 'progress.updateStep', { eventId, stepId: step.id, version: step.version, patch: { assigneeUserId: ptdnUser.profile.id } });
    expect(refused).toMatchObject({ ok: false, kind: 'invalid' });
  });

  it('offers a chuyên viên no accounts, and a trưởng phòng no way into the accounts page', async () => {
    const h = harness([xtdtLeader, vien]);
    const eventId = await h.createEvent(xtdtLeader, { name: 'HN', eventDate: SOON });
    const step = await firstStep(h, eventId, xtdtLeader);
    await h.ok(xtdtLeader, 'progress.updateStep', { eventId, stepId: step.id, version: step.version, patch: { assigneeUserId: vien.profile.id } });
    expect(await officersOf(h, vien)).toEqual([]);
    expect(await officersOf(h, xtdtLeader)).toContain(vien.profile.id);
    expect(can(xtdtLeader, 'core.users.read')).toBe(false);
  });
});
