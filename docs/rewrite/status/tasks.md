# tasks (M8): Theo dõi nhiệm vụ

Rewrite of the standalone "Phần mềm Theo dõi Nhiệm vụ Xúc tiến đầu tư - SCE" into the platform as the app
**Theo dõi nhiệm vụ** (`src/components/shell/apps.ts`, feature `tasks`).

## What the old tool did, and where it went

| Old tool | Now |
|---|---|
| Own sign-in, `sce_tdnv_profiles` with 4 roles (admin, nhập liệu, lãnh đạo, chuyên viên) | Platform accounts. `tasks.manage` (create, assign, edit: admin, BGĐ, lãnh đạo phòng), `tasks.approve` (duyệt hoàn thành: same), `tasks.work` (a lead updates what they lead: everyone), `tasks.read`. |
| One JSON blob `sce_tdnv_app_data` | Tables `sce_tcsk_tracker_programs`, `_items`, `_works`; every change is a command with audit and undo where it is safe. |
| Chương trình > Nhiệm vụ > Công việc, cards in 1-3 columns | `/tasks`: programmes as panels, tasks as rows sorted by urgency (bubble-up from work items), work items in the expanded row. |
| KPI cards as filters | Figures band (đang thực hiện, sắp đến hạn ≤ 2 ngày, quá hạn) that filters; search, lead and status filters; "Việc tôi chủ trì". |
| Status "Chậm tiến độ" written by the browser | Overdue and due-soon derived from the deadline; stored status is only Chưa thực hiện / Đang thực hiện / Đã hoàn thành. |
| Recurring tasks: browser renamed the title and spawned the next period | Title stays; the period ("Tháng 11/2026") is shown beside it. Approving a recurring task opens the next period; `tasks.items.rollOver` opens missed periods once per visit (idempotent, audited). |
| Done tasks deleted after 7 days | Kept; hidden from "Đang theo dõi" after 7 days, shown under "Đã hoàn thành". |
| Lead stored as a display name | `lead_user_id` plus the name at assignment; "Việc của tôi" (`/tasks/mine`) lists what the user leads. |
| Excel export, print | Excel by the current filter; A4 landscape report at `/tasks/print` (NĐ 30 header, signature block). |

## Not done (needs decisions)

1. Import of the old blob `sce_tdnv_app_data`: lead names must be matched to accounts; a one-off script is the way.
2. A "nhập liệu" role: the platform has four roles; a data-entry officer needs `tasks.manage` granted per person or a role.
3. Reminders (email or in-app) for tasks due soon or late.
4. The home "Việc cần xử lý" widget lists event steps only, not these tasks.
5. Department scoping: everyone with `tasks.read` sees every programme.
