-- Booking validation needs the configured session price bounds. Expose only
-- the non-secret row key and price-bound columns to signed-in users; keep
-- commission and other platform configuration private.
begin;

grant select (singleton, minimum_session_price_inr, maximum_session_price_inr)
  on public.meridian_platform_config to authenticated;

drop policy if exists "Authenticated users read session price bounds"
  on public.meridian_platform_config;
create policy "Authenticated users read session price bounds"
  on public.meridian_platform_config
  for select to authenticated
  using (singleton is true);

commit;
