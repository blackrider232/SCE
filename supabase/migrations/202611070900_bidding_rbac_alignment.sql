-- Row-level bidding access. The server command checks remain useful for clear
-- errors, while these policies also protect direct authenticated API calls.

create or replace function tcsk.bid_mission_department(target_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(m.department, owner_profile.department)
    from public.sce_tcsk_bid_missions m
    left join public.sce_tcsk_profiles owner_profile on owner_profile.id = m.owner_user_id
   where m.id = target_id
$$;

create or replace function tcsk.bid_package_department(target_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(p.department, owner_profile.department, m.department, mission_owner.department)
    from public.sce_tcsk_bid_packages p
    join public.sce_tcsk_bid_missions m on m.id = p.mission_id
    left join public.sce_tcsk_profiles owner_profile on owner_profile.id = p.owner_user_id
    left join public.sce_tcsk_profiles mission_owner on mission_owner.id = m.owner_user_id
   where p.id = target_id
$$;

update public.sce_tcsk_bid_missions m
   set department = coalesce(m.department, owner_profile.department)
  from public.sce_tcsk_profiles owner_profile
 where owner_profile.id = m.owner_user_id and m.department is null and owner_profile.department is not null;
update public.sce_tcsk_bid_packages p
   set department = coalesce(
     (select owner_profile.department from public.sce_tcsk_profiles owner_profile where owner_profile.id = p.owner_user_id),
     (select m.department from public.sce_tcsk_bid_missions m where m.id = p.mission_id),
     (select mission_owner.department from public.sce_tcsk_bid_missions m join public.sce_tcsk_profiles mission_owner on mission_owner.id = m.owner_user_id where m.id = p.mission_id)
   )
 where p.department is null and coalesce(
     (select owner_profile.department from public.sce_tcsk_profiles owner_profile where owner_profile.id = p.owner_user_id),
     (select m.department from public.sce_tcsk_bid_missions m where m.id = p.mission_id),
     (select mission_owner.department from public.sce_tcsk_bid_missions m join public.sce_tcsk_profiles mission_owner on mission_owner.id = m.owner_user_id where m.id = p.mission_id)
   ) is not null;

create or replace function tcsk.bid_can_read_mission(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.aal_ok() and exists (
    select 1
      from public.sce_tcsk_bid_missions m
     where m.id = target_id
       and case tcsk.grant_for('bidding.view')
         when 'all' then true
         when 'department' then m.owner_user_id = auth.uid()
           or tcsk.bid_mission_department(m.id) = tcsk.actor_department()
           or exists (
             select 1 from public.sce_tcsk_bid_packages p
              where p.mission_id = m.id
                and (p.owner_user_id = auth.uid() or tcsk.bid_package_department(p.id) = tcsk.actor_department())
           )
         else tcsk.has_perm('bidding.work') and (
           m.owner_user_id = auth.uid()
           or exists (select 1 from public.sce_tcsk_bid_packages p where p.mission_id = m.id and p.owner_user_id = auth.uid())
         )
       end
  )
$$;

create or replace function tcsk.bid_can_read_package(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.aal_ok() and exists (
    select 1
      from public.sce_tcsk_bid_packages p
     where p.id = target_id
       and case tcsk.grant_for('bidding.view')
         when 'all' then true
         when 'department' then p.owner_user_id = auth.uid() or tcsk.bid_package_department(p.id) = tcsk.actor_department()
         else tcsk.has_perm('bidding.work') and p.owner_user_id = auth.uid()
       end
  )
$$;

create or replace function tcsk.bid_can_edit_mission(owner_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.has_perm('bidding.manage')
      or (tcsk.has_perm('bidding.work') and owner_id = auth.uid())
$$;

create or replace function tcsk.bid_can_create_mission(owner_id uuid, department text) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.has_perm('bidding.manage')
      or (tcsk.has_perm('bidding.work') and owner_id = auth.uid() and department is not distinct from tcsk.actor_department())
$$;

create or replace function tcsk.bid_can_edit_package(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.has_perm('bidding.manage') or (
    tcsk.has_perm('bidding.work') and exists (
      select 1 from public.sce_tcsk_bid_packages p
       where p.id = target_id and p.owner_user_id = auth.uid()
         and tcsk.bid_package_department(p.id) is not distinct from tcsk.actor_department()
    )
  )
$$;

create or replace function tcsk.bid_can_edit_new_package(owner_id uuid, department text, mission_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.has_perm('bidding.manage') or (
    tcsk.has_perm('bidding.work') and owner_id = auth.uid()
      and department is not distinct from tcsk.actor_department()
      and tcsk.bid_can_read_mission(mission_id)
  )
$$;

create or replace function tcsk.bid_can_delete_mission(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.has_perm('bidding.manage') or (
    exists (
      select 1 from public.sce_tcsk_bid_missions m
       where m.id = target_id and tcsk.has_perm('bidding.work') and m.owner_user_id = auth.uid()
    )
    and not exists (
      select 1 from public.sce_tcsk_bid_packages p
       where p.mission_id = target_id and not tcsk.bid_can_edit_package(p.id)
    )
  )
$$;

create or replace function tcsk.bid_can_read_step(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sce_tcsk_bid_steps s where s.id = target_id and tcsk.bid_can_read_package(s.package_id)
  )
$$;

create or replace function tcsk.bid_can_edit_step(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sce_tcsk_bid_steps s where s.id = target_id and tcsk.bid_can_edit_package(s.package_id)
  )
$$;

create or replace function tcsk.bid_can_read_activity(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select tcsk.aal_ok() and exists (
    select 1 from public.sce_tcsk_bid_packages p
     where p.id = target_id
       and case tcsk.grant_for('bidding.activity.read')
         when 'all' then true
         when 'department' then tcsk.bid_package_department(p.id) = tcsk.actor_department() or p.owner_user_id = auth.uid()
         else false
       end
  )
$$;

create or replace function tcsk.bid_sync_owner_profile(profile_id uuid, full_name text, department text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.sce_tcsk_bid_missions
     set owner_name = full_name, department = bid_sync_owner_profile.department
   where owner_user_id = profile_id;
  update public.sce_tcsk_bid_packages
     set owner_name = full_name, department = bid_sync_owner_profile.department
   where owner_user_id = profile_id;
end $$;

create or replace function tcsk.bid_guard_step_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.template_form is distinct from old.template_form and not tcsk.has_perm('bidding.templates') then
    raise exception 'bidding template permission required' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.sce_tcsk_bid_steps previous
     where previous.package_id = new.package_id and previous.sort < new.sort and not previous.completed
  ) and (
    (new.completed and not old.completed)
    or exists (
      select 1
        from jsonb_array_elements(new.sub_tasks) next_task(value)
       where next_task.value ->> 'done' = 'true'
         and not exists (
           select 1 from jsonb_array_elements(old.sub_tasks) old_task(value)
            where old_task.value ->> 'id' = next_task.value ->> 'id'
              and old_task.value ->> 'done' = 'true'
         )
    )
  ) then
    raise exception 'complete previous bidding steps first' using errcode = '23514';
  end if;
  if old.completed and not new.completed and exists (
    select 1 from public.sce_tcsk_bid_steps later
     where later.package_id = new.package_id and later.sort > new.sort and later.completed
  ) then
    raise exception 'reopen later bidding steps first' using errcode = '23514';
  end if;
  return new;
end $$;

create or replace function tcsk.bid_guard_step_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare expected_form jsonb;
begin
  if exists (
    select 1 from public.sce_tcsk_bid_steps previous
     where previous.package_id = new.package_id and previous.sort < new.sort and not previous.completed
  ) and (
    new.completed or exists (
      select 1 from jsonb_array_elements(new.sub_tasks) task(value) where task.value ->> 'done' = 'true'
    )
  ) then
    raise exception 'complete previous bidding steps first' using errcode = '23514';
  end if;
  if new.template_form is not null and not tcsk.has_perm('bidding.templates') then
    select proc.steps -> ((new.sort / 10)::integer - 1) -> 'templateForm' into expected_form
      from public.sce_tcsk_bid_packages pkg
      join public.sce_tcsk_bid_processes proc on proc.title = pkg.process_title
     where pkg.id = new.package_id and new.sort > 0 and new.sort % 10 = 0;
    if expected_form is distinct from new.template_form then
      raise exception 'bidding template permission required' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

revoke all on function tcsk.bid_can_read_mission(uuid) from public, anon;
revoke all on function tcsk.bid_mission_department(uuid) from public, anon, authenticated;
revoke all on function tcsk.bid_package_department(uuid) from public, anon, authenticated;
revoke all on function tcsk.bid_can_read_package(uuid) from public, anon;
revoke all on function tcsk.bid_can_edit_mission(uuid) from public, anon;
revoke all on function tcsk.bid_can_create_mission(uuid, text) from public, anon;
revoke all on function tcsk.bid_can_edit_package(uuid) from public, anon;
revoke all on function tcsk.bid_can_edit_new_package(uuid, text, uuid) from public, anon;
revoke all on function tcsk.bid_can_delete_mission(uuid) from public, anon;
revoke all on function tcsk.bid_can_read_step(uuid) from public, anon;
revoke all on function tcsk.bid_can_edit_step(uuid) from public, anon;
revoke all on function tcsk.bid_can_read_activity(uuid) from public, anon;
revoke all on function tcsk.bid_sync_owner_profile(uuid, text, text) from public, anon, authenticated;
revoke all on function tcsk.bid_guard_step_update() from public, anon, authenticated;
revoke all on function tcsk.bid_guard_step_insert() from public, anon, authenticated;
grant execute on function tcsk.bid_can_read_mission(uuid) to authenticated;
grant execute on function tcsk.bid_can_read_package(uuid) to authenticated;
grant execute on function tcsk.bid_can_edit_mission(uuid) to authenticated;
grant execute on function tcsk.bid_can_create_mission(uuid, text) to authenticated;
grant execute on function tcsk.bid_can_edit_package(uuid) to authenticated;
grant execute on function tcsk.bid_can_edit_new_package(uuid, text, uuid) to authenticated;
grant execute on function tcsk.bid_can_delete_mission(uuid) to authenticated;
grant execute on function tcsk.bid_can_read_step(uuid) to authenticated;
grant execute on function tcsk.bid_can_edit_step(uuid) to authenticated;
grant execute on function tcsk.bid_can_read_activity(uuid) to authenticated;

drop policy if exists sce_read on public.sce_tcsk_bid_missions;
drop policy if exists sce_insert on public.sce_tcsk_bid_missions;
drop policy if exists sce_update on public.sce_tcsk_bid_missions;
drop policy if exists sce_delete on public.sce_tcsk_bid_missions;
create policy sce_read on public.sce_tcsk_bid_missions for select to authenticated using (tcsk.bid_can_read_mission(id));
create policy sce_insert on public.sce_tcsk_bid_missions for insert to authenticated with check (tcsk.bid_can_create_mission(owner_user_id, department));
create policy sce_update on public.sce_tcsk_bid_missions for update to authenticated
  using (tcsk.bid_can_edit_mission(owner_user_id))
  with check (tcsk.bid_can_create_mission(owner_user_id, department));
create policy sce_delete on public.sce_tcsk_bid_missions for delete to authenticated using (tcsk.bid_can_delete_mission(id));

drop policy if exists sce_read on public.sce_tcsk_bid_packages;
drop policy if exists sce_insert on public.sce_tcsk_bid_packages;
drop policy if exists sce_update on public.sce_tcsk_bid_packages;
drop policy if exists sce_delete on public.sce_tcsk_bid_packages;
create policy sce_read on public.sce_tcsk_bid_packages for select to authenticated using (tcsk.bid_can_read_package(id));
create policy sce_insert on public.sce_tcsk_bid_packages for insert to authenticated with check (tcsk.bid_can_edit_new_package(owner_user_id, department, mission_id));
create policy sce_update on public.sce_tcsk_bid_packages for update to authenticated
  using (tcsk.bid_can_edit_package(id))
  with check (tcsk.bid_can_edit_new_package(owner_user_id, department, mission_id));
create policy sce_delete on public.sce_tcsk_bid_packages for delete to authenticated using (tcsk.bid_can_edit_package(id));

drop policy if exists sce_read on public.sce_tcsk_bid_steps;
drop policy if exists sce_insert on public.sce_tcsk_bid_steps;
drop policy if exists sce_update on public.sce_tcsk_bid_steps;
drop policy if exists sce_delete on public.sce_tcsk_bid_steps;
create policy sce_read on public.sce_tcsk_bid_steps for select to authenticated using (tcsk.bid_can_read_step(id));
create policy sce_insert on public.sce_tcsk_bid_steps for insert to authenticated with check (tcsk.bid_can_edit_package(package_id));
create policy sce_update on public.sce_tcsk_bid_steps for update to authenticated
  using (tcsk.bid_can_edit_step(id)) with check (tcsk.bid_can_edit_package(package_id));
create policy sce_delete on public.sce_tcsk_bid_steps for delete to authenticated using (tcsk.bid_can_edit_step(id));

drop policy if exists sce_read on public.sce_tcsk_bid_activity;
drop policy if exists sce_insert on public.sce_tcsk_bid_activity;
create policy sce_read on public.sce_tcsk_bid_activity for select to authenticated using (tcsk.bid_can_read_activity(package_id));
create policy sce_insert on public.sce_tcsk_bid_activity for insert to authenticated with check (tcsk.bid_can_edit_package(package_id));

drop trigger if exists sce_tcsk_bid_step_guard on public.sce_tcsk_bid_steps;
create trigger sce_tcsk_bid_step_guard before update on public.sce_tcsk_bid_steps
  for each row execute function tcsk.bid_guard_step_update();
drop trigger if exists sce_tcsk_bid_step_insert_guard on public.sce_tcsk_bid_steps;
create trigger sce_tcsk_bid_step_insert_guard before insert on public.sce_tcsk_bid_steps
  for each row execute function tcsk.bid_guard_step_insert();
