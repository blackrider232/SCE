// SCE_DEV_MEMORY=1 & Demo SPA fixture: the standard V2 processes and legal documents, and a realistic sample mission
// with a package running late, one in progress, and one linked to the sample Investment Forum event.

import type { EventId, IsoDate, SafeUrl, UserId, Vnd } from '@/core/brand';
import { addCalendarDays, buildWorkCalendar, todayVN } from '@/core/dates';
import type { DevSeed } from '@/core/dev/runtime';
import type { DraftOf } from '@/core/db';
import type { LegalDocId, MissionId, PackageId, ProcessId, StepId } from '../contract';
import { defaultBiddingMethodForProcess } from '../domain/docx-fill';
import { scheduleSteps } from '../domain/schedule';
import { STANDARD_LEGAL_DOCS, STANDARD_PROCESSES } from '../domain/standard-data';
import { legalDocsTable, missionsTable, packagesTable, processesTable, stepsTable, type LegalDocRow, type MissionRow, type PackageRow, type ProcessRow, type StepRow } from './tables';

export const devSeed: DevSeed = async (db, { id, actor, now }) => {
  const today = todayVN(now);
  const cal = buildWorkCalendar([]);
  await db.table(processesTable).insertMany(STANDARD_PROCESSES.map((p) => ({ ...p, id: id('BidProcess', `bidding-dev|${p.key}`) as ProcessId }) as unknown as DraftOf<ProcessRow>));
  await db.table(legalDocsTable).insertMany(STANDARD_LEGAL_DOCS.map((d) => ({ ...d, id: id('BidLegalDoc', `bidding-dev|${d.number}`) as LegalDocId }) as unknown as DraftOf<LegalDocRow>));

  const staff = actor('user').profile;
  const lead = actor('dept_leader').profile;
  const missionId = id('BidMission', 'bidding-dev|cntt-2026') as MissionId;
  await db.table(missionsTable).insert({
    id: missionId,
    name: 'Mua sắm, thuê dịch vụ CNTT & tổ chức sự kiện năm 2026 (dữ liệu mẫu)',
    deadline: addCalendarDays(today, 60),
    ownerUserId: lead.id as UserId,
    ownerName: lead.fullname,
    department: lead.department,
    completed: false,
  } as unknown as DraftOf<MissionRow>);

  const demoEventId = id('Event', 'progress-dev|investment-forum') as EventId;

  const pkg = async (key: string, name: string, processKey: string, start: IsoDate, doneSteps: number, extra: Partial<PackageRow> = {}) => {
    const process = STANDARD_PROCESSES.find((p) => p.key === processKey)!;
    const pid = id('BidPackage', `bidding-dev|${key}`) as PackageId;
    await db.table(packagesTable).insert({
      id: pid,
      missionId,
      name,
      processTitle: process.title,
      biddingMethod: defaultBiddingMethodForProcess(process.key),
      contractType: 'Trọn gói',
      eventId: null,
      startDate: start,
      ownerUserId: staff.id as UserId,
      ownerName: staff.fullname,
      department: staff.department,
      budget: null,
      winningBid: null,
      contractor: '',
      contractDate: null,
      note: '',
      completed: false,
      archived: false,
      archivedAt: null,
      ...extra,
    } as unknown as DraftOf<PackageRow>);
    const deadlines = scheduleSteps(cal, start, process.steps);
    await db.table(stepsTable).insertMany(
      process.steps.map((s, i) => {
        const completed = i < doneSteps;
        return {
          id: id('BidStep', `bidding-dev|${key}|${i}`) as StepId,
          packageId: pid,
          sort: (i + 1) * 10,
          name: s.name,
          deadline: deadlines[i]!,
          days: s.days,
          dayType: s.dayType,
          completed,
          completedByName: completed ? staff.fullname : '',
          completedAt: completed ? now : null,
          links:
            completed && s.templateForm
              ? [{ name: `Ban_scan_${s.templateForm.name.replace(/\.docx$/i, '')}.pdf`, url: 'https://demo-nas.local/files/dauthau/ban-scan-da-ky.pdf' as SafeUrl }]
              : [],
          subTasks: [],
          templateForm: s.templateForm,
          templateStepUid: s.stepUid ?? null,
          isCustom: false,
        } as unknown as DraftOf<StepRow>;
      }),
    );
  };

  await pkg('website', 'Thuê dịch vụ nâng cấp cổng thông tin xúc tiến đầu tư', 'rong_rai_cntt', addCalendarDays(today, -40), 4, {
    budget: 1_850_000_000 as Vnd,
    note: 'Chờ Hội đồng thẩm định báo cáo kinh tế kỹ thuật (dữ liệu mẫu)',
  });
  await pkg('hoi-nghi', 'Tổ chức Diễn đàn Xúc tiến đầu tư Hà Nội 2026', 'chi_dinh_thau', addCalendarDays(today, -3), 2, {
    budget: 280_000_000 as Vnd,
    eventId: demoEventId,
  });
  await pkg('van-phong-pham', 'Văn phòng phẩm quý IV', 'mua_sam_duoi_100tr', addCalendarDays(today, -20), 5, {
    budget: 45_000_000 as Vnd,
    winningBid: 42_500_000 as Vnd,
    contractor: 'Công ty TNHH Thử nghiệm (mẫu)',
    completed: true,
  });
};
