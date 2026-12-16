begin;
alter table public.employees add column benefit_settings jsonb check(benefit_settings is null or jsonb_typeof(benefit_settings)='object');
create table public.benefit_calendars (
  city text not null,
  state text not null check(state ~ '^[A-Z]{2}$'),
  year integer not null check(year between 2020 and 2100),
  holidays jsonb not null check(jsonb_typeof(holidays)='array'),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  primary key(city,state,year)
);
alter table public.benefit_calendars enable row level security;
create policy benefit_calendars_read on public.benefit_calendars for select to authenticated using(public.is_receipts_admin());
revoke all on public.benefit_calendars from anon,authenticated;
grant select on public.benefit_calendars to authenticated;
grant all on public.benefit_calendars to service_role;
commit;
