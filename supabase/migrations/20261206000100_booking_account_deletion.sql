-- Account deletion. A guest with an upcoming confirmed stay cannot delete their account. Otherwise
-- their past bookings are kept for accounting with the guest's id removed, and unpaid holds go away.

create or replace function public.has_upcoming_bookings(p_user text) returns boolean
language sql stable as $$
  select exists (select 1 from public.bookings b where b.user_id = p_user and b.check_out >= current_date);
$$;

create or replace function public.anonymize_user(p_user text) returns void
language plpgsql as $$
begin
  -- Holds that never got a payment order are dropped. Holds with an order stay (marked 'deleted'):
  -- a payment may still arrive for them, and confirm_booking then refunds it instead of booking.
  delete from public.date_claims c
  using public.checkout_holds h
  where c.kind = 'hold' and c.ref_id = h.id and h.user_id = p_user and h.consumed_at is null and h.provider_order_id is null;
  delete from public.checkout_holds where user_id = p_user and consumed_at is null and provider_order_id is null;
  update public.checkout_holds set user_id = 'deleted' where user_id = p_user;
  update public.bookings set user_id = null where user_id = p_user;
end;
$$;

revoke execute on function public.has_upcoming_bookings(text), public.anonymize_user(text) from public, anon, authenticated;
grant execute on function public.has_upcoming_bookings(text), public.anonymize_user(text) to service_role;
