// The tables bidding owns (202611061300_bidding_tables.sql & 202611281100_bidding_v2_upgrade.sql).

import { z } from 'zod';
import type { EventId, Instant, IsoDate, SafeUrl, UserId, Version, Vnd } from '@/core/brand';
import { parseInstant, parseIsoDate } from '@/core/dates';
import { defineTable, type BaseRow } from '@/core/db';
import { DEPARTMENTS, type DepartmentName } from '@/core/vocab';
import type {
  Activity, BidPackage, BidStep, LegalDoc, LegalDocId, LinkRef, Mission, MissionId, PackageId, ProcessId, ProcessStep, ProcessTemplate, StepId, SubTask, TemplateForm,
} from '../contract';
import { parseBidResourceUrl } from '../domain/schemas';

const instant = z.string().transform((v) => (parseInstant(v) ?? v) as Instant);
const nullableInstant = z.string().nullable().transform((v) => (v === null ? null : ((parseInstant(v) ?? v) as Instant)));
const date = z.string().transform((v) => (parseIsoDate(v.slice(0, 10)) ?? v) as IsoDate);
const nullableDate = z.string().nullable().transform((v) => (v === null ? null : ((parseIsoDate(v.slice(0, 10)) ?? null) as IsoDate | null)));
const userId = z.string().nullable().transform((v) => v as UserId | null);
const nullableEventId = z.string().nullable().optional().transform((v) => (v ? (v as EventId) : null));
const department = z.string().nullable().transform((v) => (DEPARTMENTS.some((d) => d.name === v) ? (v as DepartmentName) : null));
const money = z.union([z.number(), z.string()]).nullable().transform((v) => (v === null ? null : (Number(v) as Vnd)));
const urlOf = (v: unknown) => parseBidResourceUrl(v);
const linkList = z.array(z.unknown()).transform((items) =>
  items.flatMap((x): LinkRef[] => {
    const o = x as { name?: unknown; url?: unknown };
    const url = urlOf(o?.url);
    return url ? [{ name: typeof o.name === 'string' ? o.name : '', url: url as SafeUrl }] : [];
  }),
);
const form = z.unknown().nullable().transform((x): TemplateForm | null => {
  const o = x as { name?: unknown; url?: unknown } | null;
  const url = o ? urlOf(o.url) : null;
  return o && url ? { name: typeof o.name === 'string' ? o.name : '', url: url as SafeUrl } : null;
});
const subTasks = z.array(z.unknown()).transform((items) =>
  items.flatMap((x): SubTask[] => {
    const o = x as { id?: unknown; name?: unknown; done?: unknown };
    return typeof o?.name === 'string' ? [{ id: typeof o.id === 'string' ? o.id : o.name, name: o.name, done: o.done === true }] : [];
  }),
);
const processSteps = z.array(z.unknown()).transform((items) =>
  items.flatMap((x): ProcessStep[] => {
    const o = x as { name?: unknown; days?: unknown; dayType?: unknown; templateForm?: unknown; stepUid?: unknown; prevNames?: unknown };
    if (typeof o?.name !== 'string') return [];
    const prevNames = Array.isArray(o.prevNames) ? o.prevNames.filter((n): n is string => typeof n === 'string') : undefined;
    return [
      {
        name: o.name,
        days: typeof o.days === 'number' ? o.days : 0,
        dayType: o.dayType === 'workday' ? 'workday' : 'calendar',
        templateForm: form.parse(o.templateForm ?? null),
        ...(typeof o.stepUid === 'string' && o.stepUid ? { stepUid: o.stepUid } : {}),
        ...(prevNames && prevNames.length > 0 ? { prevNames } : {}),
      },
    ];
  }),
);
const managed = { version: z.number().transform((v) => v as Version), createdAt: instant, createdBy: userId, updatedAt: instant, updatedBy: userId };
type Managed = { createdAt: Instant; createdBy: UserId | null; updatedBy: UserId | null };

export type MissionRow = Mission & BaseRow & Managed & { id: MissionId };
export const missionsTable = defineTable<MissionRow>({
  name: 'sce_tcsk_bid_missions',
  owner: 'bidding',
  eventScoped: false,
  orderBy: [{ column: 'createdAt', ascending: false }],
  row: z.object({
    id: z.string().transform((v) => v as MissionId),
    name: z.string(),
    deadline: date,
    ownerUserId: userId,
    ownerName: z.string(),
    department,
    completed: z.boolean(),
    ...managed,
  }),
});

export type PackageRow = BidPackage & BaseRow & Managed & { id: PackageId };
export const packagesTable = defineTable<PackageRow, 'biddingMethod' | 'contractType' | 'eventId'>({
  name: 'sce_tcsk_bid_packages',
  owner: 'bidding',
  eventScoped: false,
  defaulted: ['biddingMethod', 'contractType', 'eventId'],
  orderBy: [{ column: 'createdAt', ascending: true }],
  row: z.object({
    id: z.string().transform((v) => v as PackageId),
    missionId: z.string().transform((v) => v as MissionId),
    name: z.string(),
    processTitle: z.string(),
    biddingMethod: z.string().nullish().transform((v) => v ?? ''),
    contractType: z.string().nullish().transform((v) => v || 'Trọn gói'),
    eventId: nullableEventId,
    startDate: date,
    ownerUserId: userId,
    ownerName: z.string(),
    department,
    budget: money,
    winningBid: money,
    contractor: z.string(),
    contractDate: nullableDate,
    note: z.string(),
    completed: z.boolean(),
    archived: z.boolean(),
    archivedAt: nullableInstant,
    ...managed,
  }),
});

export type StepRow = BidStep & BaseRow & Managed & { id: StepId; updatedAt: Instant };
export const stepsTable = defineTable<StepRow, 'templateStepUid' | 'isCustom'>({
  name: 'sce_tcsk_bid_steps',
  owner: 'bidding',
  eventScoped: false,
  defaulted: ['templateStepUid', 'isCustom'],
  columns: { subTasks: 'sub_tasks' },
  orderBy: [{ column: 'sort', ascending: true }],
  row: z.object({
    id: z.string().transform((v) => v as StepId),
    packageId: z.string().transform((v) => v as PackageId),
    sort: z.number(),
    name: z.string(),
    deadline: date,
    days: z.number(),
    dayType: z.enum(['workday', 'calendar']),
    completed: z.boolean(),
    completedByName: z.string(),
    completedAt: nullableInstant,
    links: linkList,
    subTasks,
    templateForm: form,
    templateStepUid: z.string().nullish().transform((v) => v ?? null),
    isCustom: z.boolean().nullish().transform((v) => v === true),
    ...managed,
  }),
});

export type ActivityRow = Activity & BaseRow & Managed & { version: Version; updatedAt: Instant };
export const activityTable = defineTable<ActivityRow>({
  name: 'sce_tcsk_bid_activity',
  owner: 'bidding',
  eventScoped: false,
  orderBy: [{ column: 'at', ascending: false }, { column: 'createdAt', ascending: false }],
  row: z.object({
    id: z.string(),
    packageId: z.string().transform((v) => v as PackageId),
    at: instant,
    byName: z.string(),
    text: z.string(),
    ...managed,
  }),
});

export type ProcessRow = ProcessTemplate & BaseRow & Managed & { id: ProcessId };
export const processesTable = defineTable<ProcessRow>({
  name: 'sce_tcsk_bid_processes',
  owner: 'bidding',
  eventScoped: false,
  orderBy: [{ column: 'sort', ascending: true }],
  row: z.object({
    id: z.string().transform((v) => v as ProcessId),
    key: z.string(),
    title: z.string(),
    steps: processSteps,
    sort: z.number(),
    ...managed,
  }),
});

export type LegalDocRow = LegalDoc & BaseRow & Managed & { id: LegalDocId };
export const legalDocsTable = defineTable<LegalDocRow>({
  name: 'sce_tcsk_bid_legal_docs',
  owner: 'bidding',
  eventScoped: false,
  orderBy: [{ column: 'sort', ascending: true }],
  row: z.object({
    id: z.string().transform((v) => v as LegalDocId),
    category: z.enum(['chung', 'thamkhao']),
    number: z.string(),
    title: z.string(),
    links: linkList,
    sort: z.number(),
    ...managed,
  }),
});
