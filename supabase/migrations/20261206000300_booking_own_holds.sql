-- A guest's own live hold must not make their own dates look taken (cancel the payment sheet,
-- come back, and the same nights would otherwise be reported as unavailable for 15 minutes).
-- create_hold already replaces the guest's earlier hold on that stay, so ignoring it here is safe.

drop function if exists public.get_blocked_ranges(text, date, date);

create or replace function public.get_blocked_ranges(p_property text, p_from date, p_to date, p_user text default null)
returns table (check_in date, check_out date)
language sql stable
set search_path = public, pg_temp
as $$
  select lower(c.during), upper(c.during)
  from public.date_claims c
  left join public.checkout_holds h on c.kind = 'hold' and h.id = c.ref_id
  where c.property_id = p_property
    and c.during && daterange(p_from, p_to, '[)')
    and (c.kind = 'booking' or (h.expires_at > now() and h.user_id is distinct from p_user))
  order by 1;
$$;

revoke execute on function public.get_blocked_ranges(text, date, date, text) from public, anon, authenticated;
grant execute on function public.get_blocked_ranges(text, date, date, text) to service_role;
