-- 202611282232_venue_default_group_migration.sql
-- Update stored hall template and event hall zones from SoNganh -> DaiBieuHaNoi.

update public.sce_tcsk_hall_templates
   set zones = (
     select jsonb_agg(
       case
         when z ->> 'assignedGroup' = 'SoNganh' then jsonb_set(z, '{assignedGroup}', '"DaiBieuHaNoi"'::jsonb)
         else z
       end
     )
     from jsonb_array_elements(zones) as z
   )
 where zones::text like '%"SoNganh"%';

update public.sce_tcsk_event_halls
   set zones = (
     select jsonb_agg(
       case
         when z ->> 'assignedGroup' = 'SoNganh' then jsonb_set(z, '{assignedGroup}', '"DaiBieuHaNoi"'::jsonb)
         else z
       end
     )
     from jsonb_array_elements(zones) as z
   )
 where zones::text like '%"SoNganh"%';
