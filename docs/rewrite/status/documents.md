# documents (M7): Quản lý văn bản

Rewrite of the standalone "Hệ thống tra cứu & tải văn bản điều hành Hà Nội (QLVB - SCE)" page into the platform as
the app **Quản lý văn bản** (`src/components/shell/apps.ts`, feature `documents`).

## What the old tool did, and where it went

| Old tool | Now |
|---|---|
| Own Supabase sign-in, `qlvb_profiles` approval by an admin | Platform sign-in and RBAC. Permissions `documents.read`, `documents.download`, `documents.projects.manage`, `documents.admin` (manifest). |
| Tab "Tra cứu nhanh & tải đơn lẻ" | `/documents/search`: criteria form, save folder and naming, three-step panel (open QLVB, count, download), then "Đồng bộ vào kho". |
| Tab "Quét theo dự án (Excel)", list kept in an Excel file on each computer | `/documents/projects`: the watch list lives in `sce_tcsk_doc_projects`, edited on screen or imported/exported in the old Excel layout; "Quét văn bản" sends the active projects to the agent as that workbook (`/api/batch/load`) and starts the scan. |
| Tab "Kho văn bản & lịch sử", read from the agent's local SQLite | `/documents/library`: the shared register `sce_tcsk_doc_records`, filled by "Đồng bộ từ máy trạm" (`documents.records.sync`, idempotent by number, date and agency). Files still open from the computer that downloaded them. |
| Tab "Tải & hướng dẫn chạy Agent", AI modal, log modal | `/documents/agent`: connection, download, setup steps, Gemini settings, log. The log is also a dialog from every screen's agent bar. |
| Gemini API key in browser localStorage and user metadata | Sent only to the agent on the officer's computer (`/api/settings/save`); never stored by the platform. |

The agent (`QLVB_Web_Agent.exe`, `http://127.0.0.1:8765`) is unchanged; the browser calls it directly
(`components/agent-client.ts`, CSP `connect-src` allows the origin). Wire types and mappings: `domain/agent.ts`.

## Developing without the agent

`node scripts/dev-qlvb-agent.mjs` answers on 127.0.0.1:8765 with fake sign-in, counting, downloads, a batch scan and
three documents for the sync. Run it beside `SCE_DEV_MEMORY=1 pnpm dev`.

## Not done (needs product decisions)

1. Official incoming/outgoing document workflow (văn bản đến, đi, trình ký): this app covers lookup and download only.
2. Files in the register: only metadata is shared; storing the PDFs (Supabase Storage) would let others open them.
3. Department scoping of the register: everyone with `documents.read` sees every record.
4. Which project a scan belongs to is the agent's text (`projects`), not a link to `sce_tcsk_doc_projects`.
