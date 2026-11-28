-- 202611081200_progress_step_assignees.sql
-- A step names the account that does it (assignee_user_id); the free-text
-- assignee stays as the display name. A chuyên viên's grant on the event
-- permissions becomes 'assigned' (0004, and 202611081210 for databases that
-- already ran 0004): department match, and the actor is a member of the event,
-- meaning its creator or the account of one of its steps. Members of an event
-- see it and work on it; everyone else in the department does not.
-- Idempotent: add column / index if not exists, create or replace, drop and
-- create the policies and the trigger.

alter table public.sce_tcsk_steps add column if not exists assignee_user_id uuid references public.sce_tcsk_profiles(id) on delete set null;
create index if not exists sce_tcsk_steps_assignee_idx on public.sce_tcsk_steps (assignee_user_id, event_id);

-- Steps assigned by name before this column: the one profile with that full
-- name (trimmed, case-insensitive) gets the step; ambiguous or unmatched names
-- stay unassigned. sce.restoring keeps version and updated_* as they were.
do $$
begin
  perform set_config('sce.restoring', 'on', true);
  update public.sce_tcsk_steps s
     set assignee_user_id = m.id
    from (
      select lower(trim(p.fullname)) as name, (array_agg(p.id))[1] as id
        from public.sce_tcsk_profiles p
       where trim(coalesce(p.fullname, '')) <> ''
         and p.status = 'active'
       group by lower(trim(p.fullname))
      having count(*) = 1
    ) m
   where s.assignee_user_id is null
     and lower(trim(s.assignee)) = m.name;
  perform set_config('sce.restoring', 'off', true);
end $$;

-- Who an event belongs to besides its departments. `creator` comes from the
-- row being checked, so an insert's WITH CHECK sees the new event's creator.
create or replace function tcsk.is_event_member(eid uuid, creator uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid is not null and (
    creator = uid
    or exists (select 1 from public.sce_tcsk_steps s where s.event_id = eid and s.assignee_user_id = uid)
  )
$$;

-- tcsk.can_on_departments for an event: the same department rule, and the
-- 'assigned' grant also needs the actor to be a member of the event.
create or replace function tcsk.can_on_event(perm text, eid uuid, creator uuid, lead text, supporting text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.aal_ok() and case tcsk.grant_for(perm)
    when 'all' then true
    when 'department' then tcsk.actor_department() is not null
                       and (tcsk.actor_department() = lead or tcsk.actor_department() = any(coalesce(supporting, '{}')))
    when 'assigned' then tcsk.actor_department() is not null
                     and (tcsk.actor_department() = lead or tcsk.actor_department() = any(coalesce(supporting, '{}')))
                     and tcsk.is_event_member(eid, creator, auth.uid())
    else false
  end
$$;

create or replace function tcsk.has_event_perm(perm text, eid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sce_tcsk_events e
     where e.id = eid
       and (e.deleted_at is null or tcsk.actor_role() = 'admin')
       and tcsk.can_on_event(perm, e.id, e.created_by, e.department, e.supporting_departments)
  )
$$;

drop policy if exists sce_read on public.sce_tcsk_events;
create policy sce_read on public.sce_tcsk_events for select to authenticated using (
  case when deleted_at is null
       then tcsk.can_on_event('progress.read', id, created_by, department, supporting_departments)
       else tcsk.can_on_departments('progress.delete', department, '{}')
  end);
drop policy if exists sce_insert on public.sce_tcsk_events;
create policy sce_insert on public.sce_tcsk_events for insert to authenticated with check (
  deleted_at is null and tcsk.can_on_event('progress.create', id, created_by, department, '{}'));
drop policy if exists sce_update on public.sce_tcsk_events;
create policy sce_update on public.sce_tcsk_events for update to authenticated
  using (tcsk.can_on_event('progress.write', id, created_by, department, '{}'))
  with check (tcsk.can_on_event('progress.write', id, created_by, department, '{}')
              and (deleted_at is null or tcsk.can_on_departments('progress.delete', department, '{}')));

-- Under an 'assigned' grant a step's done state and its account are not the
-- actor's to change, except ticking off a step assigned to them. Inserting or
-- deleting a done or assigned step changes them too. progress.setStepDone and
-- the other step commands check the same rule (server/commands.ts).
create or replace function tcsk.steps_guard_assigned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tcsk.grant_for('progress.write') <> 'assigned' then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' and (new.assignee_user_id is not null or new.completed_at is not null) then
    raise exception 'only the department assigns or completes a new step' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' and (old.assignee_user_id is not null or old.completed_at is not null) then
    raise exception 'an assigned or completed step is deleted by the department' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.assignee_user_id is distinct from old.assignee_user_id or new.assignee is distinct from old.assignee then
      raise exception 'only the department reassigns a step' using errcode = '42501';
    end if;
    if (new.completed_at is distinct from old.completed_at or new.completed_by is distinct from old.completed_by)
       and old.assignee_user_id is distinct from auth.uid() then
      raise exception 'a chuyên viên completes only the steps assigned to them' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists sce_tcsk_steps_guard_assigned on public.sce_tcsk_steps;
create trigger sce_tcsk_steps_guard_assigned before insert or update or delete on public.sce_tcsk_steps
  for each row execute function tcsk.steps_guard_assigned();

-- The accounts a step of these events can be given: the active accounts of each
-- event's lead and supporting departments, for whoever assigns steps there. Only
-- id, name and department, so it opens no more than core.users.read keeps closed.
create or replace function public.sce_tcsk_event_officers(event_ids uuid[]) returns table (id uuid, name text, department text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(trim(p.fullname), ''), p.email), p.department
    from public.sce_tcsk_profiles p
   where p.status = 'active'
     and tcsk.grant_for('progress.write') in ('all', 'department')
     and exists (
       select 1 from public.sce_tcsk_events e
        where e.id = any(event_ids)
          and e.deleted_at is null
          and (p.department = e.department or p.department = any(coalesce(e.supporting_departments, '{}')))
          and tcsk.has_event_perm('progress.write', e.id)
     )
$$;
revoke all on function public.sce_tcsk_event_officers(uuid[]) from public, anon;
grant execute on function public.sce_tcsk_event_officers(uuid[]) to authenticated;

revoke all on function tcsk.is_event_member(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function tcsk.can_on_event(text, uuid, uuid, text, text[]) from public, anon;
revoke all on function tcsk.steps_guard_assigned() from public, anon, authenticated;
grant execute on function tcsk.can_on_event(text, uuid, uuid, text, text[]) to authenticated;
