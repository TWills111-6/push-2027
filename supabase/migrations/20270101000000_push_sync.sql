create table public.push_2027_sync (
  owner uuid primary key references auth.users(id) on delete cascade,
  version integer not null check (version > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object' and octet_length(document::text) <= 5000000)
);
alter table public.push_2027_sync enable row level security;
revoke all on public.push_2027_sync from public, anon, authenticated;
grant select, insert on public.push_2027_sync to authenticated;
grant update (version, document) on public.push_2027_sync to authenticated;
create policy read_own on public.push_2027_sync for select to authenticated
  using ((select auth.uid()) = owner);
create policy insert_own on public.push_2027_sync for insert to authenticated
  with check ((select auth.uid()) = owner);
create policy update_own on public.push_2027_sync for update to authenticated
  using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
