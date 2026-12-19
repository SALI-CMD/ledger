-- Support automatic member registration with user-provided name inside accept_trip_invitation
-- Drop old 2-arg overload so PostgREST resolves the 3-arg signature cleanly without ambiguity.

DROP FUNCTION IF EXISTS public.accept_trip_invitation(TEXT, UUID);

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

  SELECT COALESCE(NULLIF(TRIM(p_member_name), ''), NULLIF(TRIM(u.full_name), ''), v_full_name), COALESCE(NULLIF(u.email, ''), v_email)
  INTO v_member_name, v_email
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
    SET user_id = v_uid, email = v_email, full_name = COALESCE(NULLIF(TRIM(p_member_name), ''), full_name)
    WHERE id = p_link_member_id AND trip_id = v_trip.id AND user_id IS NULL
    RETURNING id INTO v_member_id;
  END IF;

  -- Auto-link unlinked member with matching name (prevents duplicates when admin pre-added them)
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
      SET user_id = v_uid, email = v_email
      WHERE id = v_member_id;
    END IF;
  END IF;

  -- Create a new Member row linked to auth.uid() with default contribution 0
  IF v_member_id IS NULL THEN
    INSERT INTO public.members (trip_id, user_id, full_name, email, role, expected_contribution_minor, fund_minor, pay_mode)
    VALUES (v_trip.id, v_uid, v_member_name, v_email, 'member', 0, 0, 'cash')
    ON CONFLICT (trip_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_member_id;

    -- Guard against concurrent double-submit: if conflict occurred, fetch existing and exit cleanly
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
