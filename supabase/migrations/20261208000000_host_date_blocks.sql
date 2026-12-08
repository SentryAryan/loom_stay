-- Host date blocks. A block is a date_claims row of kind 'block', so the exclusion constraint that
-- stops double bookings also stops a booking, a hold or a second block from overlapping it.
-- Dates are [check_in, check_out): the check-out day stays free. Private like the rest of the booking
-- tables: only the server's service-role key can call these functions.

alter table public.date_claims drop constraint date_claims_kind_check;
alter table public.date_claims add constraint date_claims_kind_check check (kind in ('hold', 'booking', 'block'));

-- Occupied ranges for the guest calendar: bookings, blocks, and other guests' live holds.
-- (create_hold and confirm_booking need no change: both insert into date_claims, so the exclusion
-- constraint already refuses them over a block with 'dates_unavailable' and 'dates_taken'.)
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
    and (c.kind in ('booking', 'block') or (h.expires_at > now() and h.user_id is distinct from p_user))
  order by 1;
$$;

-- Blocks the nights, or returns what is in the way. A row with a null block_id is a conflict: a booking,
-- a live hold or an existing block that overlaps. Two requests racing for the same nights cannot both
-- win: the loser hits the exclusion constraint and the function raises 'dates_unavailable'.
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
    insert into public.date_claims (property_id, during, kind, ref_id)
    values (p_property, range_wanted, 'block', new_id);
  exception when exclusion_violation then
    raise exception 'dates_unavailable';
  end;

  return query select new_id, null::date, null::date, null::text;
end;
$$;

-- Removes one block of this stay. False when there is no such block (already removed, or another stay's).
create or replace function public.unblock_dates(p_property text, p_block_id uuid)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare
  removed integer;
begin
  delete from public.date_claims where id = p_block_id and property_id = p_property and kind = 'block';
  get diagnostics removed = row_count;
  return removed > 0;
end;
$$;

-- The stay's blocks that have not ended yet, soonest first.
create or replace function public.list_date_blocks(p_property text)
returns table (block_id uuid, check_in date, check_out date)
language sql stable
set search_path = public, pg_temp
as $$
  select c.id, lower(c.during), upper(c.during)
  from public.date_claims c
  where c.property_id = p_property and c.kind = 'block' and upper(c.during) > current_date
  order by 2;
$$;

revoke execute on function public.block_dates(text, date, date), public.unblock_dates(text, uuid), public.list_date_blocks(text)
  from public, anon, authenticated;
grant execute on function public.block_dates(text, date, date), public.unblock_dates(text, uuid), public.list_date_blocks(text)
  to service_role;
