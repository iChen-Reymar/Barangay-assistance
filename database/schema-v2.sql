-- Barangay Assistance typed-schema companion migration (V2)
--
-- RUN THIS ONLY AFTER taking a Supabase backup. This migration is safe for an
-- existing production project: it does NOT drop, rename, or change the current
-- text identifiers used by the deployed application. It adds typed UUID and
-- date/timestamp columns beside them, backfills values that can be parsed
-- safely. The deployed application continues writing the legacy columns until
-- its API mappings are upgraded to write the V2 companion fields as well.
--
-- Why text IDs remain: current application IDs include REQ-<uuid>, ASST-1, and
-- requestId:memberId. Those are valid business references but not PostgreSQL
-- UUIDs. `internal_id` is the database UUID; the existing `id` is the stable
-- application/reference identifier until a future API migration is deployed.

begin;

create extension if not exists pgcrypto;

create or replace function public.try_iso_date(value text)
returns date
language plpgsql
immutable
set search_path = public
as $$
begin
  if value is null or btrim(value) !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return btrim(value)::date;
exception when others then
  return null;
end
$$;

create or replace function public.try_iso_timestamp(value text)
returns timestamptz
language plpgsql
stable
set search_path = public
as $$
begin
  if value is null or btrim(value) = '' then return null; end if;
  return btrim(value)::timestamptz;
exception when others then
  return null;
end
$$;

-- Each existing text-ID table receives a database UUID. The text id remains
-- unique and is still used by the current application and existing foreign keys.
alter table public.users add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.associations add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.association_profiles add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.association_members add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.member_documents add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.aid_records add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.beneficiaries add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.assistance_programs add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.assistance_requests add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.request_documents add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.qualification_checks add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.request_decisions add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.generated_assistance_list add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.priority_list add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.audit_logs add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.report_history add column if not exists internal_id uuid not null default gen_random_uuid();
alter table public.notifications add column if not exists internal_id uuid not null default gen_random_uuid();

-- Supabase Auth IDs are UUIDs. This separate typed column does not alter the
-- legacy text users.id that is currently referenced by the application.
alter table public.users add column if not exists auth_user_id uuid;
update public.users set auth_user_id = id::uuid
where auth_user_id is null
  and id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
alter table public.users drop constraint if exists users_auth_user_id_key;
alter table public.users add constraint users_auth_user_id_key unique (auth_user_id);

-- Typed relationship columns. Null means an older unlinked record; no data is
-- invented or discarded during the backfill.
alter table public.associations add column if not exists head_user_uuid uuid;
alter table public.member_documents add column if not exists member_uuid uuid;
alter table public.aid_records add column if not exists member_uuid uuid;
alter table public.beneficiaries add column if not exists member_uuid uuid;
alter table public.request_documents add column if not exists request_uuid uuid;
alter table public.qualification_checks add column if not exists request_uuid uuid;
alter table public.request_decisions add column if not exists request_uuid uuid;
alter table public.generated_assistance_list add column if not exists request_uuid uuid;
alter table public.report_history add column if not exists user_uuid uuid;
alter table public.notifications add column if not exists user_uuid uuid;

update public.associations child set head_user_uuid = parent.internal_id from public.users parent where child.head_user_uuid is null and child.head_user_id = parent.id;
update public.member_documents child set member_uuid = parent.internal_id from public.association_members parent where child.member_uuid is null and child.member_id = parent.id;
update public.aid_records child set member_uuid = parent.internal_id from public.association_members parent where child.member_uuid is null and child.member_id = parent.id;
update public.beneficiaries child set member_uuid = parent.internal_id from public.association_members parent where child.member_uuid is null and child.member_id = parent.id;
update public.request_documents child set request_uuid = parent.internal_id from public.assistance_requests parent where child.request_uuid is null and child.request_id = parent.id;
update public.qualification_checks child set request_uuid = parent.internal_id from public.assistance_requests parent where child.request_uuid is null and child.request_id = parent.id;
update public.request_decisions child set request_uuid = parent.internal_id from public.assistance_requests parent where child.request_uuid is null and child.request_id = parent.id;
update public.generated_assistance_list child set request_uuid = parent.internal_id from public.assistance_requests parent where child.request_uuid is null and child.request_id = parent.id;
update public.report_history child set user_uuid = parent.internal_id from public.users parent where child.user_uuid is null and child.user_id = parent.id;
update public.notifications child set user_uuid = parent.internal_id from public.users parent where child.user_uuid is null and child.user_id = parent.id;

-- Correct native values are stored in typed companion columns. Existing display
-- strings remain untouched because older rows can use localized date formats.
alter table public.association_members add column if not exists joined_on date;
alter table public.association_members add column if not exists birth_date date;
alter table public.member_documents add column if not exists uploaded_at_ts timestamptz, add column if not exists verified_at_ts timestamptz;
alter table public.aid_records add column if not exists received_on date, add column if not exists submitted_at_ts timestamptz;
alter table public.assistance_programs add column if not exists starts_on date, add column if not exists ends_on date, add column if not exists created_at_ts timestamptz;
alter table public.assistance_requests add column if not exists requested_on date, add column if not exists submitted_at_ts timestamptz;
alter table public.request_documents add column if not exists uploaded_at_ts timestamptz, add column if not exists verified_at_ts timestamptz;
alter table public.qualification_checks add column if not exists verified_at_ts timestamptz;
alter table public.request_decisions add column if not exists decided_at_ts timestamptz;
alter table public.generated_assistance_list add column if not exists generated_at_ts timestamptz;
alter table public.audit_logs add column if not exists created_at_ts timestamptz;
alter table public.report_history add column if not exists generated_at_ts timestamptz;
alter table public.notifications add column if not exists created_at_ts timestamptz;
alter table public.privacy_settings add column if not exists last_anonymization_at timestamptz, add column if not exists last_purge_at timestamptz;

update public.association_members set joined_on = public.try_iso_date(date_joined) where joined_on is null;
update public.member_documents set uploaded_at_ts = public.try_iso_timestamp(uploaded_at), verified_at_ts = public.try_iso_timestamp(verified_at) where uploaded_at_ts is null or verified_at_ts is null;
update public.aid_records set received_on = public.try_iso_date(date_received), submitted_at_ts = public.try_iso_timestamp(submitted_at) where received_on is null or submitted_at_ts is null;
update public.assistance_programs set starts_on = public.try_iso_date(start_date), ends_on = public.try_iso_date(end_date), created_at_ts = public.try_iso_timestamp(date_created) where starts_on is null or ends_on is null or created_at_ts is null;
update public.assistance_requests set requested_on = public.try_iso_date(request_date), submitted_at_ts = public.try_iso_timestamp(submitted_at) where requested_on is null or submitted_at_ts is null;
update public.request_documents set uploaded_at_ts = public.try_iso_timestamp(uploaded_at), verified_at_ts = public.try_iso_timestamp(verified_at) where uploaded_at_ts is null or verified_at_ts is null;
update public.qualification_checks set verified_at_ts = public.try_iso_timestamp(verified_at) where verified_at_ts is null;
update public.request_decisions set decided_at_ts = public.try_iso_timestamp(decided_at) where decided_at_ts is null;
update public.generated_assistance_list set generated_at_ts = public.try_iso_timestamp(generated_at) where generated_at_ts is null;
update public.audit_logs set created_at_ts = public.try_iso_timestamp(created_at) where created_at_ts is null;
update public.report_history set generated_at_ts = public.try_iso_timestamp(generated_date) where generated_at_ts is null;
update public.notifications set created_at_ts = public.try_iso_timestamp(created_at) where created_at_ts is null;
update public.privacy_settings set last_anonymization_at = public.try_iso_timestamp(last_anonymization_run), last_purge_at = public.try_iso_timestamp(last_purge_run) where last_anonymization_at is null or last_purge_at is null;

-- Foreign-key targets must be unique before they can be referenced.
create unique index if not exists users_internal_id_key on public.users(internal_id);
create unique index if not exists associations_internal_id_key on public.associations(internal_id);
create unique index if not exists association_members_internal_id_key on public.association_members(internal_id);
create unique index if not exists assistance_requests_internal_id_key on public.assistance_requests(internal_id);
create unique index if not exists generated_assistance_list_internal_id_key on public.generated_assistance_list(internal_id);

-- Typed foreign keys make the V2 relationships visible in the Supabase diagram.
alter table public.associations drop constraint if exists associations_head_user_uuid_fkey;
alter table public.associations add constraint associations_head_user_uuid_fkey foreign key (head_user_uuid) references public.users(internal_id) on delete set null;
alter table public.member_documents drop constraint if exists member_documents_member_uuid_fkey;
alter table public.member_documents add constraint member_documents_member_uuid_fkey foreign key (member_uuid) references public.association_members(internal_id) on delete cascade;
alter table public.aid_records drop constraint if exists aid_records_member_uuid_fkey;
alter table public.aid_records add constraint aid_records_member_uuid_fkey foreign key (member_uuid) references public.association_members(internal_id) on delete set null;
alter table public.beneficiaries drop constraint if exists beneficiaries_member_uuid_fkey;
alter table public.beneficiaries add constraint beneficiaries_member_uuid_fkey foreign key (member_uuid) references public.association_members(internal_id) on delete set null;
alter table public.request_documents drop constraint if exists request_documents_request_uuid_fkey;
alter table public.request_documents add constraint request_documents_request_uuid_fkey foreign key (request_uuid) references public.assistance_requests(internal_id) on delete cascade;
alter table public.qualification_checks drop constraint if exists qualification_checks_request_uuid_fkey;
alter table public.qualification_checks add constraint qualification_checks_request_uuid_fkey foreign key (request_uuid) references public.assistance_requests(internal_id) on delete cascade;
alter table public.request_decisions drop constraint if exists request_decisions_request_uuid_fkey;
alter table public.request_decisions add constraint request_decisions_request_uuid_fkey foreign key (request_uuid) references public.assistance_requests(internal_id) on delete cascade;
alter table public.generated_assistance_list drop constraint if exists generated_assistance_list_request_uuid_fkey;
alter table public.generated_assistance_list add constraint generated_assistance_list_request_uuid_fkey foreign key (request_uuid) references public.assistance_requests(internal_id) on delete set null;
alter table public.report_history drop constraint if exists report_history_user_uuid_fkey;
alter table public.report_history add constraint report_history_user_uuid_fkey foreign key (user_uuid) references public.users(internal_id) on delete set null;
alter table public.notifications drop constraint if exists notifications_user_uuid_fkey;
alter table public.notifications add constraint notifications_user_uuid_fkey foreign key (user_uuid) references public.users(internal_id) on delete set null;

-- Indexes for the new typed fields.
create index if not exists association_members_joined_on_idx on public.association_members(joined_on);
create index if not exists assistance_requests_requested_on_idx on public.assistance_requests(requested_on);
create index if not exists generated_assistance_list_generated_at_ts_idx on public.generated_assistance_list(generated_at_ts);
create index if not exists audit_logs_created_at_ts_idx on public.audit_logs(created_at_ts);

commit;

-- Post-run checks. Review these result sets before relying on the V2 fields.
select 'users without typed Auth UUID' as check_name, count(*) as rows from public.users where auth_user_id is null;
select 'requests without typed request date' as check_name, count(*) as rows from public.assistance_requests where request_date <> '' and requested_on is null;
select 'generated rows without typed timestamp' as check_name, count(*) as rows from public.generated_assistance_list where generated_at <> '' and generated_at_ts is null;
