CREATE INDEX IF NOT EXISTS idx_trip_invitations_created_by
  ON public.trip_invitations(created_by);

-- Split FOR ALL admin policies into INSERT/UPDATE/DELETE so SELECT has a single permissive policy
DROP POLICY IF EXISTS "Admins manage trip categories" ON public.categories;
CREATE POLICY "Admins insert trip categories" ON public.categories
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update trip categories" ON public.categories
  FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete trip categories" ON public.categories
  FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Admins manage trip members" ON public.members;
CREATE POLICY "Admins insert trip members" ON public.members
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update trip members" ON public.members
  FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete trip members" ON public.members
  FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Admins manage trip contributions" ON public.contributions;
CREATE POLICY "Admins insert trip contributions" ON public.contributions
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update trip contributions" ON public.contributions
  FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete trip contributions" ON public.contributions
  FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Trip members manage own expense splits" ON public.expense_splits;
CREATE POLICY "Trip members insert own expense splits" ON public.expense_splits
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.expenses e
      JOIN public.trips t ON t.id = e.trip_id
      WHERE e.id = expense_id
        AND (
          public.is_trip_admin(e.trip_id)
          OR (public.is_trip_member(e.trip_id) AND e.created_by_user_id = (select auth.uid()) AND t.read_only = FALSE)
        )
    )
  );
CREATE POLICY "Trip members update own expense splits" ON public.expense_splits
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      JOIN public.trips t ON t.id = e.trip_id
      WHERE e.id = expense_id
        AND (
          public.is_trip_admin(e.trip_id)
          OR (public.is_trip_member(e.trip_id) AND e.created_by_user_id = (select auth.uid()) AND t.read_only = FALSE)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.expenses e
      JOIN public.trips t ON t.id = e.trip_id
      WHERE e.id = expense_id
        AND (
          public.is_trip_admin(e.trip_id)
          OR (public.is_trip_member(e.trip_id) AND e.created_by_user_id = (select auth.uid()) AND t.read_only = FALSE)
        )
    )
  );
CREATE POLICY "Trip members delete own expense splits" ON public.expense_splits
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      JOIN public.trips t ON t.id = e.trip_id
      WHERE e.id = expense_id
        AND (
          public.is_trip_admin(e.trip_id)
          OR (public.is_trip_member(e.trip_id) AND e.created_by_user_id = (select auth.uid()) AND t.read_only = FALSE)
        )
    )
  );

DROP POLICY IF EXISTS "Admins manage trip settlements" ON public.settlements;
CREATE POLICY "Admins insert trip settlements" ON public.settlements
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update trip settlements" ON public.settlements
  FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete trip settlements" ON public.settlements
  FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Admins manage shared reports" ON public.shared_reports;
CREATE POLICY "Admins insert shared reports" ON public.shared_reports
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update shared reports" ON public.shared_reports
  FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete shared reports" ON public.shared_reports
  FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));
