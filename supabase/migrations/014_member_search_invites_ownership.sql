-- Migration 014: Registered user search, direct member invitations (accept/decline),
-- member profile snapshot fields (username, avatar_url), all-member invite sharing, and Trip Lead transfer.

-- 1. Store non-private profile snapshot fields (username, avatar_url) on members
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS avatar_url TEXT;

UPDATE public.members m
SET
  username = COALESCE(m.username, u.username),
  avatar_url = COALESCE(m.avatar_url, u.avatar_url)
FROM public.users u
WHERE m.user_id = u.id
  AND (m.username IS NULL OR m.avatar_url IS NULL);

-- 2. Direct Trip Member Requests (notifications with Accept / Decline)
CREATE TABLE IF NOT EXISTS public.trip_member_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  invited_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  invited_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  invited_by_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  UNIQUE (trip_id, invited_user_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_member_requests_invited_user
  ON public.trip_member_requests(invited_user_id, status);

CREATE INDEX IF NOT EXISTS idx_trip_member_requests_trip
  ON public.trip_member_requests(trip_id, status);

ALTER TABLE public.trip_member_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View own or trip member requests" ON public.trip_member_requests;
CREATE POLICY "View own or trip member requests" ON public.trip_member_requests
  FOR SELECT TO authenticated
  USING (
    invited_user_id = (select auth.uid())
    OR public.is_trip_member(trip_id)
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_member_requests;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- 3. Allow all trip members (Trip Lead and regular members) to view and generate trip invitation links
DROP POLICY IF EXISTS "Admins manage trip invitations" ON public.trip_invitations;
DROP POLICY IF EXISTS "Trip members view trip invitations" ON public.trip_invitations;
DROP POLICY IF EXISTS "Trip members create trip invitations" ON public.trip_invitations;
DROP POLICY IF EXISTS "Admins update trip invitations" ON public.trip_invitations;
DROP POLICY IF EXISTS "Admins delete trip invitations" ON public.trip_invitations;

CREATE POLICY "Trip members view trip invitations" ON public.trip_invitations
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id));

CREATE POLICY "Trip members create trip invitations" ON public.trip_invitations
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_trip_member(trip_id)
    AND created_by = (select auth.uid())
  );

CREATE POLICY "Admins update trip invitations" ON public.trip_invitations
  FOR UPDATE TO authenticated
  USING (public.is_trip_admin(trip_id))
  WITH CHECK (public.is_trip_admin(trip_id));

CREATE POLICY "Admins delete trip invitations" ON public.trip_invitations
  FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id));

-- 4. Search registered users without exposing private fields (no email/phone)
CREATE OR REPLACE FUNCTION public.search_registered_users(
  p_query TEXT,
  p_trip_id UUID DEFAULT NULL
)
RETURNS TABLE (
  user_id UUID,
  full_name TEXT,
  username TEXT,
  avatar_url TEXT,
  already_member BOOLEAN,
  pending_invite BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_q TEXT := TRIM(LEADING '@' FROM TRIM(COALESCE(p_query, '')));
  v_escaped TEXT;
BEGIN
  IF v_uid IS NULL OR CHAR_LENGTH(v_q) < 1 THEN
    RETURN;
  END IF;

  IF p_trip_id IS NOT NULL AND NOT public.is_trip_member(p_trip_id) THEN
    RETURN;
  END IF;

  v_escaped := REPLACE(REPLACE(REPLACE(v_q, '\', '\\'), '%', '\%'), '_', '\_');

  RETURN QUERY
  SELECT
    u.id AS user_id,
    u.full_name,
    u.username,
    u.avatar_url,
    (
      p_trip_id IS NOT NULL AND (
        EXISTS (SELECT 1 FROM public.trips t WHERE t.id = p_trip_id AND t.organizer_id = u.id)
        OR EXISTS (SELECT 1 FROM public.members m WHERE m.trip_id = p_trip_id AND m.user_id = u.id)
      )
    ) AS already_member,
    (
      p_trip_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.trip_member_requests r
        WHERE r.trip_id = p_trip_id
          AND r.invited_user_id = u.id
          AND r.status = 'pending'
      )
    ) AS pending_invite
  FROM public.users u
  WHERE u.profile_completed = TRUE
    AND (
      u.full_name ILIKE '%' || v_escaped || '%' ESCAPE '\'
      OR COALESCE(u.username, '') ILIKE '%' || v_escaped || '%' ESCAPE '\'
      OR u.id::text ILIKE v_escaped || '%' ESCAPE '\'
    )
  ORDER BY
    CASE
      WHEN LOWER(COALESCE(u.username, '')) = LOWER(v_q) THEN 0
      WHEN LOWER(u.full_name) = LOWER(v_q) THEN 1
      ELSE 2
    END,
    u.full_name
  LIMIT 15;
END;
$$;

REVOKE ALL ON FUNCTION public.search_registered_users(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_registered_users(TEXT, UUID) TO authenticated;

-- 5. Helper: recalculate shared equal splits on a trip
CREATE OR REPLACE FUNCTION public.recalculate_trip_shared_splits(p_trip_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_member_ids UUID[];
  v_exp RECORD;
  v_count INTEGER;
  v_base BIGINT;
  v_rem BIGINT;
  v_idx INTEGER;
  v_mid UUID;
BEGIN
  SELECT ARRAY_AGG(id ORDER BY created_at, id) INTO v_member_ids
  FROM public.members
  WHERE trip_id = p_trip_id;

  v_count := COALESCE(array_length(v_member_ids, 1), 0);
  IF v_count <= 0 THEN
    RETURN;
  END IF;

  FOR v_exp IN
    SELECT id, amount_minor
    FROM public.expenses
    WHERE trip_id = p_trip_id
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
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_trip_shared_splits(UUID) FROM PUBLIC, anon, authenticated;

-- 6. Invite a registered user to a trip (allowed for both Trip Lead and regular members)
CREATE OR REPLACE FUNCTION public.invite_user_to_trip(
  p_trip_id UUID,
  p_target_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_trip public.trips%ROWTYPE;
  v_target public.users%ROWTYPE;
  v_actor_name TEXT := '';
  v_request_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;

  IF NOT public.is_trip_member(p_trip_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_a_trip_member');
  END IF;

  SELECT * INTO v_trip FROM public.trips WHERE id = p_trip_id;
  IF NOT FOUND OR v_trip.archived OR v_trip.read_only THEN
    RETURN jsonb_build_object('ok', false, 'error', 'trip_unavailable');
  END IF;

  SELECT * INTO v_target FROM public.users WHERE id = p_target_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'user_not_found');
  END IF;

  IF v_trip.organizer_id = p_target_user_id OR EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.trip_id = p_trip_id AND m.user_id = p_target_user_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_member');
  END IF;

  SELECT COALESCE(NULLIF(TRIM(u.full_name), ''), 'Trip Member')
  INTO v_actor_name
  FROM public.users u WHERE u.id = v_uid;

  INSERT INTO public.trip_member_requests (
    trip_id,
    invited_user_id,
    invited_by_user_id,
    invited_by_name,
    status,
    responded_at
  )
  VALUES (p_trip_id, p_target_user_id, v_uid, v_actor_name, 'pending', NULL)
  ON CONFLICT (trip_id, invited_user_id) DO UPDATE SET
    invited_by_user_id = EXCLUDED.invited_by_user_id,
    invited_by_name = EXCLUDED.invited_by_name,
    status = 'pending',
    created_at = NOW(),
    responded_at = NULL
  RETURNING id INTO v_request_id;

  INSERT INTO public.activity_logs (trip_id, actor_user_id, actor_name, action, entity_type, summary)
  VALUES (
    p_trip_id,
    v_uid,
    v_actor_name,
    'invited',
    'member',
    v_actor_name || ' invited ' || COALESCE(NULLIF(TRIM(v_target.full_name), ''), 'a member')
  );

  RETURN jsonb_build_object(
    'ok', true,
    'requestId', v_request_id,
    'invitedUserId', v_target.id,
    'fullName', v_target.full_name,
    'username', v_target.username,
    'avatarUrl', v_target.avatar_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.invite_user_to_trip(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_user_to_trip(UUID, UUID) TO authenticated;

-- 7. Fetch pending direct trip invitations for the signed-in user
CREATE OR REPLACE FUNCTION public.get_my_pending_trip_invites()
RETURNS TABLE (
  request_id UUID,
  trip_id UUID,
  trip_name TEXT,
  start_date DATE,
  end_date DATE,
  invited_by_name TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    r.id AS request_id,
    t.id AS trip_id,
    t.name AS trip_name,
    t.start_date,
    t.end_date,
    r.invited_by_name,
    r.created_at
  FROM public.trip_member_requests r
  JOIN public.trips t ON t.id = r.trip_id
  WHERE r.invited_user_id = (select auth.uid())
    AND r.status = 'pending'
    AND t.archived = FALSE
  ORDER BY r.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_pending_trip_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_pending_trip_invites() TO authenticated;

-- 8. Respond (Accept or Decline) to a direct trip invitation
CREATE OR REPLACE FUNCTION public.respond_to_trip_invite(
  p_request_id UUID,
  p_accept BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_req public.trip_member_requests%ROWTYPE;
  v_trip public.trips%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_member_id UUID;
  v_member_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;

  SELECT * INTO v_req
  FROM public.trip_member_requests
  WHERE id = p_request_id AND invited_user_id = v_uid
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invite_not_found');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', true, 'status', v_req.status, 'tripId', v_req.trip_id);
  END IF;

  IF NOT p_accept THEN
    UPDATE public.trip_member_requests
    SET status = 'declined', responded_at = NOW()
    WHERE id = v_req.id;
    RETURN jsonb_build_object('ok', true, 'status', 'declined', 'tripId', v_req.trip_id);
  END IF;

  SELECT * INTO v_trip FROM public.trips WHERE id = v_req.trip_id;
  IF NOT FOUND OR v_trip.archived THEN
    RETURN jsonb_build_object('ok', false, 'error', 'trip_unavailable');
  END IF;

  SELECT * INTO v_user FROM public.users WHERE id = v_uid;
  v_member_name := COALESCE(NULLIF(TRIM(v_user.full_name), ''), 'Member');

  UPDATE public.trip_member_requests
  SET status = 'accepted', responded_at = NOW()
  WHERE id = v_req.id;

  IF v_trip.organizer_id = v_uid THEN
    RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'tripId', v_trip.id);
  END IF;

  INSERT INTO public.members (
    trip_id,
    user_id,
    full_name,
    username,
    avatar_url,
    email,
    role,
    expected_contribution_minor,
    fund_minor,
    pay_mode
  )
  VALUES (
    v_trip.id,
    v_uid,
    v_member_name,
    v_user.username,
    v_user.avatar_url,
    COALESCE(v_user.email, ''),
    'member',
    0,
    0,
    'cash'
  )
  ON CONFLICT (trip_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_member_id;

  IF v_member_id IS NOT NULL THEN
    PERFORM public.recalculate_trip_shared_splits(v_trip.id);
    INSERT INTO public.activity_logs (trip_id, actor_user_id, actor_name, action, entity_type, summary)
    VALUES (v_trip.id, v_uid, v_member_name, 'joined', 'member', v_member_name || ' joined the trip');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'accepted',
    'tripId', v_trip.id,
    'memberId', v_member_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_trip_invite(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_trip_invite(UUID, BOOLEAN) TO authenticated;

-- 9. Transfer Trip Lead ownership (Trip Lead only)
CREATE OR REPLACE FUNCTION public.transfer_trip_ownership(
  p_trip_id UUID,
  p_new_lead_member_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_trip public.trips%ROWTYPE;
  v_target public.members%ROWTYPE;
  v_actor_name TEXT := 'Trip Lead';
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;

  SELECT * INTO v_trip FROM public.trips WHERE id = p_trip_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'trip_not_found');
  END IF;

  IF v_trip.organizer_id <> v_uid AND NOT public.is_trip_admin(p_trip_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'only_trip_lead_can_transfer');
  END IF;

  SELECT * INTO v_target
  FROM public.members
  WHERE id = p_new_lead_member_id AND trip_id = p_trip_id;

  IF NOT FOUND OR v_target.user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'target_must_be_registered_member');
  END IF;

  UPDATE public.trips
  SET organizer_id = v_target.user_id, updated_at = NOW()
  WHERE id = p_trip_id;

  UPDATE public.members
  SET role = CASE WHEN id = p_new_lead_member_id THEN 'admin' ELSE 'member' END
  WHERE trip_id = p_trip_id;

  SELECT COALESCE(NULLIF(TRIM(u.full_name), ''), 'Trip Lead')
  INTO v_actor_name
  FROM public.users u WHERE u.id = v_uid;

  INSERT INTO public.activity_logs (trip_id, actor_user_id, actor_name, action, entity_type, summary)
  VALUES (
    p_trip_id,
    v_uid,
    v_actor_name,
    'updated',
    'trip',
    v_actor_name || ' transferred Trip Lead to ' || v_target.full_name
  );

  RETURN jsonb_build_object(
    'ok', true,
    'newOrganizerId', v_target.user_id,
    'newLeadMemberId', v_target.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_trip_ownership(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_trip_ownership(UUID, UUID) TO authenticated;

-- 10. Update accept_trip_invitation to also snapshot username & avatar_url
CREATE OR REPLACE FUNCTION public.accept_trip_invitation(
  p_token_or_code TEXT,
  p_link_member_id UUID DEFAULT NULL,
  p_member_name TEXT DEFAULT NULL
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
  v_member_name TEXT := '';
  v_username TEXT := NULL;
  v_avatar_url TEXT := NULL;
  v_member_id UUID;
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

  SELECT
    COALESCE(au.email, ''),
    COALESCE(
      NULLIF(TRIM(p_member_name), ''),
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
    full_name = CASE
      WHEN COALESCE(TRIM(p_member_name), '') <> '' AND COALESCE(TRIM(public.users.full_name), '') = '' THEN TRIM(p_member_name)
      WHEN COALESCE(public.users.full_name, '') = '' THEN EXCLUDED.full_name
      ELSE public.users.full_name
    END;

  SELECT
    COALESCE(NULLIF(TRIM(p_member_name), ''), NULLIF(TRIM(u.full_name), ''), v_full_name),
    COALESCE(NULLIF(u.email, ''), v_email),
    u.username,
    u.avatar_url
  INTO v_member_name, v_email, v_username, v_avatar_url
  FROM public.users u
  WHERE u.id = v_uid;

  IF v_trip.organizer_id = v_uid THEN
    RETURN jsonb_build_object('status', 'already_member', 'tripId', v_trip.id, 'role', 'admin');
  END IF;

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

  IF p_link_member_id IS NOT NULL THEN
    UPDATE public.members
    SET
      user_id = v_uid,
      email = v_email,
      username = COALESCE(v_username, username),
      avatar_url = COALESCE(v_avatar_url, avatar_url),
      full_name = COALESCE(NULLIF(TRIM(p_member_name), ''), full_name)
    WHERE id = p_link_member_id AND trip_id = v_trip.id AND user_id IS NULL
    RETURNING id INTO v_member_id;
  END IF;

  IF v_member_id IS NULL THEN
    SELECT id INTO v_member_id
    FROM public.members
    WHERE trip_id = v_trip.id
      AND user_id IS NULL
      AND LOWER(TRIM(full_name)) = LOWER(TRIM(v_member_name))
    ORDER BY created_at
    LIMIT 1;

    IF v_member_id IS NOT NULL THEN
      UPDATE public.members
      SET
        user_id = v_uid,
        email = v_email,
        username = COALESCE(v_username, username),
        avatar_url = COALESCE(v_avatar_url, avatar_url)
      WHERE id = v_member_id;
    END IF;
  END IF;

  IF v_member_id IS NULL THEN
    INSERT INTO public.members (
      trip_id, user_id, full_name, username, avatar_url, email, role,
      expected_contribution_minor, fund_minor, pay_mode
    )
    VALUES (
      v_trip.id, v_uid, v_member_name, v_username, v_avatar_url, v_email, 'member',
      0, 0, 'cash'
    )
    ON CONFLICT (trip_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_member_id;

    IF v_member_id IS NULL THEN
      SELECT * INTO v_existing_member
      FROM public.members
      WHERE trip_id = v_trip.id AND user_id = v_uid
      LIMIT 1;
      RETURN jsonb_build_object(
        'status', 'already_member',
        'tripId', v_trip.id,
        'memberId', v_existing_member.id,
        'role', COALESCE(v_existing_member.role, 'member')
      );
    END IF;

    PERFORM public.recalculate_trip_shared_splits(v_trip.id);
  END IF;

  UPDATE public.trip_member_requests
  SET status = 'accepted', responded_at = NOW()
  WHERE trip_id = v_trip.id AND invited_user_id = v_uid AND status = 'pending';

  INSERT INTO public.activity_logs (trip_id, actor_user_id, actor_name, action, entity_type, summary)
  VALUES (v_trip.id, v_uid, v_member_name, 'joined', 'member', v_member_name || ' joined the trip');

  RETURN jsonb_build_object(
    'status', 'joined',
    'tripId', v_trip.id,
    'memberId', v_member_id,
    'role', 'member'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_trip_invitation(TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_trip_invitation(TEXT, UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
