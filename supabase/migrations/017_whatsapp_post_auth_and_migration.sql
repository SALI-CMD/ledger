-- Migration 017: Bind inbound WhatsApp verification to authenticated post-email-confirmation users,
-- guard phone_verified columns against client tampering, and migrate existing accounts safely.

-- 1. Track verification method & legacy migration metadata on public.users
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone_verification_method TEXT
    CHECK (phone_verification_method IN ('whatsapp_inbound', 'independent_sms', 'migrated_confirmed_phone'));

-- Backfill existing users whose Supabase Auth phone was already independently confirmed prior to this migration
UPDATE public.users u
SET
  phone = COALESCE(u.phone, au.phone),
  phone_verified = TRUE,
  phone_verified_at = COALESCE(u.phone_verified_at, au.phone_confirmed_at, NOW()),
  phone_verification_method = COALESCE(u.phone_verification_method, 'migrated_confirmed_phone')
FROM auth.users au
WHERE u.id = au.id
  AND u.phone_verified = FALSE
  AND au.phone IS NOT NULL
  AND au.phone_confirmed_at IS NOT NULL;

-- 2. Protect server-verified phone columns on public.users from direct PostgREST client updates
CREATE OR REPLACE FUNCTION public.protect_user_phone_verification_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF COALESCE((SELECT current_setting('request.jwt.claim.role', true)), '') IN ('anon', 'authenticated') THEN
    IF NEW.phone_verified IS DISTINCT FROM OLD.phone_verified
       OR NEW.phone_verified_at IS DISTINCT FROM OLD.phone_verified_at
       OR NEW.phone_e164_hash IS DISTINCT FROM OLD.phone_e164_hash
       OR NEW.phone_verification_method IS DISTINCT FROM OLD.phone_verification_method THEN
      RAISE EXCEPTION 'phone verification columns are server-managed' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_user_phone_verification ON public.users;
CREATE TRIGGER trg_protect_user_phone_verification
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_phone_verification_columns();

-- 3. Bind verification challenges directly to authenticated user_id
ALTER TABLE public.whatsapp_verification_challenges
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_wa_challenges_user_session
  ON public.whatsapp_verification_challenges (user_id, id, origin_session_hash);

-- 4. Update single-use consumption RPC to enforce both originating session and authenticated user_id
DROP FUNCTION IF EXISTS public.consume_whatsapp_verification_challenge(UUID, TEXT);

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
  v_phone_in_use BOOLEAN := FALSE;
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

  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.phone_verified = TRUE
      AND u.phone_e164_hash = v_challenge.phone_e164_hash
      AND (p_user_id IS NULL OR u.id <> p_user_id)
  ) INTO v_phone_in_use;

  IF v_phone_in_use THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_already_verified');
  END IF;

  UPDATE public.whatsapp_verification_challenges
  SET status = 'consumed',
      consumed_at = NOW()
  WHERE id = v_challenge.id;

  RETURN jsonb_build_object(
    'ok', true,
    'challenge_id', v_challenge.id,
    'user_id', v_challenge.user_id,
    'phone_e164_hash', v_challenge.phone_e164_hash,
    'requested_username', v_challenge.requested_username
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_whatsapp_verification_challenge(UUID, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_whatsapp_verification_challenge(UUID, TEXT, UUID) TO service_role;

-- 5. Server-only atomic phone verification updater (preserves all existing trips, members, expenses, and profile data)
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
    SELECT 1
    FROM public.users u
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
    updated_at = NOW()
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'user_not_found');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'user_id', p_user_id,
    'method', p_method
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_user_phone_verified_server(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_user_phone_verified_server(UUID, TEXT, TEXT, TEXT) TO service_role;
