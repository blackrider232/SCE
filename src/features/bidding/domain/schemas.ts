// Zod schemas shared by the forms and the commands. Pure.

import { z } from 'zod';
import { parseUuid, type EventId, type IsoDate, type SafeUrl, type UserId, type Uuid, type Version, type Vnd } from '@/core/brand';
import { parseIsoDate } from '@/core/dates';
import { parseSafeUrl } from '@/core/text';
import type { LegalDocId, MissionId, PackageId, ProcessId, StepId } from '../contract';

const uuidOf = <E extends string>() =>
  z.string().refine((v) => parseUuid(v) !== null, 'Mã không hợp lệ').transform((v) => parseUuid<E>(v) as Uuid<E>);
export const missionIdSchema = uuidOf<'BidMission'>() as z.ZodType<MissionId, string>;
export const packageIdSchema = uuidOf<'BidPackage'>() as z.ZodType<PackageId, string>;
export const stepIdSchema = uuidOf<'BidStep'>() as z.ZodType<StepId, string>;
export const processIdSchema = uuidOf<'BidProcess'>() as z.ZodType<ProcessId, string>;
export const legalDocIdSchema = uuidOf<'BidLegalDoc'>() as z.ZodType<LegalDocId, string>;
export const versionSchema = z.number().int().positive().transform((v) => v as Version);

const SAFE_LOCAL_ASSET = /^(?:\.\/bieu_mau_goc\/|\/bieu_mau_goc\/|\/api\/storage\/files\/)[A-Za-z0-9_./%()-]+$/;

/** Accepts http(s) links plus safe workspace `.docx` paths and NAS `/api/storage/files/...` paths without `..`. */
export function parseBidResourceUrl(raw: unknown): SafeUrl | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes('..') || trimmed.includes('\\')) return null;
  if (SAFE_LOCAL_ASSET.test(trimmed)) return trimmed as SafeUrl;
  const normalized = trimmed.includes('://') || trimmed.startsWith('/') || trimmed.startsWith('./') ? trimmed : `https://${trimmed}`;
  return parseSafeUrl(normalized);
}

const text = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự`);
const required = (max: number, message: string) => z.string({ error: message }).trim().min(1, message).max(max, `Tối đa ${max} ký tự`);
export const dateSchema = (message: string) =>
  z.string({ error: message }).refine((v) => parseIsoDate(v) !== null, message).transform((v) => v as IsoDate);
export const optionalDate = z.string().nullable().transform((v, ctx) => {
  if (v === null || v.trim() === '') return null;
  const d = parseIsoDate(v);
  if (!d) ctx.addIssue({ code: 'custom', message: 'Ngày không hợp lệ' });
  return d as IsoDate | null;
});
export const userIdSchema = z
  .string()
  .nullable()
  .transform((v) => (v === null || v === '' ? null : ((parseUuid<'User'>(v) ?? null) as UserId | null)));
export const optionalEventIdSchema = z
  .string()
  .nullable()
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v === null || v.trim() === '') return null;
    const id = parseUuid<'Event'>(v);
    if (!id) ctx.addIssue({ code: 'custom', message: 'Mã sự kiện không hợp lệ' });
    return id as EventId | null;
  });

const money = z
  .number()
  .int()
  .nonnegative('Số tiền không hợp lệ')
  .max(1e15)
  .nullable()
  .optional()
  .transform((v) => (v === undefined || v === null ? null : (v as Vnd)));

const bidUrl = z
  .string()
  .trim()
  .refine((v) => parseBidResourceUrl(v) !== null, 'Đường dẫn phải là http(s), biểu mẫu nội bộ hoặc tệp NAS')
  .transform((v) => parseBidResourceUrl(v) as SafeUrl);

export const linkSchema = z.object({ name: text(160), url: bidUrl });
export const templateFormSchema = z.object({ name: required(160, 'Nhập tên biểu mẫu'), url: bidUrl });
export const dayTypeSchema = z.enum(['workday', 'calendar']);

export const missionDraftSchema = z.object({
  name: required(300, 'Nhập tên nhiệm vụ'),
  deadline: dateSchema('Chọn thời hạn hoàn thành'),
});
export type MissionDraft = z.output<typeof missionDraftSchema>;

export const packageCreateSchema = z.object({
  name: required(300, 'Nhập tên nhiệm vụ cụ thể'),
  processId: processIdSchema,
  startDate: dateSchema('Chọn ngày bắt đầu'),
  ownerUserId: userIdSchema,
  biddingMethod: text(200).optional().default(''),
  contractType: text(100).optional().default('Trọn gói'),
  eventId: optionalEventIdSchema,
});
export type PackageCreate = z.input<typeof packageCreateSchema>;

export const packageShape = {
  name: required(300, 'Nhập tên nhiệm vụ cụ thể'),
  startDate: dateSchema('Chọn ngày bắt đầu'),
  ownerUserId: userIdSchema,
  biddingMethod: text(200),
  contractType: text(100),
  eventId: optionalEventIdSchema,
  budget: money,
  winningBid: money,
  contractor: text(300),
  contractDate: optionalDate,
};
export const packagePatchSchema = z.object(packageShape).partial();
export type PackagePatch = z.output<typeof packagePatchSchema>;
export const PACKAGE_PATCH_KEYS = [
  'name',
  'startDate',
  'ownerUserId',
  'biddingMethod',
  'contractType',
  'eventId',
  'budget',
  'winningBid',
  'contractor',
  'contractDate',
] as const;

export const stepEditSchema = z.object({ name: required(300, 'Nhập tên công việc'), deadline: dateSchema('Chọn hạn chót') });

export const processStepSchema = z.object({
  name: required(300, 'Nhập tên bước'),
  days: z.number({ error: 'Nhập số ngày' }).int().min(0, 'Không âm').max(365),
  dayType: dayTypeSchema,
  templateForm: templateFormSchema.nullable(),
  stepUid: z.string().trim().max(120).optional(),
  prevNames: z.array(z.string().trim().max(300)).max(20).optional(),
});

export const processDraftSchema = z.object({
  title: required(200, 'Nhập tên quy trình'),
  steps: z.array(processStepSchema).min(1, 'Quy trình cần ít nhất một bước').max(120),
});
export type ProcessDraft = z.output<typeof processDraftSchema>;

export const processSyncSchema = z.object({
  processId: processIdSchema,
  packageIds: z.array(packageIdSchema).min(1, 'Chọn ít nhất một gói thầu để đồng bộ'),
  updateExisting: z.boolean(),
  addMissing: z.boolean(),
  reorderAndRecalc: z.boolean(),
  removeDeleted: z.boolean(),
});
export type ProcessSyncInput = z.output<typeof processSyncSchema>;

export const legalDocDraftSchema = z.object({
  category: z.enum(['chung', 'thamkhao']),
  number: required(80, 'Nhập số hiệu'),
  title: required(400, 'Nhập tên văn bản'),
  links: z.array(linkSchema).max(10),
});
export type LegalDocDraft = z.output<typeof legalDocDraftSchema>;
