-- 202611282231_directory_seven_groups.sql
-- Migrate sce_tcsk_master_contacts to 7 organization-based groups (no VIP division in CSDL)
-- and clear directory-level has_banquet.

do $$
declare c record;
begin
  for c in
    select conname
      from pg_constraint
     where conrelid = 'public.sce_tcsk_master_contacts'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%guest_group%'
  loop
    execute format('alter table public.sce_tcsk_master_contacts drop constraint if exists %I', c.conname);
  end loop;
end $$;

update public.sce_tcsk_master_contacts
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

update public.sce_tcsk_master_contacts
   set has_banquet = false
 where has_banquet = true;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sce_tcsk_master_contacts_guest_group_check2') then
    alter table public.sce_tcsk_master_contacts
      add constraint sce_tcsk_master_contacts_guest_group_check2
      check (guest_group in ('DaiBieuTW','DaiBieuTinh','DaiBieuHaNoi','DoanhNghiep','QuocTe','ChuyenGia','BaoChi'));
  end if;
end $$;
