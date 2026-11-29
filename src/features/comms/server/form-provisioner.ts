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
}

export type ProvisionCallResult =
  | { ok: true; formUrl: SafeUrl; formEditUrl: SafeUrl | null; sheetCsvUrl: SafeUrl }
  | { ok: false; message: string };

export interface FormProvisioner {
  readonly kind: 'apps-script' | 'fake';
  provision(config: ProvisionerConfig, event: ProvisionEventInfo): Promise<ProvisionCallResult>;
}

export interface FakeFormProvisioner extends FormProvisioner {
  readonly calls: Array<{ config: ProvisionerConfig; event: ProvisionEventInfo }>;
  setNext(answer: ProvisionCallResult): void;
}

export function fakeFormProvisioner(initial?: ProvisionCallResult): FakeFormProvisioner {
  const calls: Array<{ config: ProvisionerConfig; event: ProvisionEventInfo }> = [];
  let next: ProvisionCallResult | null = initial ?? null;
  return {
    kind: 'fake',
    calls,
    setNext(answer) {
      next = answer;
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
  };
}

export const defaultFormProvisioner: FormProvisioner = {
  get kind() {
    return devMemoryEnabled() ? 'fake' : 'apps-script';
  },
  async provision(config, event): Promise<ProvisionCallResult> {
    if (devMemoryEnabled()) {
      return fakeFormProvisioner().provision(config, event);
    }
    try {
      const res = await fetch(config.webAppUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          secret: config.secret,
          eventName: event.eventName,
          eventDate: event.eventDate,
          eventTime: event.eventTime,
          location: event.location,
          orgName: event.orgName,
          editorEmail: event.editorEmail,
        }),
        redirect: 'follow',
        signal: AbortSignal.timeout(25_000),
      });
      const text = await res.text();
      let payload: { ok?: boolean; formUrl?: string; formEditUrl?: string; sheetUrl?: string; error?: string };
      try {
        payload = JSON.parse(text) as typeof payload;
      } catch {
        return { ok: false, message: 'Apps Script trả về dữ liệu không hợp lệ. Kiểm tra lại quyền truy cập Web App ("Anyone").' };
      }
      if (!res.ok || !payload.ok || !payload.formUrl || !payload.sheetUrl) {
        return { ok: false, message: payload.error || 'Apps Script không tạo được Google Form và Google Sheet.' };
      }
      const formUrl = parseFormUrl(payload.formUrl);
      const formEditUrl = payload.formEditUrl ? parseFormUrl(payload.formEditUrl) : null;
      const sheetRes = toSheetCsvUrl(payload.sheetUrl);
      if (!formUrl || !sheetRes.ok) {
        return { ok: false, message: 'Đường dẫn Form hoặc Sheet do Apps Script trả về không đúng định dạng Google.' };
      }
      return { ok: true, formUrl, formEditUrl, sheetCsvUrl: sheetRes.csvUrl };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? `Không kết nối được Google Apps Script: ${err.message}` : 'Không kết nối được Google Apps Script.',
      };
    }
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
