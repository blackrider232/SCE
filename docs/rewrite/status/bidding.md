# bidding (M9): Quản lý đấu thầu

Rewrite of the standalone "Quản lý đấu thầu" tool into the platform as the app **Quản lý đấu thầu**
(`src/components/shell/apps.ts`, feature `bidding`). Routes: `/bidding` (nhiệm vụ & gói thầu), `/bidding/processes`
(quy trình mẫu), `/bidding/legal` (văn bản pháp lý), `/bidding/print` (báo cáo in).

## What the old tool did, and where it went

| Old tool | Now |
|---|---|
| Own sign-in and user table (admin, phòng chuyên môn) | Platform accounts. `bidding.read` (everyone), `bidding.view` (what one sees: admin and BGĐ everything, others their department plus what they own), `bidding.work` (the owner works its own package), `bidding.manage` (others' packages and assigning officers: admin and BGĐ everywhere, lãnh đạo phòng in the department), `bidding.templates` (quy trình mẫu, biểu mẫu công đoạn, văn bản pháp lý: admin and BGĐ). |
| One JSON blob `sce_v2_app_data` | Tables `sce_tcsk_bid_missions`, `_packages`, `_steps`, `_activity`, `_processes`, `_legal_docs` (migration `202611061300_bidding_tables.sql`). Every change is a command with an audit entry, undo where it is safe, and a line in the package's activity trail. |
| Nhiệm vụ chính > nhiệm vụ cụ thể (gói thầu) > các bước | `/bidding`: missions as panels (opened when a package is late), packages as rows sorted late first, with progress, the current step and its deadline; the expanded row holds the details (dự toán, giá trúng, tiết kiệm, nhà thầu, ngày ký hợp đồng), the note and the steps. |
| Four process templates, steps with working or calendar days | Same four (39 steps), seeded by the migration (`on conflict do nothing`) and the dev runtime from `domain/standard-data.json`. Deadlines chain from the start date by each step's norm on the platform work calendar (weekends and holidays). |
| Moving a deadline shifted the steps after it | `bidding.steps.update`: the open steps after it shift by their own norms, finished ones stay. A new start date reschedules the whole package. |
| Tick a step, sub-tasks, attachments, extra steps, reorder | Checkbox (records who and when), "Việc nhỏ", "Tài liệu đính kèm" as links, "Thêm bước phát sinh", "Đổi thứ tự bước". |
| Step form ("biểu mẫu công đoạn"): upload a Word file or a Google Docs link, "make a copy" | A link per step and per template step; Google Docs links offer "Tạo bản sao Google Docs" (`/copy`). Set by `bidding.templates`. |
| Legal library in two groups | `/bidding/legal`: Căn cứ chung and Văn bản tham khảo, five documents seeded. |
| KPI chips, search, filters | Figures band (nhiệm vụ, đang thực hiện, chậm tiến độ, đã xong) that filters; search over missions, packages, contractor, notes and step names; phòng, chuyên viên and hồ sơ (đang chạy, lưu trữ, tất cả) filters. |
| Archived packages auto-deleted after 30 days | Kept; hidden under "Lưu trữ" and restorable. |
| Excel export | Excel by the current filter (one row per step), and an A4 landscape report at `/bidding/print` (NĐ 30 header, signature block). |

## Not done (needs decisions)

1. File storage: the old tool uploaded files to Supabase Storage; attachments, step forms and legal documents are links
   for now. Needs a platform storage decision (bucket, RLS, size limits).
2. Department scoping lives in the server reads (`inScope` with `bidding.view`) and in the commands (`mayEdit`), not in
   RLS: the tables are readable by anyone with `bidding.read`. Row-level policies by department need a policy helper
   for owner-or-department rows.
3. Import of the old blob `sce_v2_app_data`: owner names must be matched to accounts; a one-off script is the way.
4. Reminders (email or in-app) for steps due soon or late; the home "Việc cần xử lý" widget lists event steps only.
5. Editing a process template does not touch running packages (by design); there is no "apply the new template" action.
