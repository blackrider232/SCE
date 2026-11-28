-- 202611081210_core_assigned_grant.sql
-- The 'assigned' grant level (core/permissions GRANTS): department match and
-- membership of the event (tcsk.can_on_event, 202611081200). A chuyên viên
-- holds it on every event permission it held by department. 0004 widens the
-- check and seeds these rows on a fresh database; this file does the same
-- where 0004 already ran. The audit writer re-checks the grant of every
-- command's row, so it learns the level too: the actor must be a member of
-- the row's event. Any later migration that redefines this writer must keep
-- the 'assigned' branch, or every chuyên viên command fails at its audit row.
-- Idempotent: drop and add the constraint, upsert, create or replace.

alter table public.sce_tcsk_role_permissions drop constraint if exists sce_tcsk_role_permissions_grant_level_check;
alter table public.sce_tcsk_role_permissions add constraint sce_tcsk_role_permissions_grant_level_check
  check (grant_level in ('all', 'department', 'assigned', 'none'));

insert into public.sce_tcsk_role_permissions (permission, role, grant_level, scope, requires_aal2) values
  ('progress.read', 'user', 'assigned', 'event', false),
  ('progress.write', 'user', 'assigned', 'event', false),
  ('progress.create', 'user', 'assigned', 'event', false),
  ('guests.read', 'user', 'assigned', 'event', false),
  ('guests.write', 'user', 'assigned', 'event', false),
  ('venue.seating.read', 'user', 'assigned', 'event', false),
  ('venue.seating.write', 'user', 'assigned', 'event', false),
  ('venue.booths.read', 'user', 'assigned', 'event', false),
  ('venue.booths.write', 'user', 'assigned', 'event', false),
  ('comms.read', 'user', 'assigned', 'event', false),
  ('comms.send', 'user', 'assigned', 'event', false),
  ('comms.rsvp.manage', 'user', 'assigned', 'event', false),
  ('live.read', 'user', 'assigned', 'event', false),
  ('live.checkin', 'user', 'assigned', 'event', false),
  ('live.manage', 'user', 'assigned', 'event', false),
  ('reports.read', 'user', 'assigned', 'event', false),
  ('reports.write', 'user', 'assigned', 'event', false)
on conflict (permission, role) do update
  set grant_level = excluded.grant_level,
      scope = excluded.scope,
      requires_aal2 = excluded.requires_aal2;

create or replace function public.sce_tcsk_audit_command(
  actor_id uuid, actor_aal text, command text, perm text, action text, summary text,
  event_id uuid default null, entity text default null, entity_id text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  feature text := split_part(command, '.', 1);
  clean_action text := tcsk.audit_text(action);
  clean_entity text := tcsk.audit_text(entity);
  actor record;
  rule record;
  ev record;
  allowed boolean;
begin
  if actor_id is null or actor_aal is null or command is null or perm is null or clean_action is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if clean_action !~ '^[0-9A-Za-zÀ-ÃÈ-ÊÌÍÒ-ÕÙÚÝà-ãè-êìíò-õùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ /().,:;''"&+%#?!-]+$'
     or clean_entity !~ '^[A-Za-z0-9_.-]+$' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(feature in ('', 'core') or split_part(command, '.', 2) = '' or actor_aal not in ('aal1', 'aal2')
     or (split_part(perm, '.', 1) <> feature and (command, perm) not in (('directory.importToEvent', 'guests.write')))
     or coalesce(lower(clean_entity), '') in ('profile', 'backup', 'settings', 'holidays')
     or lower(clean_action) in (select lower(a) from unnest(array[
          'CẬP NHẬT THAM SỐ HỆ THỐNG', 'CẬP NHẬT NGÀY NGHỈ LỄ', 'CẬP NHẬT HỒ SƠ', 'PHÂN QUYỀN TÀI KHOẢN', 'CHUYỂN PHÒNG BAN',
          'DUYỆT/MỞ KHÓA TÀI KHOẢN', 'KHÓA TÀI KHOẢN', 'TẠO TÀI KHOẢN', 'TẠO BẢN SAO LƯU', 'KHÔI PHỤC SAO LƯU',
          'TẢI BẢN SAO LƯU', 'KHỞI TẠO QUẢN TRỊ VIÊN', 'CHẠY TÁC VỤ HỆ THỐNG']) a), true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select p.role, p.department, p.email into actor
    from public.sce_tcsk_profiles p where p.id = sce_tcsk_audit_command.actor_id and p.status = 'active';
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if actor_aal <> 'aal2' and tcsk.mfa_enforced() and (actor.role in ('admin', 'leader')
      or exists (select 1 from auth.mfa_factors f where f.user_id = sce_tcsk_audit_command.actor_id and f.status = 'verified')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select rp.scope, case when rp.requires_aal2 and actor_aal <> 'aal2' then 'none' else rp.grant_level end as level into rule
    from public.sce_tcsk_role_permissions rp where rp.permission = perm and rp.role = actor.role;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if sce_tcsk_audit_command.event_id is null then
    allowed := rule.scope = 'global' and rule.level = 'all';
  else
    select e.department, e.supporting_departments, e.created_by into ev from public.sce_tcsk_events e where e.id = sce_tcsk_audit_command.event_id;
    allowed := found and rule.scope = 'event' and (rule.level = 'all' or (rule.level in ('department', 'assigned') and actor.department is not null
               and (actor.department = ev.department or actor.department = any(coalesce(ev.supporting_departments, '{}')))
               and (rule.level = 'department' or tcsk.is_event_member(sce_tcsk_audit_command.event_id, ev.created_by, sce_tcsk_audit_command.actor_id))));
  end if;
  if not coalesce(allowed, false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.sce_tcsk_audit_logs (actor_id, actor_email, action, summary, event_id, entity, entity_id)
  values (sce_tcsk_audit_command.actor_id, actor.email, left(clean_action, 120), left(summary, 2000),
          sce_tcsk_audit_command.event_id, clean_entity, sce_tcsk_audit_command.entity_id);
end $$;

revoke all on function public.sce_tcsk_audit_command(uuid, text, text, text, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.sce_tcsk_audit_command(uuid, text, text, text, text, text, uuid, text, text) to service_role;
