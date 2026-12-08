-- block_dates returned a generated id that was stored only in ref_id, while the row's own id (the one
-- unblock_dates and list_date_blocks use) was a different default UUID, so DELETE with the id from POST
-- never matched. Insert the row with id = ref_id = the returned id. Found by the live smoke test.

create or replace function public.block_dates(p_property text, p_check_in date, p_check_out date)
returns table (block_id uuid, conflict_check_in date, conflict_check_out date, conflict_kind text)
language plpgsql
set search_path = public, pg_temp
as $$
declare
  new_id uuid := gen_random_uuid();
  range_wanted daterange;
begin
  if p_check_out <= p_check_in then
    raise exception 'invalid_dates';
  end if;
  range_wanted := daterange(p_check_in, p_check_out, '[)');

  perform public.release_expired_holds();

  return query
    select null::uuid, lower(c.during), upper(c.during), c.kind
    from public.date_claims c
    where c.property_id = p_property and c.during && range_wanted
    order by 2;
  if found then
    return;
  end if;

  begin
    -- id = new_id so the id returned here is the one unblock_dates and list_date_blocks use.
    insert into public.date_claims (id, property_id, during, kind, ref_id)
    values (new_id, p_property, range_wanted, 'block', new_id);
  exception when exclusion_violation then
    raise exception 'dates_unavailable';
  end;

  return query select new_id, null::date, null::date, null::text;
end;
$$;

revoke execute on function public.block_dates(text, date, date) from public, anon, authenticated;
grant execute on function public.block_dates(text, date, date) to service_role;
