-- Booking core. Private: RLS is on for every table and there are NO policies, and anon/authenticated
-- have no grants, so only the server's service-role key (API routes) can touch any of this.
-- Dates are plain `date`s. A stay occupies [check_in, check_out): the check-out day is free.

create extension if not exists btree_gist;

create table public.checkout_holds (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  property_id text not null,
  check_in date not null,
  check_out date not null,
  guests integer not null check (guests >= 1),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  price_breakdown jsonb not null,
  idempotency_key text not null,
  provider_order_id text unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  check (check_out > check_in),
  unique (user_id, idempotency_key)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id text,
  property_id text not null,
  check_in date not null,
  check_out date not null,
  guests integer not null,
  amount_minor bigint not null,
  currency text not null,
  price_breakdown jsonb not null,
  provider_order_id text not null unique,
  provider_payment_id text not null unique,
  status text not null default 'confirmed' check (status = 'confirmed'),
  created_at timestamptz not null default now(),
  check (check_out > check_in)
);
create index bookings_user_idx on public.bookings (user_id, check_in desc);

-- One row per occupied range, held or booked. The exclusion constraint is what makes a double
-- booking impossible, even when two requests race.
create table public.date_claims (
  id uuid primary key default gen_random_uuid(),
  property_id text not null,
  during daterange not null,
  kind text not null check (kind in ('hold', 'booking')),
  ref_id uuid not null,
  constraint date_claims_no_overlap exclude using gist (property_id with =, during with &&)
);
create index date_claims_ref_idx on public.date_claims (ref_id);

create table public.payment_events (
  provider_event_id text primary key,
  provider_order_id text,
  type text not null,
  outcome text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.checkout_holds enable row level security;
alter table public.bookings enable row level security;
alter table public.date_claims enable row level security;
alter table public.payment_events enable row level security;
revoke all on public.checkout_holds, public.bookings, public.date_claims, public.payment_events from anon, authenticated;

-- Frees the nights of holds that ran out. The hold rows stay, so a late payment can still be matched.
create or replace function public.release_expired_holds() returns void
language sql as $$
  delete from public.date_claims c
  using public.checkout_holds h
  where c.kind = 'hold' and c.ref_id = h.id and h.expires_at < now();
$$;

-- Holds the nights for one guest. Same (user, idempotency key) returns the same hold.
create or replace function public.create_hold(
  p_user text, p_property text, p_check_in date, p_check_out date, p_guests integer,
  p_amount_minor bigint, p_currency text, p_breakdown jsonb, p_idempotency_key text, p_hold_minutes integer
) returns table (hold_id uuid, expires_at timestamptz, reused boolean)
language plpgsql as $$
declare
  existing public.checkout_holds;
  new_id uuid := gen_random_uuid();
  new_expiry timestamptz := now() + make_interval(mins => p_hold_minutes);
begin
  select * into existing from public.checkout_holds h where h.user_id = p_user and h.idempotency_key = p_idempotency_key;
  if found then
    return query select existing.id, existing.expires_at, true;
    return;
  end if;

  perform public.release_expired_holds();
  -- A guest has one live hold per stay: a retry with new dates replaces the earlier one.
  delete from public.date_claims c
  using public.checkout_holds h
  where c.kind = 'hold' and c.ref_id = h.id and h.user_id = p_user and h.property_id = p_property and h.consumed_at is null;

  begin
    insert into public.checkout_holds (id, user_id, property_id, check_in, check_out, guests, amount_minor, currency, price_breakdown, idempotency_key, expires_at)
    values (new_id, p_user, p_property, p_check_in, p_check_out, p_guests, p_amount_minor, p_currency, p_breakdown, p_idempotency_key, new_expiry);
  exception when unique_violation then
    -- A parallel request with the same key got there first: hand back its hold.
    select * into existing from public.checkout_holds h where h.user_id = p_user and h.idempotency_key = p_idempotency_key;
    return query select existing.id, existing.expires_at, true;
    return;
  end;

  begin
    insert into public.date_claims (property_id, during, kind, ref_id)
    values (p_property, daterange(p_check_in, p_check_out, '[)'), 'hold', new_id);
  exception when exclusion_violation then
    raise exception 'dates_unavailable';
  end;

  return query select new_id, new_expiry, false;
end;
$$;

-- The ONLY code that creates a booking. Idempotent: safe to call again for the same payment.
-- outcome: confirmed | already_confirmed | unknown_order | owner_deleted | duplicate_payment | amount_mismatch | dates_taken
create or replace function public.confirm_booking(
  p_order_id text, p_payment_id text, p_amount_minor bigint, p_currency text
) returns table (outcome text, booking_id uuid)
language plpgsql as $$
declare
  hold public.checkout_holds;
  existing_booking uuid;
  existing_payment text;
  new_booking uuid := gen_random_uuid();
  claimed integer;
begin
  select * into hold from public.checkout_holds h where h.provider_order_id = p_order_id for update;
  if not found then
    return query select 'unknown_order'::text, null::uuid;
    return;
  end if;

  select b.id, b.provider_payment_id into existing_booking, existing_payment from public.bookings b where b.provider_order_id = p_order_id;
  if existing_booking is not null then
    -- A second, different payment on an order that is already booked is money we must give back.
    if existing_payment <> p_payment_id then
      return query select 'duplicate_payment'::text, null::uuid;
    else
      return query select 'already_confirmed'::text, existing_booking;
    end if;
    return;
  end if;

  -- The guest deleted their account while paying: nobody owns this booking, so the payment is refunded.
  if hold.user_id = 'deleted' then
    return query select 'owner_deleted'::text, null::uuid;
    return;
  end if;

  if hold.amount_minor <> p_amount_minor or hold.currency <> p_currency then
    return query select 'amount_mismatch'::text, null::uuid;
    return;
  end if;

  -- Turn the hold's claim into the booking's. If it was cleaned up (the hold expired), claim again;
  -- when someone else took the nights meanwhile, the payment is an orphan the caller refunds.
  update public.date_claims set kind = 'booking', ref_id = new_booking where kind = 'hold' and ref_id = hold.id;
  get diagnostics claimed = row_count;
  if claimed = 0 then
    begin
      insert into public.date_claims (property_id, during, kind, ref_id)
      values (hold.property_id, daterange(hold.check_in, hold.check_out, '[)'), 'booking', new_booking);
    exception when exclusion_violation then
      return query select 'dates_taken'::text, null::uuid;
      return;
    end;
  end if;

  insert into public.bookings (id, user_id, property_id, check_in, check_out, guests, amount_minor, currency, price_breakdown, provider_order_id, provider_payment_id)
  values (new_booking, hold.user_id, hold.property_id, hold.check_in, hold.check_out, hold.guests, hold.amount_minor, hold.currency, hold.price_breakdown, p_order_id, p_payment_id);
  update public.checkout_holds set consumed_at = now() where id = hold.id;

  return query select 'confirmed'::text, new_booking;
end;
$$;

-- Occupied ranges for the calendar: bookings and holds that have not run out.
create or replace function public.get_blocked_ranges(p_property text, p_from date, p_to date)
returns table (check_in date, check_out date)
language sql stable as $$
  select lower(c.during), upper(c.during)
  from public.date_claims c
  left join public.checkout_holds h on c.kind = 'hold' and h.id = c.ref_id
  where c.property_id = p_property
    and c.during && daterange(p_from, p_to, '[)')
    and (c.kind = 'booking' or h.expires_at > now())
  order by 1;
$$;

revoke execute on function public.release_expired_holds(), public.create_hold(text, text, date, date, integer, bigint, text, jsonb, text, integer),
  public.confirm_booking(text, text, bigint, text), public.get_blocked_ranges(text, date, date) from public, anon, authenticated;
grant execute on function public.release_expired_holds(), public.create_hold(text, text, date, date, integer, bigint, text, jsonb, text, integer),
  public.confirm_booking(text, text, bigint, text), public.get_blocked_ranges(text, date, date) to service_role;
