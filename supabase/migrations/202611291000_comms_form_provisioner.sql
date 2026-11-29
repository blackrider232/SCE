-- Google Form auto-provisioner configuration (Admin-configured system-wide Apps Script Web App)
-- and edit URL storage per event form so staff can directly edit the registration link.

alter table public.sce_tcsk_rsvp_forms
  add column if not exists form_edit_url text check (form_edit_url is null or form_edit_url ~* '^https://');

create table if not exists public.sce_tcsk_form_provisioner (
  id uuid primary key default '00000000-0000-4000-8000-000000000001',
  web_app_url text check (web_app_url is null or web_app_url ~* '^https://script\.google\.com/'),
  shared_secret text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

select tcsk.register_table('public.sce_tcsk_form_provisioner', 'comms', 'global', 'comms.mailboxes.read', 'comms.mailboxes.admin');
