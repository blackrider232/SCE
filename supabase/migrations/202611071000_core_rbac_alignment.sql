-- Converge account roles, first-account setup and the current role matrix.

do $$
declare constraint_row record;
begin
  for constraint_row in
    select conname
      from pg_constraint
     where conrelid = 'public.sce_tcsk_profiles'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.sce_tcsk_profiles drop constraint %I', constraint_row.conname);
  end loop;
end $$;

update public.sce_tcsk_profiles
   set role = case
     when role = 'team_lead' then 'dept_leader'
     when role in ('admin', 'leader', 'dept_leader', 'user') then role
     else 'user'
   end,
       department = case
         when role = 'admin' then null
         when role in ('leader') then 'Ban Giám đốc'
         when role in ('team_lead', 'dept_leader', 'user') and department in (
           'Phòng Hành chính - Tổ chức', 'Phòng Phát triển doanh nghiệp', 'Phòng Xúc tiến đầu tư', 'Phòng Tư vấn doanh nghiệp'
         ) then department
         else 'Phòng Xúc tiến đầu tư'
       end;

alter table public.sce_tcsk_profiles
  add constraint sce_tcsk_profiles_role_check2 check (role in ('admin','leader','dept_leader','user'));

alter table public.sce_tcsk_profiles drop constraint if exists sce_tcsk_profiles_active_scope_check;
alter table public.sce_tcsk_profiles add constraint sce_tcsk_profiles_active_scope_check check (
  status <> 'active'
  or (role = 'admin' and department is null)
  or (role = 'leader' and department = 'Ban Giám đốc')
  or (role in ('dept_leader','user') and department in (
    'Phòng Hành chính - Tổ chức', 'Phòng Phát triển doanh nghiệp', 'Phòng Xúc tiến đầu tư', 'Phòng Tư vấn doanh nghiệp'
  ))
);

create or replace function tcsk.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare first_account boolean;
begin
  perform pg_advisory_xact_lock(20761107, 1);
  select not exists (select 1 from public.sce_tcsk_profiles) into first_account;

  insert into public.sce_tcsk_profiles (id, email, fullname, role, department, status)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'fullname'), ''),
             nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
             split_part(new.email, '@', 1)),
    case when first_account then 'admin' else 'user' end,
    case when first_account then null else (
      select d.name from public.sce_tcsk_departments d
       where d.name = new.raw_user_meta_data ->> 'department' and d.self_registerable
    ) end,
    case when first_account then 'active' else 'pending' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function tcsk.sync_bid_owner_after_profile_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fullname is distinct from old.fullname or new.department is distinct from old.department then
    perform tcsk.bid_sync_owner_profile(new.id, new.fullname, new.department);
  end if;
  return new;
end $$;

revoke all on function tcsk.sync_bid_owner_after_profile_change() from public, anon, authenticated;
drop trigger if exists sce_tcsk_bid_owner_profile_sync on public.sce_tcsk_profiles;
create trigger sce_tcsk_bid_owner_profile_sync after update of fullname, department on public.sce_tcsk_profiles
  for each row execute function tcsk.sync_bid_owner_after_profile_change();

-- Keep account scope canonical at the database boundary as well as in forms.
create or replace function public.sce_tcsk_set_profile_role_v2(id uuid, role text, department text) returns void
language plpgsql security definer set search_path = '' as $$
declare old_role text; old_department text; next_department text; who text;
begin
  perform tcsk.assert_users_manage();
  if role not in ('admin','leader','dept_leader','user') then raise exception 'invalid role' using errcode = '22023'; end if;
  next_department := case when role = 'admin' then null when role = 'leader' then 'Ban Giám đốc' else department end;
  if role in ('user','dept_leader') and not exists (
    select 1 from public.sce_tcsk_departments d where d.name = next_department and d.self_registerable
  ) then raise exception 'specialist department required' using errcode = '22023'; end if;
  select p.role, p.department, format('%s <%s>', p.fullname, p.email) into old_role, old_department, who
    from public.sce_tcsk_profiles p where p.id = sce_tcsk_set_profile_role_v2.id for update;
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;
  update public.sce_tcsk_profiles p set role = sce_tcsk_set_profile_role_v2.role, department = next_department
   where p.id = sce_tcsk_set_profile_role_v2.id;
  perform tcsk.assert_admin_remains();
  perform public.sce_tcsk_write_audit('PHÂN QUYỀN TÀI KHOẢN',
    format('%s: %s, %s → %s, %s', who, tcsk.role_label(old_role), coalesce(old_department, '(toàn trung tâm)'), tcsk.role_label(role), coalesce(next_department, '(toàn trung tâm)')),
    null, 'profile', id::text);
end $$;

-- Keep the earlier RPC callable for older clients, but route it through the
-- canonical role/department rules instead of leaving a scope bypass.
create or replace function public.sce_tcsk_set_profile_role(id uuid, role text) returns void
language plpgsql security definer set search_path = '' as $$
declare current_department text;
begin
  select p.department into current_department from public.sce_tcsk_profiles p where p.id = sce_tcsk_set_profile_role.id;
  if role in ('user','dept_leader') and not exists (
    select 1 from public.sce_tcsk_departments d where d.name = current_department and d.self_registerable
  ) then current_department := 'Phòng Xúc tiến đầu tư'; end if;
  perform public.sce_tcsk_set_profile_role_v2(id, role, current_department);
end $$;

create or replace function public.sce_tcsk_set_profile_department(id uuid, department text) returns void
language plpgsql security definer set search_path = '' as $$
declare who text; old_department text; target_role text;
begin
  perform tcsk.assert_users_manage();
  if not exists (select 1 from public.sce_tcsk_departments d where d.name = department and d.self_registerable) then
    raise exception 'specialist department required' using errcode = '22023';
  end if;
  select format('%s <%s>', p.fullname, p.email), p.department, p.role into who, old_department, target_role
    from public.sce_tcsk_profiles p where p.id = sce_tcsk_set_profile_department.id for update;
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;
  if target_role not in ('user','dept_leader') then raise exception 'department fixed by role' using errcode = '22023'; end if;
  update public.sce_tcsk_profiles p set department = sce_tcsk_set_profile_department.department where p.id = sce_tcsk_set_profile_department.id;
  perform public.sce_tcsk_write_audit('CHUYỂN PHÒNG BAN',
    format('%s: %s → %s', who, coalesce(old_department, '(chưa có)'), department), null, 'profile', id::text);
end $$;

create or replace function public.sce_tcsk_admit_profile(id uuid, role text, department text) returns void
language plpgsql security definer set search_path = '' as $$
declare who text; next_department text; current_status text;
begin
  perform tcsk.assert_users_manage();
  if role not in ('admin','leader','dept_leader','user') then raise exception 'invalid role' using errcode = '22023'; end if;
  next_department := case when role = 'admin' then null when role = 'leader' then 'Ban Giám đốc' else department end;
  if role in ('user','dept_leader') and not exists (
    select 1 from public.sce_tcsk_departments d where d.name = next_department and d.self_registerable
  ) then raise exception 'specialist department required' using errcode = '22023'; end if;
  select format('%s <%s>', p.fullname, p.email), p.status into who, current_status
    from public.sce_tcsk_profiles p where p.id = sce_tcsk_admit_profile.id for update;
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;
  if current_status <> 'pending' then raise exception 'not_pending' using errcode = '23514'; end if;
  update public.sce_tcsk_profiles p set role = sce_tcsk_admit_profile.role, department = next_department, status = 'active'
   where p.id = sce_tcsk_admit_profile.id;
  perform tcsk.assert_admin_remains();
  perform public.sce_tcsk_write_audit('TẠO TÀI KHOẢN',
    format('%s, %s, %s', who, tcsk.role_label(role), coalesce(next_department, '(toàn trung tâm)')), null, 'profile', id::text);
end $$;

revoke all on function public.sce_tcsk_set_profile_role_v2(uuid, text, text) from public, anon;
grant execute on function public.sce_tcsk_set_profile_role_v2(uuid, text, text) to authenticated;

create or replace function public.sce_tcsk_delete_profile(profile_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare who text; target_role text;
begin
  perform tcsk.assert_users_manage();
  if profile_id = auth.uid() then raise exception 'cannot_delete_self' using errcode = '23514'; end if;
  select format('%s <%s>', p.fullname, p.email), p.role into who, target_role
    from public.sce_tcsk_profiles p where p.id = profile_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.sce_tcsk_write_audit('XÓA TÀI KHOẢN', format('%s (%s)', who, tcsk.role_label(target_role)), null, 'profile', profile_id::text);
  delete from auth.users where id = profile_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform tcsk.assert_admin_remains();
end $$;
revoke all on function public.sce_tcsk_delete_profile(uuid) from public, anon;
grant execute on function public.sce_tcsk_delete_profile(uuid) to authenticated;

insert into public.sce_tcsk_role_permissions (permission, role, grant_level, scope, requires_aal2) values
  ('core.settings.edit', 'admin', 'all', 'global', false),
  ('core.settings.edit', 'leader', 'none', 'global', false),
  ('core.settings.edit', 'dept_leader', 'none', 'global', false),
  ('core.settings.edit', 'user', 'none', 'global', false),
  ('core.users.read', 'admin', 'all', 'global', false),
  ('core.users.read', 'leader', 'none', 'global', false),
  ('core.users.read', 'dept_leader', 'none', 'global', false),
  ('core.users.read', 'user', 'none', 'global', false),
  ('core.backups.create', 'admin', 'all', 'global', false),
  ('core.backups.create', 'leader', 'none', 'global', false),
  ('core.backups.create', 'dept_leader', 'none', 'global', false),
  ('core.backups.create', 'user', 'none', 'global', false),
  ('core.holidays.edit', 'admin', 'all', 'global', false),
  ('core.holidays.edit', 'leader', 'none', 'global', false),
  ('core.holidays.edit', 'dept_leader', 'none', 'global', false),
  ('core.holidays.edit', 'user', 'none', 'global', false),
  ('bidding.view', 'admin', 'all', 'global', false),
  ('bidding.view', 'leader', 'all', 'global', false),
  ('bidding.view', 'dept_leader', 'department', 'global', false),
  ('bidding.view', 'user', 'none', 'global', false),
  ('bidding.work', 'admin', 'all', 'global', false),
  ('bidding.work', 'leader', 'none', 'global', false),
  ('bidding.work', 'dept_leader', 'none', 'global', false),
  ('bidding.work', 'user', 'all', 'global', false),
  ('bidding.manage', 'admin', 'all', 'global', false),
  ('bidding.manage', 'leader', 'none', 'global', false),
  ('bidding.manage', 'dept_leader', 'none', 'global', false),
  ('bidding.manage', 'user', 'none', 'global', false),
  ('bidding.templates', 'admin', 'all', 'global', false),
  ('bidding.templates', 'leader', 'none', 'global', false),
  ('bidding.templates', 'dept_leader', 'none', 'global', false),
  ('bidding.templates', 'user', 'none', 'global', false),
  ('bidding.activity.read', 'admin', 'all', 'global', false),
  ('bidding.activity.read', 'leader', 'all', 'global', false),
  ('bidding.activity.read', 'dept_leader', 'department', 'global', false),
  ('bidding.activity.read', 'user', 'none', 'global', false)
on conflict (permission, role) do update set
  grant_level = excluded.grant_level,
  scope = excluded.scope,
  requires_aal2 = excluded.requires_aal2;
