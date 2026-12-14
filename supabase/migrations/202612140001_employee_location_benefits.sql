begin;

alter table public.employees
  add column work_regime text check (work_regime in ('presencial', 'hibrido', 'remoto')),
  add column home_days integer not null default 0 check (home_days between 0 and 7),
  add column office_days integer not null default 0 check (office_days between 0 and 7),
  add column office_weekdays text[] not null default '{}'::text[] check (office_weekdays <@ array['seg','ter','qua','qui','sex','sab','dom']::text[]),
  add column home_city text check (home_city is null or char_length(trim(home_city)) between 1 and 120),
  add column base_office text check (base_office is null or char_length(trim(base_office)) between 1 and 120),
  add column vr_cents integer not null default 0 check (vr_cents between 0 and 99999999),
  add column vt_cents integer not null default 0 check (vt_cents between 0 and 99999999),
  add column bolsa_auxilio_cents integer not null default 0 check (bolsa_auxilio_cents between 0 and 99999999),
  add column other_benefits jsonb not null default '[]'::jsonb check (jsonb_typeof(other_benefits) = 'array'),
  add constraint employees_days_sum_check check (home_days + office_days <= 7);

create table public.employee_relocations (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  relocation_date date not null,
  original_office text check (original_office is null or char_length(trim(original_office)) between 1 and 120),
  target_location text not null check (char_length(trim(target_location)) between 1 and 120),
  reason text check (reason is null or char_length(trim(reason)) <= 240),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (employee_id, relocation_date)
);

create index employee_relocations_date_idx on public.employee_relocations(relocation_date desc, employee_id);

alter table public.employee_relocations enable row level security;

create policy employee_relocations_read on public.employee_relocations for select to authenticated
using (
  public.is_receipts_admin()
  or exists (
    select 1 from public.employees e
    where e.id = employee_id and e.user_id = (select auth.uid()) and e.active
  )
);

revoke all on public.employee_relocations from anon, authenticated;
grant select on public.employee_relocations to authenticated;
grant all on public.employee_relocations to service_role;

commit;
