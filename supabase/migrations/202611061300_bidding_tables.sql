-- 202611061300_bidding_tables.sql
-- bidding only (sce:owner=bidding tables). Idempotent.
--
-- The "Quản lý đấu thầu" app: missions, bidding packages and their process
-- steps, a per-package activity trail, the shared process templates and the
-- legal library, seeded with the four standard processes (39 steps) and the
-- legal documents of the old tool. Package visibility by department is applied
-- by the server reads (bidding.view); the tables need bidding.read.

create table if not exists public.sce_tcsk_bid_missions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  deadline date not null,
  owner_user_id uuid references auth.users(id) on delete set null,
  owner_name text not null default '',
  department text,
  completed boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
select tcsk.register_table('public.sce_tcsk_bid_missions', 'bidding', 'global', 'bidding.read', 'bidding.work');

create table if not exists public.sce_tcsk_bid_packages (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.sce_tcsk_bid_missions(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  process_title text not null default '',
  start_date date not null,
  owner_user_id uuid references auth.users(id) on delete set null,
  owner_name text not null default '',
  department text,
  budget bigint check (budget is null or budget >= 0),
  winning_bid bigint check (winning_bid is null or winning_bid >= 0),
  contractor text not null default '',
  contract_date date,
  note text not null default '',
  completed boolean not null default false,
  archived boolean not null default false,
  archived_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
create index if not exists sce_tcsk_bid_packages_mission_idx on public.sce_tcsk_bid_packages (mission_id);
select tcsk.register_table('public.sce_tcsk_bid_packages', 'bidding', 'global', 'bidding.read', 'bidding.work');

create table if not exists public.sce_tcsk_bid_steps (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.sce_tcsk_bid_packages(id) on delete cascade,
  sort integer not null default 0,
  name text not null check (length(trim(name)) > 0),
  deadline date not null,
  days integer not null default 0 check (days >= 0),
  day_type text not null default 'calendar' check (day_type in ('workday','calendar')),
  completed boolean not null default false,
  completed_by_name text not null default '',
  completed_at timestamptz,
  links jsonb not null default '[]' check (jsonb_typeof(links) = 'array'),
  sub_tasks jsonb not null default '[]' check (jsonb_typeof(sub_tasks) = 'array'),
  template_form jsonb,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
create index if not exists sce_tcsk_bid_steps_package_idx on public.sce_tcsk_bid_steps (package_id, sort);
select tcsk.register_table('public.sce_tcsk_bid_steps', 'bidding', 'global', 'bidding.read', 'bidding.work');

-- Who did what on a package, newest first on screen. Rows are only ever added.
create table if not exists public.sce_tcsk_bid_activity (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.sce_tcsk_bid_packages(id) on delete cascade,
  at timestamptz not null default now(),
  by_name text not null default '',
  text text not null check (length(trim(text)) > 0),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
create index if not exists sce_tcsk_bid_activity_package_idx on public.sce_tcsk_bid_activity (package_id, at desc);
select tcsk.register_table('public.sce_tcsk_bid_activity', 'bidding', 'global', 'bidding.read', 'bidding.work', immutable => true);

create table if not exists public.sce_tcsk_bid_processes (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  title text not null check (length(trim(title)) > 0),
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),
  sort integer not null default 0,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
select tcsk.register_table('public.sce_tcsk_bid_processes', 'bidding', 'global', 'bidding.read', 'bidding.templates');

create table if not exists public.sce_tcsk_bid_legal_docs (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'thamkhao' check (category in ('chung','thamkhao')),
  number text not null unique check (length(trim(number)) > 0),
  title text not null check (length(trim(title)) > 0),
  links jsonb not null default '[]' check (jsonb_typeof(links) = 'array'),
  sort integer not null default 0,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
select tcsk.register_table('public.sce_tcsk_bid_legal_docs', 'bidding', 'global', 'bidding.read', 'bidding.templates');

-- The standard processes and legal documents of the old tool. Only inserted
-- when absent, so an administrator's later edits stand.
insert into public.sce_tcsk_bid_processes (key, title, steps, sort) values ('chi_dinh_thau', 'Quy trình Chỉ định thầu', '[{"name": "Lập Kế hoạch và dự toán", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Tờ trình phê duyệt Kế hoạch lựa chọn nhà thầu", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Quyết định phê duyệt Kế hoạch lựa chọn nhà thầu (Đăng tải lên mạng đấu thầu)", "days": 0, "dayType": "workday", "templateForm": null}, {"name": "Công văn gửi đơn vị kèm dự thảo Hợp đồng", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Công văn trả lời của đơn vị kèm báo giá và hồ sơ năng lực", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Tờ trình phê duyệt chỉ định đơn vị", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Quyết định phê duyệt chỉ định đơn vị (đăng tải lên mạng đấu thầu)", "days": 0, "dayType": "calendar", "templateForm": null}, {"name": "Ký Hợp đồng", "days": 1, "dayType": "workday", "templateForm": null}]'::jsonb, 10) on conflict (key) do nothing;
insert into public.sce_tcsk_bid_processes (key, title, steps, sort) values ('rong_rai', 'Đấu thầu rộng rãi (Phi tư vấn / Hàng hóa)', '[{"name": "Lập, thẩm định và phê duyệt KHLCNT", "days": 10, "dayType": "workday", "templateForm": null}, {"name": "Lập E-HSMT", "days": 7, "dayType": "workday", "templateForm": null}, {"name": "Thẩm định và phê duyệt E-HSMT", "days": 7, "dayType": "workday", "templateForm": null}, {"name": "Đăng tải Thông báo mời thầu", "days": 10, "dayType": "calendar", "templateForm": null}, {"name": "Mở thầu và Đánh giá E-HSDT", "days": 15, "dayType": "workday", "templateForm": null}, {"name": "Thương thảo hợp đồng", "days": 3, "dayType": "workday", "templateForm": null}, {"name": "Thẩm định, phê duyệt và công khai kết quả", "days": 7, "dayType": "workday", "templateForm": null}, {"name": "Ký kết hợp đồng", "days": 3, "dayType": "workday", "templateForm": null}]'::jsonb, 20) on conflict (key) do nothing;
insert into public.sce_tcsk_bid_processes (key, title, steps, sort) values ('rong_rai_cntt', 'Đấu thầu rộng rãi (Gói CNTT)', '[{"name": "Công văn mời báo giá dịch vụ tư vấn", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Báo giá của nhà cung cấp dịch vụ tư vấn", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Tờ trình phê duyệt Kế hoạch kèm khái toán", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Kế hoạch kèm khái toán", "days": 0, "dayType": "workday", "templateForm": null}, {"name": "Tờ trình phê duyệt Kế hoạch lựa chọn nhà thầu (đối với các gói tư vấn trên 100tr)", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Quyết định phê duyệt Kế hoạch lựa chọn nhà thầu (đối với các gói tư vấn trên 100tr) - Đăng tải trên mạng đấu thầu", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Lập báo cáo kinh tế kỹ thuật, thẩm định báo cáo kinh tế kỹ thuật, Thẩm định giá", "days": 10, "dayType": "calendar", "templateForm": null}, {"name": "Tờ trình Thẩm định báo cáo kinh tế kỹ thuật gửi Hội đồng thẩm định", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Thẩm định báo cáo kinh tế kỹ thuật (Hội đồng thẩm định)", "days": 10, "dayType": "workday", "templateForm": null}, {"name": "Quyết định phê duyệt báo cáo Kinh tế kỹ thuật (Giám đốc Sở)", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Phê duyệt KHLCNT (gói chính và gói tư vấn nếu có)", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Lập và thẩm định E-HSMT", "days": 3, "dayType": "workday", "templateForm": null}, {"name": "Quyết định phê duyệt E-HSMT", "days": 0, "dayType": "workday", "templateForm": null}, {"name": "Đăng thầu", "days": 0, "dayType": "workday", "templateForm": null}, {"name": "Mở thầu và Đánh giá E-HSDT (chấm kỹ thuật và tài chính)", "days": 9, "dayType": "calendar", "templateForm": null}, {"name": "Thương thảo hợp đồng", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Thẩm định, phê duyệt và công khai kết quả", "days": 3, "dayType": "workday", "templateForm": null}, {"name": "Ký kết hợp đồng", "days": 3, "dayType": "workday", "templateForm": null}]'::jsonb, 30) on conflict (key) do nothing;
insert into public.sce_tcsk_bid_processes (key, title, steps, sort) values ('mua_sam_duoi_100tr', 'Mua sắm dưới 100 triệu', '[{"name": "Công văn gửi đơn vị kèm dự thảo Hợp đồng", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Công văn của đơn vị kèm báo giá và hồ sơ năng lực", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Tờ trình phê duyệt đơn vị", "days": 0, "dayType": "workday", "templateForm": null}, {"name": "Quyết định phê duyệt đơn vị", "days": 1, "dayType": "workday", "templateForm": null}, {"name": "Ký kết hợp đồng", "days": 1, "dayType": "workday", "templateForm": null}]'::jsonb, 40) on conflict (key) do nothing;
insert into public.sce_tcsk_bid_legal_docs (category, number, title, links, sort) values ('thamkhao', '22/2023/QH15', 'Luật Đấu thầu (Đã sửa đổi, bổ sung 2025/2026)', '[]'::jsonb, 10) on conflict (number) do nothing;
insert into public.sce_tcsk_bid_legal_docs (category, number, title, links, sort) values ('thamkhao', '349/2026/NĐ-CP', 'Nghị định 349 sửa đổi, bổ sung một số điều về lựa chọn nhà thầu (Mới nhất)', '[{"url": "https://www.google.com/search?q=Nghị+định+349%2F2026%2FNĐ-CP+lựa+chọn+nhà+thầu", "name": "Văn bản chính"}]'::jsonb, 20) on conflict (number) do nothing;
insert into public.sce_tcsk_bid_legal_docs (category, number, title, links, sort) values ('thamkhao', '214/2025/NĐ-CP', 'Nghị định 214 quy định chi tiết thi hành Luật Đấu thầu (Sửa đổi bởi NĐ 349/2026)', '[{"url": "https://www.google.com/search?q=Nghị+định+214%2F2025%2FNĐ-CP", "name": "Văn bản chính"}]'::jsonb, 30) on conflict (number) do nothing;
insert into public.sce_tcsk_bid_legal_docs (category, number, title, links, sort) values ('thamkhao', '36/2026/VBHN-BTC', 'Văn bản hợp nhất quy định đấu thầu (Bộ Tài chính ban hành)', '[{"url": "https://www.google.com/search?q=Văn+bản+hợp+nhất+36%2F2026%2FVBHN-BTC+Bộ+Tài+chính", "name": "Văn bản chính"}]'::jsonb, 40) on conflict (number) do nothing;
insert into public.sce_tcsk_bid_legal_docs (category, number, title, links, sort) values ('thamkhao', 'NQ-HĐND-HN-2026', 'Nghị quyết của HĐND TP Hà Nội về phân cấp thẩm quyền quyết định mua sắm, đấu thầu', '[{"url": "https://www.google.com/search?q=Nghị+quyết+HĐND+Hà+Nội+phân+cấp+đấu+thầu+2026", "name": "Văn bản chính"}]'::jsonb, 50) on conflict (number) do nothing;
