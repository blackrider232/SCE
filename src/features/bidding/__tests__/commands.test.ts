import { describe, expect, it } from 'vitest';
import type { IsoDate, SafeUrl, UserId, Vnd } from '@/core/brand';
import { admin, colleague, deptLead, harness, ids, leader, outsider, staff } from './harness';

const PDF_SAMPLE = { name: 'Ban_scan.pdf', url: '/api/storage/files/dauthau/ban-scan.pdf' as SafeUrl };

describe('bidding.missions', () => {
  it('users create own missions; supervisors (dept_leader/leader) are read-only while admin manages all', async () => {
    const h = await harness();
    const m = await h.mission(staff);
    expect(m).toMatchObject({ ownerUserId: staff.profile.id, ownerName: staff.profile.fullname, department: staff.profile.department, completed: false });
    expect(await h.run(colleague, 'bidding.missions.update', { id: m.id, version: m.version, draft: { name: 'X', deadline: m.deadline } })).toMatchObject({ ok: false, kind: 'forbidden' });
    expect(await h.run(outsider, 'bidding.missions.setCompleted', { id: m.id, version: m.version, completed: true })).toMatchObject({ ok: false, kind: 'forbidden' });
    expect(await h.run(deptLead, 'bidding.missions.setCompleted', { id: m.id, version: m.version, completed: true })).toMatchObject({ ok: false, kind: 'forbidden' });
    expect(await h.run(leader, 'bidding.missions.setCompleted', { id: m.id, version: m.version, completed: true })).toMatchObject({ ok: false, kind: 'forbidden' });
    const done = await h.ok(admin, 'bidding.missions.setCompleted', { id: m.id, version: m.version, completed: true });
    expect(done.value.completed).toBe(true);
  });

  it('deleting a mission removes its packages and steps', async () => {
    const h = await harness();
    const m = await h.mission();
    await h.pkg(m.id);
    await h.pkg(m.id);
    const r = await h.ok(staff, 'bidding.missions.delete', { id: m.id, version: m.version });
    expect(r.value).toEqual({ packages: 2 });
    expect(await h.data()).toMatchObject({ missions: [], packages: [], steps: [] });
  });
});

describe('bidding.packages', () => {
  it('creates the 12 V2 steps of chi_dinh_thau with working-day & calendar-day deadlines and bidding metadata', async () => {
    const h = await harness();
    const p = await h.pkg((await h.mission()).id); // chỉ định thầu, from Friday 06/11/2026
    expect(p).toMatchObject({
      processTitle: h.processOf('chi_dinh_thau').title,
      biddingMethod: 'Chỉ định thầu rút gọn',
      contractType: 'Trọn gói',
      ownerUserId: staff.profile.id,
    });
    const steps = await h.stepsOf(p.id);
    expect(steps).toHaveLength(12);
    expect(steps.map((s) => s.deadline)).toEqual([
      '2026-11-06', '2026-11-09', '2026-11-09', '2026-11-10', '2026-11-10', '2026-11-10',
      '2026-11-10', '2026-11-11', '2026-11-11', '2026-11-12', '2026-11-12', '2026-11-13',
    ]);
    expect((await h.activity(p.id))[0]!.text).toContain('Khởi tạo theo quy trình');
    expect(h.audits().at(-1)!.action).toBe('TẠO GÓI THẦU');
  });

  it('a chuyên viên cannot put someone else in charge; only admin assigns packages to officers', async () => {
    const h = await harness();
    const m = await h.mission(admin);
    expect(await h.run(staff, 'bidding.packages.create', {
      id: ids.pkg(),
      missionId: m.id,
      draft: { name: 'X', processId: h.processOf('rong_rai').id, startDate: '2026-11-06' as IsoDate, ownerUserId: colleague.profile.id as UserId },
    })).toMatchObject({ ok: false });
    expect(await h.run(deptLead, 'bidding.packages.create', {
      id: ids.pkg(),
      missionId: m.id,
      draft: { name: 'X', processId: h.processOf('rong_rai').id, startDate: '2026-11-06' as IsoDate, ownerUserId: colleague.profile.id as UserId },
    })).toMatchObject({ ok: false, kind: 'forbidden' });

    const p = await h.pkg(m.id, admin, { ownerUserId: colleague.profile.id as UserId });
    expect(p).toMatchObject({ ownerUserId: colleague.profile.id, ownerName: colleague.profile.fullname });
  });

  it('a new start date reschedules every step; an unchanged save is a no-op that still audits', async () => {
    const h = await harness();
    const p = await h.pkg((await h.mission()).id);
    const same = await h.ok(staff, 'bidding.packages.update', { id: p.id, version: p.version, patch: { name: p.name } });
    expect(same.value.version).toBe(p.version);
    expect(h.audits().at(-1)!.summary).toContain('không có thay đổi');
    const r = await h.ok(staff, 'bidding.packages.update', { id: p.id, version: p.version, patch: { startDate: '2026-11-16' as IsoDate, budget: 500_000_000 as Vnd, winningBid: 450_000_000 as Vnd } });
    expect(r.value).toMatchObject({ startDate: '2026-11-16', budget: 500_000_000, winningBid: 450_000_000 });
    expect((await h.stepsOf(p.id)).map((s) => s.deadline).at(1)).toBe('2026-11-17');
    expect((await h.activity(p.id))[0]!.text).toContain('lịch các bước tính lại');
  });

  it('scopes visibility cleanly: department supervisor views own department, leader views all, admin edits/archives', async () => {
    const h = await harness();
    const m = await h.mission(staff);
    const p = await h.pkg(m.id);
    expect((await h.data(colleague)).packages).toHaveLength(0);
    expect((await h.data(deptLead)).packages).toHaveLength(1);
    expect((await h.data(outsider))).toMatchObject({ missions: [], packages: [], steps: [] });
    expect((await h.data(leader)).packages).toHaveLength(1);
    expect(await h.activity(p.id, outsider)).toEqual([]);

    expect(await h.run(colleague, 'bidding.packages.setNote', { id: p.id, version: p.version, note: 'x' })).toMatchObject({ ok: false, kind: 'forbidden' });
    expect(await h.run(deptLead, 'bidding.packages.setNote', { id: p.id, version: p.version, note: 'x' })).toMatchObject({ ok: false, kind: 'forbidden' });
    const arch = await h.ok(admin, 'bidding.packages.setArchived', { id: p.id, version: p.version, archived: true });
    expect(arch.value).toMatchObject({ archived: true, archivedAt: expect.any(String) });
    await h.undo(admin, arch.inverse);
    expect((await h.data()).packages[0]).toMatchObject({ archived: false, archivedAt: null });
  });
});

describe('bidding.steps', () => {
  it('enforces PDF scan upload when completing a step that has a templateForm, and supports atomic pdfLink + undo', async () => {
    const h = await harness();
    const p = await h.pkg((await h.mission()).id);
    const [first] = await h.stepsOf(p.id);
    expect(first!.templateForm).not.toBeNull();
    // Completing without a PDF must fail with invalid
    const denied = await h.run(staff, 'bidding.steps.setCompleted', { id: first!.id, version: first!.version, completed: true });
    expect(denied).toMatchObject({ ok: false, kind: 'invalid' });

    // Completing with an atomic pdfLink succeeds and attaches the PDF link
    const r = await h.ok(staff, 'bidding.steps.setCompleted', { id: first!.id, version: first!.version, completed: true, pdfLink: PDF_SAMPLE });
    expect(r.value).toMatchObject({ completed: true, completedByName: staff.profile.fullname, links: [PDF_SAMPLE] });
    await h.undo(staff, r.inverse);
    expect((await h.stepsOf(p.id))[0]).toMatchObject({ completed: false, completedByName: '', completedAt: null });
  });

  it('moving a deadline shifts open subsequent steps by their own norms and enforces ordering', async () => {
    const h = await harness();
    const customProc = (await h.ok(admin, 'bidding.processes.save', {
      id: ids.process(),
      version: null,
      draft: {
        title: 'Quy trình không biểu mẫu',
        steps: [
          { name: 'Bước 1', days: 1, dayType: 'workday', templateForm: null },
          { name: 'Bước 2', days: 1, dayType: 'workday', templateForm: null },
          { name: 'Bước 3', days: 1, dayType: 'workday', templateForm: null },
        ],
      },
    })).value;
    const p = await h.pkg((await h.mission()).id, staff, { processId: customProc.id });
    const steps = await h.stepsOf(p.id);
    // Out-of-order completion is refused
    expect(await h.run(staff, 'bidding.steps.setCompleted', { id: steps[2]!.id, version: steps[2]!.version, completed: true })).toMatchObject({ ok: false, kind: 'invalid' });

    const s0 = await h.ok(staff, 'bidding.steps.setCompleted', { id: steps[0]!.id, version: steps[0]!.version, completed: true });
    expect(s0.value.completed).toBe(true);
    await h.ok(staff, 'bidding.steps.update', { id: steps[1]!.id, version: steps[1]!.version, name: 'Bước 2 mới', deadline: '2026-11-20' as IsoDate });
    const after = await h.stepsOf(p.id);
    expect(after.map((s) => s.deadline)).toEqual(['2026-11-09', '2026-11-20', '2026-11-23']);
  });

  it('adds an extra step at the end marked custom, reorders, attaches NAS/URL links and sub-tasks', async () => {
    const h = await harness();
    const p = await h.pkg((await h.mission()).id);
    const added = (await h.ok(staff, 'bidding.steps.add', { id: ids.step(), packageId: p.id })).value;
    expect(added).toMatchObject({ name: 'Công việc phát sinh', isCustom: true, deadline: '2026-11-14', days: 1, dayType: 'calendar' });
    await h.ok(staff, 'bidding.steps.move', { id: added.id, direction: 'up' });
    expect((await h.stepsOf(p.id)).at(-2)!.id).toBe(added.id);
    const edge = await h.ok(staff, 'bidding.steps.move', { id: (await h.stepsOf(p.id))[0]!.id, direction: 'up' });
    expect(edge.inverse).toBeUndefined();
    const fresh = (await h.stepsOf(p.id)).find((s) => s.id === added.id)!;
    expect(await h.run(staff, 'bidding.steps.setLinks', { id: added.id, version: fresh.version, links: [{ name: 'x', url: 'javascript:alert(1)' as SafeUrl }] })).toMatchObject({ ok: false, kind: 'invalid' });
    const linked = await h.ok(staff, 'bidding.steps.setLinks', { id: added.id, version: fresh.version, links: [PDF_SAMPLE] });
    const sub = await h.ok(staff, 'bidding.steps.setSubTasks', { id: added.id, version: linked.value.version, subTasks: [{ id: 's1', name: 'Xin chữ ký', done: false }, { id: 's2', name: 'Đóng dấu', done: false }] });
    expect(h.audits().at(-1)!.summary).toContain('0/2 xong');
    await h.ok(staff, 'bidding.steps.delete', { id: added.id, version: sub.value.version });
    expect(await h.stepsOf(p.id)).toHaveLength(12);
  });

  it('only template administrators set a step form', async () => {
    const h = await harness();
    const p = await h.pkg((await h.mission()).id);
    const [s] = await h.stepsOf(p.id);
    const form = { name: 'Mẫu tờ trình.docx', url: './bieu_mau_goc/01/BM01A.docx' as SafeUrl };
    expect(await h.run(staff, 'bidding.steps.setTemplateForm', { id: s!.id, version: s!.version, form })).toMatchObject({ ok: false, kind: 'forbidden' });
    expect((await h.ok(admin, 'bidding.steps.setTemplateForm', { id: s!.id, version: s!.version, form })).value.templateForm).toEqual(form);
  });
});

describe('bidding templates, sync and legal library', () => {
  it('syncs updated process templates into running packages using 3-tier matching and supports undo', async () => {
    const h = await harness();
    const proc = (await h.ok(admin, 'bidding.processes.save', {
      id: ids.process(),
      version: null,
      draft: {
        title: 'Quy trình đồng bộ',
        steps: [
          { name: 'Bước A', days: 1, dayType: 'workday', templateForm: null, stepUid: 'uid-a' },
          { name: 'Bước B', days: 2, dayType: 'workday', templateForm: null, stepUid: 'uid-b' },
        ],
      },
    })).value;
    const p = await h.pkg((await h.mission()).id, staff, { processId: proc.id });
    await h.ok(staff, 'bidding.steps.setCompleted', { id: (await h.stepsOf(p.id))[0]!.id, version: 1 as never, completed: true });
    await h.ok(staff, 'bidding.steps.add', { id: ids.step(), packageId: p.id });

    // Admin renames Bước A -> Bước A v2 (by uid), keeps Bước B, adds Bước C
    const saved = (await h.ok(admin, 'bidding.processes.save', {
      id: proc.id,
      version: proc.version,
      draft: {
        title: 'Quy trình đồng bộ',
        steps: [
          { name: 'Bước A v2', days: 1, dayType: 'workday', templateForm: null, stepUid: 'uid-a' },
          { name: 'Bước B', days: 2, dayType: 'workday', templateForm: null, stepUid: 'uid-b' },
          { name: 'Bước C', days: 1, dayType: 'workday', templateForm: null, stepUid: 'uid-c' },
        ],
      },
    })).value;

    const synced = await h.ok(admin, 'bidding.processes.sync', {
      processId: saved.id,
      packageIds: [p.id],
      updateExisting: true,
      addMissing: true,
      reorderAndRecalc: true,
      removeDeleted: false,
    });
    expect(synced.value).toMatchObject({ syncedPackages: 1, addedSteps: 1 });
    const nextSteps = await h.stepsOf(p.id);
    expect(nextSteps).toHaveLength(4); // Bước A v2 (done), Bước B, Bước C, + custom step
    expect(nextSteps[0]).toMatchObject({ name: 'Bước A v2', completed: true });
    expect(nextSteps[2]).toMatchObject({ name: 'Bước C', completed: false });
    expect(nextSteps[3]).toMatchObject({ name: 'Công việc phát sinh', isCustom: true });

    await h.undo(admin, synced.inverse);
    const rolledBack = await h.stepsOf(p.id);
    expect(rolledBack).toHaveLength(3);
    expect(rolledBack[0]!.name).toBe('Bước A');
  });

  it('administrators create, edit and delete a process; running packages keep their steps', async () => {
    const h = await harness();
    const draft = { title: 'Chào hàng cạnh tranh', steps: [{ name: 'Lập hồ sơ', days: 2, dayType: 'workday' as const, templateForm: null }] };
    expect(await h.run(deptLead, 'bidding.processes.save', { id: ids.process(), version: null, draft })).toMatchObject({ ok: false, kind: 'forbidden' });
    const created = (await h.ok(admin, 'bidding.processes.save', { id: ids.process(), version: null, draft })).value;
    const p = await h.pkg((await h.mission()).id, staff, { processId: created.id });
    const del = await h.ok(admin, 'bidding.processes.delete', { id: created.id, version: created.version });
    expect(await h.stepsOf(p.id)).toHaveLength(1);
    await h.undo(admin, del.inverse);
    expect((await h.data()).processes.map((x) => x.title)).toContain('Chào hàng cạnh tranh');
  });

  it('keeps legal document numbers unique', async () => {
    const h = await harness();
    const draft = { category: 'chung' as const, number: '22/2023/QH15', title: 'Luật Đấu thầu', links: [] };
    await h.ok(admin, 'bidding.legal.save', { id: ids.legal(), version: null, draft });
    expect(await h.run(admin, 'bidding.legal.save', { id: ids.legal(), version: null, draft: { ...draft, title: 'Trùng' } })).toMatchObject({ ok: false, kind: 'conflict' });
    expect(await h.run(staff, 'bidding.legal.save', { id: ids.legal(), version: null, draft: { ...draft, number: '1/2024' } })).toMatchObject({ ok: false, kind: 'forbidden' });
  });
});
