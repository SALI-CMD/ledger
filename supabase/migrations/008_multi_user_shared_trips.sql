-- Multi-User Shared Trip Management, Invitations, and Role-Based RLS (Non-destructive & Idempotent)

-- 1. Link member profiles to registered users + assign roles
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member',
  ADD COLUMN IF NOT EXISTS email TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'members_role_check'
      AND conrelid = 'public.members'::regclass
  ) THEN
    ALTER TABLE public.members
      ADD CONSTRAINT members_role_check CHECK (role IN ('admin', 'member'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_members_trip_user_unique
  ON public.members(trip_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_members_user ON public.members(user_id);

-- 2. Track expense creator user ID & display name
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_by_name TEXT;

CREATE INDEX IF NOT EXISTS idx_expenses_created_by ON public.expenses(created_by_user_id);

-- Backfill creator on existing expenses safely without overwriting existing values
UPDATE public.expenses e
SET
  created_by_user_id = COALESCE(e.created_by_user_id, t.organizer_id),
  created_by_name = COALESCE(
    NULLIF(e.created_by_name, ''),
    NULLIF(u.full_name, ''),
    NULLIF(u.email, ''),
    'Organizer'
  )
FROM public.trips t
LEFT JOIN public.users u ON u.id = t.organizer_id
WHERE e.trip_id = t.id
  AND (e.created_by_user_id IS NULL OR COALESCE(e.created_by_name, '') = '');

-- 3. Track actor user ID on activity logs
ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_activity_logs_actor ON public.activity_logs(actor_user_id);

-- 4. Trip Invitations table (token link + short join code)
CREATE TABLE IF NOT EXISTS public.trip_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  invite_token TEXT NOT NULL UNIQUE,
  join_code TEXT NOT NULL UNIQUE,
  created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_invitations_trip ON public.trip_invitations(trip_id);

ALTER TABLE public.trip_invitations ENABLE ROW LEVEL SECURITY;

-- 5. Role-aware helper functions (SECURITY DEFINER with search_path locked)
CREATE OR REPLACE FUNCTION public.is_trip_admin(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trips t
    WHERE t.id = p_trip_id AND t.organizer_id = (select auth.uid())
  ) OR EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.trip_id = p_trip_id AND m.user_id = (select auth.uid()) AND m.role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_trip_member(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_trip_admin(p_trip_id) OR EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.trip_id = p_trip_id AND m.user_id = (select auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_trip_organizer(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_trip_admin(p_trip_id);
$$;

REVOKE ALL ON FUNCTION public.is_trip_admin(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_admin(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.is_trip_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_member(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.is_trip_organizer(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_organizer(UUID) TO authenticated;

-- 6. Role-based Row Level Security Policies
-- Trips: members can view; only admins can insert/update/delete
DROP POLICY IF EXISTS "Organizers manage own trips" ON public.trips;
DROP POLICY IF EXISTS "Trip members view trips" ON public.trips;
DROP POLICY IF EXISTS "Admins insert own trips" ON public.trips;
DROP POLICY IF EXISTS "Admins update own trips" ON public.trips;
DROP POLICY IF EXISTS "Admins delete own trips" ON public.trips;

CREATE POLICY "Trip members view trips" ON public.trips
  FOR SELECT TO authenticated
  USING (public.is_trip_member(id));

CREATE POLICY "Admins insert own trips" ON public.trips
  FOR INSERT TO authenticated
  WITH CHECK (organizer_id = (select auth.uid()));

CREATE POLICY "Admins update own trips" ON public.trips
  FOR UPDATE TO authenticated
  USING (public.is_trip_admin(id))
  WITH CHECK (public.is_trip_admin(id));

CREATE POLICY "Admins delete own trips" ON public.trips
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(id));

-- Categories: members view; admins manage
DROP POLICY IF EXISTS "Organizers manage trip categories" ON public.categories;
DROP POLICY IF EXISTS "Trip members view categories" ON public.categories;
DROP POLICY IF EXISTS "Admins manage trip categories" ON public.categories;

CREATE POLICY "Trip members view categories" ON public.categories
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

CREATE POLICY "Admins manage trip categories" ON public.categories
  FOR ALL TO authenticated
  USING (public.is_trip_admin(trip_id))
  WITH CHECK (public.is_trip_admin(trip_id));

-- Members: members view; admins manage
DROP POLICY IF EXISTS "Organizers manage trip members" ON public.members;
DROP POLICY IF EXISTS "Trip members view members" ON public.members;
DROP POLICY IF EXISTS "Admins manage trip members" ON public.members;

CREATE POLICY "Trip members view members" ON public.members
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

CREATE POLICY "Admins manage trip members" ON public.members
  FOR ALL TO authenticated
  USING (public.is_trip_admin(trip_id))
  WITH CHECK (public.is_trip_admin(trip_id));

-- Contributions: members view; admins manage
DROP POLICY IF EXISTS "Organizers manage trip contributions" ON public.contributions;
DROP POLICY IF EXISTS "Trip members view contributions" ON public.contributions;
DROP POLICY IF EXISTS "Admins manage trip contributions" ON public.contributions;

CREATE POLICY "Trip members view contributions" ON public.contributions
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

CREATE POLICY "Admins manage trip contributions" ON public.contributions
  FOR ALL TO authenticated
  USING (public.is_trip_admin(trip_id))
  WITH CHECK (public.is_trip_admin(trip_id));

-- Expenses: members view & add directly while active, edit/delete own while active; admins manage all
DROP POLICY IF EXISTS "Organizers manage trip expenses" ON public.expenses;
DROP POLICY IF EXISTS "Trip members view expenses" ON public.expenses;
DROP POLICY IF EXISTS "Trip members insert expenses" ON public.expenses;
DROP POLICY IF EXISTS "Trip members update expenses" ON public.expenses;
DROP POLICY IF EXISTS "Trip members delete expenses" ON public.expenses;

CREATE POLICY "Trip members view expenses" ON public.expenses
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

CREATE POLICY "Trip members insert expenses" ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_trip_member(trip_id)
    AND EXISTS (
      SELECT 1 FROM public.trips t
      WHERE t.id = trip_id AND t.read_only = FALSE
    )
    AND (
      public.is_trip_admin(trip_id)
      OR created_by_user_id = (select auth.uid())
    )
  );

CREATE POLICY "Trip members update expenses" ON public.expenses
  FOR UPDATE TO authenticated
  USING (
    public.is_trip_admin(trip_id)
    OR (
      public.is_trip_member(trip_id)
      AND created_by_user_id = (select auth.uid())
      AND EXISTS (
        SELECT 1 FROM public.trips t
        WHERE t.id = trip_id AND t.read_only = FALSE
      )
    )
  )
  WITH CHECK (
    public.is_trip_admin(trip_id)
    OR (
      public.is_trip_member(trip_id)
      AND created_by_user_id = (select auth.uid())
      AND EXISTS (
        SELECT 1 FROM public.trips t
        WHERE t.id = trip_id AND t.read_only = FALSE
      )
    )
  );

CREATE POLICY "Trip members delete expenses" ON public.expenses
  FOR DELETE TO authenticated
  USING (
    public.is_trip_admin(trip_id)
    OR (
      public.is_trip_member(trip_id)
      AND created_by_user_id = (select auth.uid())
      AND EXISTS (
        SELECT 1 FROM public.trips t
        WHERE t.id = trip_id AND t.read_only = FALSE
      )
    )
  );

-- Expense splits: follow expense visibility and editability
DROP POLICY IF EXISTS "Organizers manage trip expense splits" ON public.expense_splits;
DROP POLICY IF EXISTS "Trip members view expense splits" ON public.expense_splits;
DROP POLICY IF EXISTS "Trip members manage own expense splits" ON public.expense_splits;

CREATE POLICY "Trip members view expense splits" ON public.expense_splits
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND public.is_trip_member(e.trip_id)
    )
  );

CREATE POLICY "Trip members manage own expense splits" ON public.expense_splits
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      JOIN public.trips t ON t.id = e.trip_id
      WHERE e.id = expense_id
        AND (
          public.is_trip_admin(e.trip_id)
          OR (
            public.is_trip_member(e.trip_id)
            AND e.created_by_user_id = (select auth.uid())
            AND t.read_only = FALSE
          )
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
          OR (
            public.is_trip_member(e.trip_id)
            AND e.created_by_user_id = (select auth.uid())
            AND t.read_only = FALSE
          )
        )
    )
  );

-- Settlements: members view; admins manage
DROP POLICY IF EXISTS "Organizers manage trip settlements" ON public.settlements;
DROP POLICY IF EXISTS "Trip members view settlements" ON public.settlements;
DROP POLICY IF EXISTS "Admins manage trip settlements" ON public.settlements;

CREATE POLICY "Trip members view settlements" ON public.settlements
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

CREATE POLICY "Admins manage trip settlements" ON public.settlements
  FOR ALL TO authenticated
  USING (public.is_trip_admin(trip_id))
  WITH CHECK (public.is_trip_admin(trip_id));

-- Shared reports: members view; admins manage
DROP POLICY IF EXISTS "Organizers manage shared reports" ON public.shared_reports;
DROP POLICY IF EXISTS "Trip members view shared reports" ON public.shared_reports;
DROP POLICY IF EXISTS "Admins manage shared reports" ON public.shared_reports;

CREATE POLICY "Trip members view shared reports" ON public.shared_reports
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

CREATE POLICY "Admins manage shared reports" ON public.shared_reports
  FOR ALL TO authenticated
  USING (public.is_trip_admin(trip_id))
  WITH CHECK (public.is_trip_admin(trip_id));

-- Activity logs: all trip members can view & insert; admins can delete/update
DROP POLICY IF EXISTS "Organizers manage activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Trip members view activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Trip members insert activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admins update activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admins delete activity logs" ON public.activity_logs;

CREATE POLICY "Trip members view activity logs" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

CREATE POLICY "Trip members insert activity logs" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_trip_member(trip_id));

CREATE POLICY "Admins update activity logs" ON public.activity_logs
  FOR UPDATE TO authenticated
  USING (public.is_trip_admin(trip_id))
  WITH CHECK (public.is_trip_admin(trip_id));

CREATE POLICY "Admins delete activity logs" ON public.activity_logs
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id));

-- Trip invitations: only admins manage/view invitation links
DROP POLICY IF EXISTS "Admins manage trip invitations" ON public.trip_invitations;
CREATE POLICY "Admins manage trip invitations" ON public.trip_invitations
  FOR ALL TO authenticated
  USING (public.is_trip_admin(trip_id))
  WITH CHECK (public.is_trip_admin(trip_id));

-- Storage objects: allow trip members to upload/view trip assets under their uid or trip folder
DROP POLICY IF EXISTS "Organizers manage own trip assets" ON storage.objects;
CREATE POLICY "Organizers manage own trip assets" ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'trip-assets' AND (
      (select auth.uid())::text = (storage.foldername(name))[1]
      OR EXISTS (
        SELECT 1 FROM public.trips t
        WHERE t.id::text = (storage.foldername(name))[1]
          AND public.is_trip_member(t.id)
      )
    )
  ) WITH CHECK (
    bucket_id = 'trip-assets' AND (
      (select auth.uid())::text = (storage.foldername(name))[1]
      OR EXISTS (
        SELECT 1 FROM public.trips t
        WHERE t.id::text = (storage.foldername(name))[1]
          AND public.is_trip_member(t.id)
      )
    )
  );

-- 7. Invitation preview & join RPCs
CREATE OR REPLACE FUNCTION public.get_trip_invitation_preview(p_token_or_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_clean TEXT := TRIM(COALESCE(p_token_or_code, ''));
  v_inv public.trip_invitations%ROWTYPE;
  v_trip public.trips%ROWTYPE;
BEGIN
  IF v_clean = '' THEN
    RETURN jsonb_build_object('valid', FALSE, 'error', 'invalid_code');
  END IF;

  SELECT * INTO v_inv
  FROM public.trip_invitations
  WHERE (invite_token = v_clean OR UPPER(join_code) = UPPER(v_clean))
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', FALSE, 'error', 'not_found');
  END IF;

  SELECT * INTO v_trip FROM public.trips WHERE id = v_inv.trip_id;
  IF NOT FOUND OR v_trip.archived THEN
    RETURN jsonb_build_object('valid', FALSE, 'error', 'trip_unavailable');
  END IF;

  RETURN jsonb_build_object(
    'valid', TRUE,
    'tripId', v_trip.id,
    'tripName', v_trip.name,
    'destination', v_trip.destination,
    'startDate', v_trip.start_date,
    'endDate', v_trip.end_date,
    'status', v_trip.status,
    'memberCount', (SELECT count(*) FROM public.members m WHERE m.trip_id = v_trip.id),
    'unlinkedMembers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('id', m.id, 'fullName', m.full_name)
        ORDER BY m.created_at
      )
      FROM public.members m
      WHERE m.trip_id = v_trip.id AND m.user_id IS NULL
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_trip_invitation(
  p_token_or_code TEXT,
  p_link_member_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_clean TEXT := TRIM(COALESCE(p_token_or_code, ''));
  v_inv public.trip_invitations%ROWTYPE;
  v_trip public.trips%ROWTYPE;
  v_existing_member public.members%ROWTYPE;
  v_email TEXT := '';
  v_full_name TEXT := '';
  v_member_id UUID;
  v_member_ids UUID[];
  v_exp RECORD;
  v_count INTEGER;
  v_base BIGINT;
  v_rem BIGINT;
  v_idx INTEGER;
  v_mid UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'authentication_required');
  END IF;

  SELECT * INTO v_inv
  FROM public.trip_invitations
  WHERE (invite_token = v_clean OR UPPER(join_code) = UPPER(v_clean))
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid_or_expired_invite');
  END IF;

  SELECT * INTO v_trip FROM public.trips WHERE id = v_inv.trip_id;
  IF NOT FOUND OR v_trip.archived THEN
    RETURN jsonb_build_object('error', 'trip_unavailable');
  END IF;

  -- Ensure user profile row exists in public.users
  SELECT
    COALESCE(au.email, ''),
    COALESCE(
      NULLIF(TRIM(au.raw_user_meta_data->>'full_name'), ''),
      NULLIF(TRIM(au.raw_user_meta_data->>'name'), ''),
      NULLIF(split_part(COALESCE(au.email, ''), '@', 1), ''),
      'Member'
    )
  INTO v_email, v_full_name
  FROM auth.users au
  WHERE au.id = v_uid;

  INSERT INTO public.users (id, email, full_name)
  VALUES (v_uid, v_email, v_full_name)
  ON CONFLICT (id) DO UPDATE SET
    email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.users.email END,
    full_name = CASE WHEN COALESCE(public.users.full_name, '') = '' THEN EXCLUDED.full_name ELSE public.users.full_name END;

  SELECT COALESCE(NULLIF(TRIM(u.full_name), ''), v_full_name), COALESCE(NULLIF(u.email, ''), v_email)
  INTO v_full_name, v_email
  FROM public.users u
  WHERE u.id = v_uid;

  -- Already trip organizer/admin
  IF v_trip.organizer_id = v_uid THEN
    RETURN jsonb_build_object('status', 'already_member', 'tripId', v_trip.id, 'role', 'admin');
  END IF;

  -- Already linked member on this trip
  SELECT * INTO v_existing_member
  FROM public.members
  WHERE trip_id = v_trip.id AND user_id = v_uid
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'already_member',
      'tripId', v_trip.id,
      'memberId', v_existing_member.id,
      'role', v_existing_member.role
    );
  END IF;

  -- Link explicit unlinked member if requested
  IF p_link_member_id IS NOT NULL THEN
    UPDATE public.members
    SET user_id = v_uid, email = v_email
    WHERE id = p_link_member_id AND trip_id = v_trip.id AND user_id IS NULL
    RETURNING id INTO v_member_id;
  END IF;

  -- Otherwise auto-link matching unlinked member by name (case-insensitive)
  IF v_member_id IS NULL THEN
    SELECT id INTO v_member_id
    FROM public.members
    WHERE trip_id = v_trip.id
      AND user_id IS NULL
      AND LOWER(TRIM(full_name)) = LOWER(TRIM(v_full_name))
    ORDER BY created_at
    LIMIT 1;

    IF v_member_id IS NOT NULL THEN
      UPDATE public.members
      SET user_id = v_uid, email = v_email
      WHERE id = v_member_id;
    END IF;
  END IF;

  -- Otherwise create a new member profile linked to this account
  IF v_member_id IS NULL THEN
    INSERT INTO public.members (trip_id, user_id, full_name, email, role, expected_contribution_minor, fund_minor, pay_mode)
    VALUES (v_trip.id, v_uid, v_full_name, v_email, 'member', 0, 0, 'cash')
    RETURNING id INTO v_member_id;

    -- Recalculate persisted equal_all / pooled_fund expense splits for all current members
    SELECT ARRAY_AGG(id ORDER BY created_at, id) INTO v_member_ids
    FROM public.members
    WHERE trip_id = v_trip.id;

    v_count := COALESCE(array_length(v_member_ids, 1), 0);
    IF v_count > 0 THEN
      FOR v_exp IN
        SELECT id, amount_minor
        FROM public.expenses
        WHERE trip_id = v_trip.id
          AND (payment_source = 'pooled_fund' OR split_type = 'equal_all')
      LOOP
        DELETE FROM public.expense_splits WHERE expense_id = v_exp.id;
        v_base := v_exp.amount_minor / v_count;
        v_rem := v_exp.amount_minor % v_count;
        v_idx := 0;
        FOREACH v_mid IN ARRAY v_member_ids LOOP
          v_idx := v_idx + 1;
          INSERT INTO public.expense_splits (expense_id, member_id, amount_minor)
          VALUES (v_exp.id, v_mid, v_base + CASE WHEN v_idx <= v_rem THEN 1 ELSE 0 END);
        END LOOP;
      END LOOP;
    END IF;
  END IF;

  INSERT INTO public.activity_logs (trip_id, actor_user_id, actor_name, action, entity_type, summary)
  VALUES (v_trip.id, v_uid, v_full_name, 'joined', 'member', v_full_name || ' joined the trip');

  RETURN jsonb_build_object(
    'status', 'joined',
    'tripId', v_trip.id,
    'memberId', v_member_id,
    'role', 'member'
  );
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.trip_invitations TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_trip_invitation_preview(TEXT) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.accept_trip_invitation(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_trip_invitation(TEXT, UUID) TO authenticated;

-- Enable Realtime on trip_invitations as well
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_invitations'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_invitations;
    END IF;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
