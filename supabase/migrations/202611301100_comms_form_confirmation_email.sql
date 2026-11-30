-- Per-event toggle to automatically send a confirmation email to delegates
-- after they successfully submit the event's Google Form (via Apps Script onFormSubmit trigger).

alter table public.sce_tcsk_rsvp_forms
  add column if not exists send_confirmation_email boolean not null default false;
