// Port through which comms provisions a Google Form + linked Google Sheet for an event via an Admin-configured
// Google Apps Script Web App. Tests and dev-memory pass a fake so nothing calls external Google endpoints.

import type { EventId, SafeUrl } from '@/core/brand';
import type { CommandContext } from '@/core/commands';
import { devMemoryEnabled } from '@/core/dev/mode';
import { parseAppsScriptUrl, parseFormUrl, toSheetCsvUrl } from '../domain/sheet-url';
import { formProvisionerTable } from './tables';

export interface ProvisionerConfig {
  webAppUrl: SafeUrl;
  secret: string;
}

export interface ProvisionEventInfo {
  eventId: EventId;
  eventName: string;
  eventDate: string;
  eventTime: string;
  location: string;
  orgName: string;
  editorEmail: string;
  sendConfirmationEmail: boolean;
}

export type ProvisionCallResult =
  | { ok: true; formUrl: SafeUrl; formEditUrl: SafeUrl | null; sheetCsvUrl: SafeUrl }
  | { ok: false; message: string };

export type SyncConfirmationResult = { ok: true } | { ok: false; message: string };

export interface FormProvisioner {
  readonly kind: 'apps-script' | 'fake';
  provision(config: ProvisionerConfig, event: ProvisionEventInfo): Promise<ProvisionCallResult>;
  syncConfirmationEmail(config: ProvisionerConfig, params: ProvisionEventInfo & { formId: string }): Promise<SyncConfirmationResult>;
}

export interface FakeFormProvisioner extends FormProvisioner {
  readonly calls: Array<{ config: ProvisionerConfig; event: ProvisionEventInfo }>;
  readonly syncCalls: Array<{ config: ProvisionerConfig; params: ProvisionEventInfo & { formId: string } }>;
  setNext(answer: ProvisionCallResult): void;
  setNextSync(answer: SyncConfirmationResult | null): void;
}

export function fakeFormProvisioner(initial?: ProvisionCallResult): FakeFormProvisioner {
  const calls: Array<{ config: ProvisionerConfig; event: ProvisionEventInfo }> = [];
  const syncCalls: Array<{ config: ProvisionerConfig; params: ProvisionEventInfo & { formId: string } }> = [];
  let next: ProvisionCallResult | null = initial ?? null;
  let nextSync: SyncConfirmationResult | null = null;
  return {
    kind: 'fake',
    calls,
    syncCalls,
    setNext(answer) {
      next = answer;
    },
    setNextSync(answer) {
      nextSync = answer;
    },
    async provision(config, event) {
      calls.push({ config, event });
      if (next) return next;
      const slug = event.eventId.replace(/-/g, '').slice(0, 16);
      return {
        ok: true,
        formUrl: `https://docs.google.com/forms/d/e/dev-${slug}/viewform` as SafeUrl,
        formEditUrl: `https://docs.google.com/forms/d/dev-${slug}/edit` as SafeUrl,
        sheetCsvUrl: `https://docs.google.com/spreadsheets/d/dev${slug}0000000000000/export?format=csv` as SafeUrl,
      };
    },
    async syncConfirmationEmail(config, params) {
      syncCalls.push({ config, params });
      return nextSync ?? { ok: true };
    },
  };
}

interface AppsScriptPayload {
  ok?: boolean;
  formUrl?: string;
  formEditUrl?: string;
  sheetUrl?: string;
  error?: string;
}

async function postProvisioner(
  config: ProvisionerConfig,
  body: Record<string, unknown>,
  fallbackError: string,
): Promise<{ ok: true; payload: AppsScriptPayload } | { ok: false; message: string }> {
  try {
    const res = await fetch(config.webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: AbortSignal.timeout(25_000),
    });
    const text = await res.text();
    let payload: AppsScriptPayload;
    try {
      payload = JSON.parse(text) as AppsScriptPayload;
    } catch {
      return { ok: false, message: 'Apps Script trả về dữ liệu không hợp lệ. Kiểm tra lại quyền truy cập Web App ("Anyone").' };
    }
    if (!res.ok || !payload.ok) {
      return { ok: false, message: payload.error || fallbackError };
    }
    return { ok: true, payload };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? `Không kết nối được Google Apps Script: ${err.message}` : 'Không kết nối được Google Apps Script.',
    };
  }
}

export const defaultFormProvisioner: FormProvisioner = {
  get kind() {
    return devMemoryEnabled() ? 'fake' : 'apps-script';
  },
  async provision(config, event): Promise<ProvisionCallResult> {
    if (devMemoryEnabled()) {
      return fakeFormProvisioner().provision(config, event);
    }
    const call = await postProvisioner(
      config,
      {
        action: 'provision',
        secret: config.secret,
        eventName: event.eventName,
        eventDate: event.eventDate,
        eventTime: event.eventTime,
        location: event.location,
        orgName: event.orgName,
        editorEmail: event.editorEmail,
        sendConfirmationEmail: event.sendConfirmationEmail,
      },
      'Apps Script không tạo được Google Form và Google Sheet.',
    );
    if (!call.ok) return call;
    const { payload } = call;
    if (!payload.formUrl || !payload.sheetUrl) {
      return { ok: false, message: payload.error || 'Apps Script không tạo được Google Form và Google Sheet.' };
    }
    const formUrl = parseFormUrl(payload.formUrl);
    const formEditUrl = payload.formEditUrl ? parseFormUrl(payload.formEditUrl) : null;
    const sheetRes = toSheetCsvUrl(payload.sheetUrl);
    if (!formUrl || !sheetRes.ok) {
      return { ok: false, message: 'Đường dẫn Form hoặc Sheet do Apps Script trả về không đúng định dạng Google.' };
    }
    return { ok: true, formUrl, formEditUrl, sheetCsvUrl: sheetRes.csvUrl };
  },
  async syncConfirmationEmail(config, params): Promise<SyncConfirmationResult> {
    if (devMemoryEnabled()) {
      return fakeFormProvisioner().syncConfirmationEmail(config, params);
    }
    const call = await postProvisioner(
      config,
      {
        action: 'updateConfirmationEmail',
        secret: config.secret,
        formId: params.formId,
        sendConfirmationEmail: params.sendConfirmationEmail,
        eventName: params.eventName,
        eventDate: params.eventDate,
        eventTime: params.eventTime,
        location: params.location,
        orgName: params.orgName,
      },
      'Apps Script không cập nhật được cấu hình email xác nhận cho biểu mẫu.',
    );
    return call.ok ? { ok: true } : call;
  },
};

export const FORM_PROVISIONER_ID = '00000000-0000-4000-8000-000000000001';

export async function readProvisionerRow(ctx: Pick<CommandContext, 'db'>) {
  return (await ctx.db.table(formProvisionerTable).list())[0] ?? null;
}

export async function resolveProvisionerConfig(
  ctx: Pick<CommandContext, 'db'>,
): Promise<{ webAppUrl: SafeUrl; secret: string; source: 'db' | 'env' } | null> {
  const row = await readProvisionerRow(ctx);
  if (row?.webAppUrl) {
    return { webAppUrl: row.webAppUrl, secret: row.sharedSecret ?? '', source: 'db' };
  }
  const envUrl = parseAppsScriptUrl(process.env.GOOGLE_APPS_SCRIPT_URL ?? '');
  if (envUrl) {
    return { webAppUrl: envUrl, secret: (process.env.GOOGLE_APPS_SCRIPT_SECRET ?? '').trim(), source: 'env' };
  }
  return null;
}
