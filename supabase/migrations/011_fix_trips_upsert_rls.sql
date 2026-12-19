-- Fix INSERT ... ON CONFLICT DO UPDATE (PostgREST upsert) RLS evaluation on public.trips
-- During ON CONFLICT DO UPDATE, Postgres checks SELECT and UPDATE policies against the speculative row
-- before it is visible to SECURITY DEFINER queries on public.trips. Evaluating organizer_id directly
-- lets the organizer upsert new trips while preserving strict admin/member RLS for all other users.

DROP POLICY IF EXISTS "Trip members view trips" ON public.trips;
CREATE POLICY "Trip members view trips" ON public.trips
  FOR SELECT TO authenticated
  USING (organizer_id = (select auth.uid()) OR public.is_trip_member(id));

DROP POLICY IF EXISTS "Admins update own trips" ON public.trips;
CREATE POLICY "Admins update own trips" ON public.trips
  FOR UPDATE TO authenticated
  USING (organizer_id = (select auth.uid()) OR public.is_trip_admin(id))
  WITH CHECK (organizer_id = (select auth.uid()) OR public.is_trip_admin(id));

NOTIFY pgrst, 'reload schema';
