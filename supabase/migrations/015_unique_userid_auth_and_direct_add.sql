-- Migration 015: Unique User ID authentication & direct member addition (no invite step)

-- 1. Preserve username metadata from Unique User ID signup inside handle_new_user()
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_profile_completed BOOLEAN := COALESCE((NEW.raw_user_meta_data->>'profile_completed')::BOOLEAN, TRUE);
  v_username TEXT := NULLIF(LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'username', ''))), '');
BEGIN
  INSERT INTO public.users (id, email, phone, full_name, username, avatar_url, profile_completed)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NEW.phone,
    CASE
      WHEN v_profile_completed = FALSE THEN ''
      ELSE COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
        COALESCE(v_username, split_part(COALESCE(NEW.email, ''), '@', 1))
      )
    END,
    v_username,
    COALESCE(
      NEW.raw_user_meta_data->>'avatar_url',
      NEW.raw_user_meta_data->>'picture'
    ),
    v_profile_completed
  )
  ON CONFLICT (id) DO UPDATE SET
    email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.users.email END,
    phone = COALESCE(EXCLUDED.phone, public.users.phone),
    username = COALESCE(public.users.username, EXCLUDED.username),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url),
    profile_completed = public.users.profile_completed OR EXCLUDED.profile_completed,
    updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 2. Resolve internal Supabase auth email from a Unique User ID (exact match only)
CREATE OR REPLACE FUNCTION public.resolve_login_email_by_username(p_username TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public, auth
AS $$
  SELECT au.email
  FROM public.users u
  JOIN auth.users au ON au.id = u.id
  WHERE LOWER(TRIM(COALESCE(u.username, ''))) = LOWER(TRIM(LEADING '@' FROM TRIM(COALESCE(p_username, ''))))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_login_email_by_username(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_login_email_by_username(TEXT) TO anon, authenticated;

-- 3. Directly add a registered user as a trip member immediately (no invite acceptance needed)
CREATE OR REPLACE FUNCTION public.add_registered_user_to_trip(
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
  v_member_name TEXT := '';
  v_member_id UUID;
  v_existing_id UUID;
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

  v_member_name := COALESCE(NULLIF(TRIM(v_target.full_name), ''), NULLIF(TRIM(v_target.username), ''), 'Member');

  IF v_trip.organizer_id = p_target_user_id THEN
    RETURN jsonb_build_object('ok', true, 'status', 'already_member', 'fullName', v_member_name);
  END IF;

  SELECT id INTO v_existing_id
  FROM public.members
  WHERE trip_id = p_trip_id AND user_id = p_target_user_id
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'status', 'already_member', 'memberId', v_existing_id, 'fullName', v_member_name);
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
    p_trip_id,
    p_target_user_id,
    v_member_name,
    v_target.username,
    v_target.avatar_url,
    COALESCE(v_target.email, ''),
    'member',
    0,
    0,
    'cash'
  )
  ON CONFLICT (trip_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_member_id;

  IF v_member_id IS NOT NULL THEN
    PERFORM public.recalculate_trip_shared_splits(p_trip_id);

    SELECT COALESCE(NULLIF(TRIM(u.full_name), ''), NULLIF(TRIM(u.username), ''), 'Member')
    INTO v_actor_name
    FROM public.users u WHERE u.id = v_uid;

    INSERT INTO public.activity_logs (trip_id, actor_user_id, actor_name, action, entity_type, summary)
    VALUES (
      p_trip_id,
      v_uid,
      v_actor_name,
      'added',
      'member',
      v_actor_name || ' added ' || v_member_name
    );
  END IF;

  UPDATE public.trip_member_requests
  SET status = 'accepted', responded_at = NOW()
  WHERE trip_id = p_trip_id AND invited_user_id = p_target_user_id AND status = 'pending';

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'added',
    'memberId', COALESCE(v_member_id, v_existing_id),
    'fullName', v_member_name,
    'username', v_target.username,
    'avatarUrl', v_target.avatar_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.add_registered_user_to_trip(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_registered_user_to_trip(UUID, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
