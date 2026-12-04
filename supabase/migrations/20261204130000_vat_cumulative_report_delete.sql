-- Enable deleting only the authenticated user's own cumulative report metadata.
-- Original files can then be removed by the existing unregistered-file Storage policy.
begin;

grant delete on public.vat_cumulative_reports to authenticated;

drop policy if exists "delete own cumulative reports" on public.vat_cumulative_reports;
create policy "delete own cumulative reports" on public.vat_cumulative_reports
  for delete to authenticated using (user_id = (select auth.uid()));

commit;
