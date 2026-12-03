begin;

create table if not exists public.vat_cumulative_reports (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 512),
  taxpayer text not null,
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  filed_on date,
  correction_type text,
  filing_attribute text,
  payable_amount numeric(18, 2),
  sheet_names text[] not null check (cardinality(sheet_names) > 0),
  created_at timestamptz not null default now()
);

create index if not exists vat_cumulative_reports_user_period_idx
  on public.vat_cumulative_reports (user_id, period_start desc, period_end desc, created_at desc);

alter table public.vat_cumulative_reports enable row level security;
grant select, insert on public.vat_cumulative_reports to authenticated;

drop policy if exists "read own cumulative reports" on public.vat_cumulative_reports;
create policy "read own cumulative reports" on public.vat_cumulative_reports
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "insert own cumulative reports" on public.vat_cumulative_reports;
create policy "insert own cumulative reports" on public.vat_cumulative_reports
  for insert to authenticated with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit)
values ('vat-cumulative-reports', 'vat-cumulative-reports', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "read own cumulative report files" on storage.objects;
create policy "read own cumulative report files" on storage.objects
  for select to authenticated using (
    bucket_id = 'vat-cumulative-reports'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and cardinality(storage.foldername(name)) = 1
  );

drop policy if exists "upload own cumulative report files" on storage.objects;
create policy "upload own cumulative report files" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'vat-cumulative-reports'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and cardinality(storage.foldername(name)) = 1
    and storage.filename(name) ~ '^[0-9a-f-]{36}\.xlsx?$'
  );

drop policy if exists "remove unregistered cumulative report files" on storage.objects;
create policy "remove unregistered cumulative report files" on storage.objects
  for delete to authenticated using (
    bucket_id = 'vat-cumulative-reports'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (
      select 1 from public.vat_cumulative_reports as report
      where report.user_id = (select auth.uid())
        and report.id::text = split_part(storage.filename(name), '.', 1)
    )
  );

commit;
