-- Hardening from Supabase's security advisor: pin each function's search_path so a role cannot
-- shadow a table or function, and keep the btree_gist extension out of the public schema.

alter function public.release_expired_holds() set search_path = public, pg_temp;
alter function public.create_hold(text, text, date, date, integer, bigint, text, jsonb, text, integer) set search_path = public, pg_temp;
alter function public.confirm_booking(text, text, bigint, text) set search_path = public, pg_temp;
alter function public.get_blocked_ranges(text, date, date) set search_path = public, pg_temp;
alter function public.has_upcoming_bookings(text) set search_path = public, pg_temp;
alter function public.anonymize_user(text) set search_path = public, pg_temp;

create schema if not exists extensions;
alter extension btree_gist set schema extensions;
