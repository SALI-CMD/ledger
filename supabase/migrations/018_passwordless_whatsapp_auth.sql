-- Migration 018: Passwordless mobile-only WhatsApp auth, server/DB security enforcement,
-- and safe legacy account migration before disabling legacy email login.

-- 1. Track legacy email account migration state
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS legacy_migrated_at TIMESTAMPTZ;

-- 2. Never trust user-editable raw_user_meta_data for phone_verified!
-- Only server-controlled raw_app_meta_data or auth.users.phone_confirmed_at can set phone_verified.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_profile_completed BOOLEAN := COALESCE((NEW.raw_user_meta_data->>'profile_completed')::BOOLEAN, FALSE);
  v_username TEXT := NULLIF(LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'username', ''))), '');
  v_phone_verified BOOLEAN := COALESCE((NEW.raw_app_meta_data->>'phone_verified')::BOOLEAN, FALSE)
    OR (NEW.phone IS NOT NULL AND NEW.phone_confirmed_at IS NOT NULL);
  v_phone_hash TEXT := NULLIF(TRIM(COALESCE(NEW.raw_app_meta_data->>'phone_e164_hash', '')), '');
  v_phone_method TEXT := NULLIF(TRIM(COALESCE(NEW.raw_app_meta_data->>'phone_verification_method', '')), '');
  v_phone_verified_at TIMESTAMPTZ := CASE
    WHEN v_phone_verified THEN COALESCE(NEW.phone_confirmed_at, NOW())
    ELSE NULL
  END;
BEGIN
  INSERT INTO public.users (
    id,
    email,
    phone,
    full_name,
    username,
    avatar_url,
    profile_completed,
    phone_verified,
    phone_verified_at,
    phone_e164_hash,
    phone_verification_method
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NEW.phone,
    CASE
      WHEN v_profile_completed = FALSE THEN ''
      ELSE COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
        COALESCE(v_username, '')
      )
    END,
    v_username,
    COALESCE(
      NEW.raw_user_meta_data->>'avatar_url',
      NEW.raw_user_meta_data->>'picture'
    ),
    v_profile_completed,
    v_phone_verified,
    v_phone_verified_at,
    v_phone_hash,
    CASE WHEN v_phone_verified THEN COALESCE(v_phone_method, 'whatsapp_inbound') ELSE NULL END
  )
  ON CONFLICT (id) DO UPDATE SET
    email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.users.email END,
    phone = COALESCE(EXCLUDED.phone, public.users.phone),
    username = COALESCE(public.users.username, EXCLUDED.username),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url),
    profile_completed = public.users.profile_completed OR EXCLUDED.profile_completed,
    phone_verified = public.users.phone_verified OR EXCLUDED.phone_verified,
    phone_verified_at = COALESCE(public.users.phone_verified_at, EXCLUDED.phone_verified_at),
    phone_e164_hash = COALESCE(public.users.phone_e164_hash, EXCLUDED.phone_e164_hash),
    phone_verification_method = COALESCE(public.users.phone_verification_method, EXCLUDED.phone_verification_method),
    updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 3. Block direct PostgREST client tampering on BOTH INSERT and UPDATE of verification columns
CREATE OR REPLACE FUNCTION public.protect_user_phone_verification_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF COALESCE((SELECT current_setting('request.jwt.claim.role', true)), '') IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.phone_verified IS TRUE
         OR NEW.phone_verified_at IS NOT NULL
         OR NEW.phone_e164_hash IS NOT NULL
         OR NEW.phone_verification_method IS NOT NULL THEN
        RAISE EXCEPTION 'phone verification columns are server-managed' USING ERRCODE = '42501';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.phone_verified IS DISTINCT FROM OLD.phone_verified
         OR NEW.phone_verified_at IS DISTINCT FROM OLD.phone_verified_at
         OR NEW.phone_e164_hash IS DISTINCT FROM OLD.phone_e164_hash
         OR NEW.phone_verification_method IS DISTINCT FROM OLD.phone_verification_method
         OR NEW.legacy_migrated_at IS DISTINCT FROM OLD.legacy_migrated_at THEN
        RAISE EXCEPTION 'phone verification columns are server-managed' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_user_phone_verification ON public.users;
CREATE TRIGGER trg_protect_user_phone_verification
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_phone_verification_columns();

-- 4. Database helper + RESTRICTIVE RLS policies enforcing phone verification for trip access
CREATE OR REPLACE FUNCTION public.is_phone_verified_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = (select auth.uid())
      AND u.phone_verified = TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.is_phone_verified_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_phone_verified_user() TO authenticated;

-- Enforce phone verification at the database RLS layer without loosening any existing permissive policies
DROP POLICY IF EXISTS "Require verified phone" ON public.trips;
CREATE POLICY "Require verified phone" ON public.trips AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.categories;
CREATE POLICY "Require verified phone" ON public.categories AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.members;
CREATE POLICY "Require verified phone" ON public.members AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.contributions;
CREATE POLICY "Require verified phone" ON public.contributions AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.expenses;
CREATE POLICY "Require verified phone" ON public.expenses AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.expense_splits;
CREATE POLICY "Require verified phone" ON public.expense_splits AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.settlements;
CREATE POLICY "Require verified phone" ON public.settlements AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.shared_reports;
CREATE POLICY "Require verified phone" ON public.shared_reports AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.trip_invitations;
CREATE POLICY "Require verified phone" ON public.trip_invitations AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

DROP POLICY IF EXISTS "Require verified phone" ON public.activity_logs;
CREATE POLICY "Require verified phone" ON public.activity_logs AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.is_phone_verified_user())
  WITH CHECK (public.is_phone_verified_user());

-- 5. Require server-verified phone before completing profile setup or accepting invitations
DROP FUNCTION IF EXISTS public.complete_user_profile(TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.complete_user_profile(
  p_full_name TEXT,
  p_username TEXT,
  p_avatar_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_name TEXT := TRIM(COALESCE(p_full_name, ''));
  v_username TEXT := LOWER(TRIM(COALESCE(p_username, '')));
  v_avatar TEXT := TRIM(COALESCE(p_avatar_url, ''));
  v_phone_verified BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;

  SELECT u.phone_verified INTO v_phone_verified
  FROM public.users u
  WHERE u.id = v_uid;

  IF NOT COALESCE(v_phone_verified, FALSE) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_verification_required');
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_full_name');
  END IF;
  IF v_username !~ '^[a-z0-9_]{3,24}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_username');
  END IF;
  IF v_avatar = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_avatar');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id <> v_uid AND LOWER(u.username) = v_username
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'username_taken');
  END IF;

  UPDATE public.users
  SET
    full_name = v_name,
    username = v_username,
    avatar_url = v_avatar,
    profile_completed = TRUE,
    updated_at = NOW()
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'full_name', v_name,
    'username', v_username,
    'avatar_url', v_avatar
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_user_profile(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_user_profile(TEXT, TEXT, TEXT) TO authenticated;

-- 6. Allow pre-login challenges (user_id NULL until verified/authenticated)
DROP FUNCTION IF EXISTS public.consume_whatsapp_verification_challenge(UUID, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.consume_whatsapp_verification_challenge(
  p_challenge_id UUID,
  p_origin_session_hash TEXT,
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_challenge public.whatsapp_verification_challenges%ROWTYPE;
BEGIN
  SELECT * INTO v_challenge
  FROM public.whatsapp_verification_challenges
  WHERE id = p_challenge_id
    AND origin_session_hash = p_origin_session_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'challenge_not_found');
  END IF;

  IF p_user_id IS NOT NULL AND v_challenge.user_id IS NOT NULL AND v_challenge.user_id <> p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'challenge_user_mismatch');
  END IF;

  IF v_challenge.consumed_at IS NOT NULL OR v_challenge.status = 'consumed' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'challenge_already_consumed');
  END IF;

  IF v_challenge.expires_at <= NOW() THEN
    UPDATE public.whatsapp_verification_challenges
    SET status = CASE WHEN status = 'pending' THEN 'expired' ELSE status END
    WHERE id = v_challenge.id;
    RETURN jsonb_build_object('ok', false, 'error', 'challenge_expired');
  END IF;

  IF v_challenge.status <> 'verified' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'challenge_not_verified', 'status', v_challenge.status);
  END IF;

  UPDATE public.whatsapp_verification_challenges
  SET status = 'consumed',
      consumed_at = NOW(),
      user_id = COALESCE(v_challenge.user_id, p_user_id)
  WHERE id = v_challenge.id;

  RETURN jsonb_build_object(
    'ok', true,
    'challenge_id', v_challenge.id,
    'user_id', COALESCE(v_challenge.user_id, p_user_id),
    'phone_e164_hash', v_challenge.phone_e164_hash,
    'requested_username', v_challenge.requested_username
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_whatsapp_verification_challenge(UUID, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_whatsapp_verification_challenge(UUID, TEXT, UUID) TO service_role;

-- 7. Update server-only phone verification helper to support migration flag cleanly
CREATE OR REPLACE FUNCTION public.mark_user_phone_verified_server(
  p_user_id UUID,
  p_phone_e164 TEXT,
  p_phone_e164_hash TEXT,
  p_method TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_conflict BOOLEAN := FALSE;
BEGIN
  IF p_method NOT IN ('whatsapp_inbound', 'independent_sms') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_verification_method');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.phone_verified = TRUE
      AND u.phone_e164_hash = p_phone_e164_hash
      AND u.id <> p_user_id
  ) INTO v_conflict;

  IF v_conflict THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_already_verified');
  END IF;

  UPDATE public.users
  SET
    phone = p_phone_e164,
    phone_verified = TRUE,
    phone_verified_at = COALESCE(phone_verified_at, NOW()),
    phone_e164_hash = p_phone_e164_hash,
    phone_verification_method = p_method,
    legacy_migrated_at = CASE
      WHEN email IS NOT NULL AND email <> '' AND email NOT LIKE '%@phone.tripledger.app'
        THEN COALESCE(legacy_migrated_at, NOW())
      ELSE legacy_migrated_at
    END,
    updated_at = NOW()
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'user_not_found');
  END IF;

  RETURN jsonb_build_object('ok', true, 'user_id', p_user_id, 'method', p_method);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_user_phone_verified_server(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_user_phone_verified_server(UUID, TEXT, TEXT, TEXT) TO service_role;
