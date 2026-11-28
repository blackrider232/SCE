-- 202611282230_guests_event_vip_and_groups.sql
-- Add per-event VIP flag (is_vip) on sce_tcsk_guests, migrate legacy VIP/SoNganh
-- rows to the 7 organization-based groups, and rebuild sce_tcsk_guest_roster.

alter table public.sce_tcsk_guests add column if not exists is_vip boolean not null default false;

do $$
declare c record;
begin
  for c in
    select conname
      from pg_constraint
     where conrelid = 'public.sce_tcsk_guests'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%guest_group%'
  loop
    execute format('alter table public.sce_tcsk_guests drop constraint if exists %I', c.conname);
  end loop;
end $$;

update public.sce_tcsk_guests
   set is_vip = true
 where guest_group = 'VIP';

update public.sce_tcsk_guests
   set guest_group = case
     when notes ilike '%Nguồn: Chuyên gia KT%' then 'ChuyenGia'
     when notes ilike '%Nguồn: ĐBTW%'
       or organization ~* '(Trung ương|Quốc hội|Chính phủ|Ủy viên Bộ Chính trị|Vụ quan hệ quốc tế|Bộ Công an|Bộ Công Thương|Bộ Tài chính|Bộ Nội vụ|Bộ Xây dựng|Bộ Nông nghiệp|Bộ Khoa học|Bộ Ngoại giao|Bộ Tư pháp|Bộ Văn hóa|Bộ Giáo dục|Bộ Y tế|Bộ Quốc phòng|Cục Thương mại điện tử|Viện quy hoạch đô thị nông thôn quốc gia)'
       then 'DaiBieuTW'
     when notes ilike '%Nguồn: ĐB Tỉnh/Thành%' or notes ilike '%Nguồn: Bí thư Tỉnh/Thành%'
       then 'DaiBieuTinh'
     else 'DaiBieuHaNoi'
   end
 where guest_group in ('VIP', 'SoNganh');

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sce_tcsk_guests_guest_group_check2') then
    alter table public.sce_tcsk_guests
      add constraint sce_tcsk_guests_guest_group_check2
      check (guest_group in ('DaiBieuTW','DaiBieuTinh','DaiBieuHaNoi','DoanhNghiep','QuocTe','ChuyenGia','BaoChi'));
  end if;
end $$;

drop view if exists public.sce_tcsk_guest_roster;
create view public.sce_tcsk_guest_roster with (security_invoker = true) as
  select g.*,
         s.seat_code,
         c.checked_in_at,
         c.gift_given_at
    from public.sce_tcsk_guests g
    left join public.sce_tcsk_seat_assignments s on s.event_id = g.event_id and s.guest_id = g.id
    left join public.sce_tcsk_checkins c on c.event_id = g.event_id and c.guest_id = g.id;
comment on view public.sce_tcsk_guest_roster is 'sce:owner=guests;view';
revoke all on public.sce_tcsk_guest_roster from anon;
grant select on public.sce_tcsk_guest_roster to authenticated;
