-- Migration 016: Inbound-only WhatsApp Cloud API phone verification
-- Preserves all existing users, trips, members, expenses, and RLS policies.

-- 1. Verified phone tracking on public.users (no raw public exposure; unique verified phone constraint)
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phone_e164_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_verified_phone_hash
  ON public.users (phone_e164_hash)
  WHERE phone_verified = TRUE AND phone_e164_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_phone_verified
  ON public.users (phone_verified)
  WHERE phone_verified = TRUE;

-- Preserve existing handle_new_user behavior while recording server-verified phone fields
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_profile_completed BOOLEAN := COALESCE((NEW.raw_user_meta_data->>'profile_completed')::BOOLEAN, TRUE);
  v_username TEXT := NULLIF(LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'username', ''))), '');
  v_phone_verified BOOLEAN := COALESCE((NEW.raw_user_meta_data->>'phone_verified')::BOOLEAN, FALSE);
  v_phone_hash TEXT := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'phone_e164_hash', '')), '');
  v_phone_verified_at TIMESTAMPTZ := CASE
    WHEN v_phone_verified THEN COALESCE((NEW.raw_user_meta_data->>'phone_verified_at')::TIMESTAMPTZ, NOW())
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
    phone_e164_hash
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
        COALESCE(v_username, split_part(COALESCE(NEW.email, ''), '@', 1))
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
    v_phone_hash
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
    updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 2. Hashed inbound verification challenges (no raw codes or raw phone numbers persisted)
CREATE TABLE IF NOT EXISTS public.whatsapp_verification_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash TEXT NOT NULL UNIQUE,
  phone_e164_hash TEXT NOT NULL,
  origin_session_hash TEXT NOT NULL,
  requested_username TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'hidden_sender', 'sender_mismatch', 'expired', 'consumed', 'failed')),
  status_reason TEXT,
  matched_wamid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_wa_challenges_session
  ON public.whatsapp_verification_challenges (id, origin_session_hash);

CREATE INDEX IF NOT EXISTS idx_wa_challenges_expires
  ON public.whatsapp_verification_challenges (expires_at);

CREATE INDEX IF NOT EXISTS idx_wa_challenges_phone_hash
  ON public.whatsapp_verification_challenges (phone_e164_hash);

ALTER TABLE public.whatsapp_verification_challenges ENABLE ROW LEVEL SECURITY;

-- 3. Durable Meta webhook event log & message.id (wamid) deduplication (minimized PII-free data)
CREATE TABLE IF NOT EXISTS public.whatsapp_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wamid TEXT NOT NULL UNIQUE,
  recipient_phone_number_id TEXT NOT NULL,
  sender_kind TEXT NOT NULL
    CHECK (sender_kind IN ('phone', 'bsuid_hidden', 'missing', 'non_text', 'invalid_command')),
  outcome TEXT NOT NULL
    CHECK (outcome IN ('verified', 'duplicate', 'no_match', 'hidden_sender', 'sender_mismatch', 'expired', 'already_consumed', 'wrong_recipient', 'ignored', 'error')),
  challenge_id UUID REFERENCES public.whatsapp_verification_challenges(id) ON DELETE SET NULL,
  error_detail TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wa_webhook_events_received
  ON public.whatsapp_webhook_events (received_at);

ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;

-- 4. Distributed rate-limit buckets shared across serverless instances
CREATE TABLE IF NOT EXISTS public.whatsapp_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  hit_count INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.whatsapp_rate_limits ENABLE ROW LEVEL SECURITY;

-- Atomic distributed fixed-window rate limiter
CREATE OR REPLACE FUNCTION public.consume_whatsapp_rate_limit(
  p_bucket_key TEXT,
  p_limit INT,
  p_window_seconds INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_row public.whatsapp_rate_limits%ROWTYPE;
  v_reset_at TIMESTAMPTZ;
  v_retry_after INT;
BEGIN
  IF p_limit <= 0 OR p_window_seconds <= 0 THEN
    RETURN jsonb_build_object('allowed', false, 'remaining', 0, 'retry_after_seconds', 60);
  END IF;

  INSERT INTO public.whatsapp_rate_limits (bucket_key, window_started_at, hit_count, updated_at)
  VALUES (p_bucket_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_started_at = CASE
      WHEN public.whatsapp_rate_limits.window_started_at + make_interval(secs => p_window_seconds) <= v_now
        THEN v_now
      ELSE public.whatsapp_rate_limits.window_started_at
    END,
    hit_count = CASE
      WHEN public.whatsapp_rate_limits.window_started_at + make_interval(secs => p_window_seconds) <= v_now
        THEN 1
      ELSE public.whatsapp_rate_limits.hit_count + 1
    END,
    updated_at = v_now
  RETURNING * INTO v_row;

  v_reset_at := v_row.window_started_at + make_interval(secs => p_window_seconds);
  v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_reset_at - v_now)))::INT);

  IF v_row.hit_count > p_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'reset_at', v_reset_at,
      'retry_after_seconds', v_retry_after
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'remaining', GREATEST(0, p_limit - v_row.hit_count),
    'reset_at', v_reset_at,
    'retry_after_seconds', 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_whatsapp_rate_limit(TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_whatsapp_rate_limit(TEXT, INT, INT) TO service_role;

-- 5. Atomic inbound WhatsApp webhook processor (deduplicates by wamid and commits atomically)
CREATE OR REPLACE FUNCTION public.process_whatsapp_inbound_verification(
  p_wamid TEXT,
  p_recipient_phone_number_id TEXT,
  p_code_hash TEXT,
  p_sender_phone_hash TEXT,
  p_has_sender_phone BOOLEAN,
  p_sender_kind TEXT,
  p_is_text_command BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_event_id UUID;
  v_challenge public.whatsapp_verification_challenges%ROWTYPE;
BEGIN
  -- Deduplicate strictly by Meta message.id (wamid)
  INSERT INTO public.whatsapp_webhook_events (
    wamid,
    recipient_phone_number_id,
    sender_kind,
    outcome
  )
  VALUES (
    p_wamid,
    COALESCE(p_recipient_phone_number_id, ''),
    COALESCE(p_sender_kind, 'missing'),
    'ignored'
  )
  ON CONFLICT (wamid) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RETURN jsonb_build_object('status', 'duplicate', 'wamid', p_wamid);
  END IF;

  IF NOT COALESCE(p_is_text_command, FALSE) OR NULLIF(COALESCE(p_code_hash, ''), '') IS NULL THEN
    RETURN jsonb_build_object('status', 'ignored', 'event_id', v_event_id);
  END IF;

  SELECT * INTO v_challenge
  FROM public.whatsapp_verification_challenges
  WHERE code_hash = p_code_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    UPDATE public.whatsapp_webhook_events
    SET outcome = 'no_match'
    WHERE id = v_event_id;

    RETURN jsonb_build_object('status', 'no_match', 'event_id', v_event_id);
  END IF;

  IF v_challenge.consumed_at IS NOT NULL OR v_challenge.status = 'consumed' THEN
    UPDATE public.whatsapp_webhook_events
    SET outcome = 'already_consumed', challenge_id = v_challenge.id
    WHERE id = v_event_id;

    RETURN jsonb_build_object('status', 'already_consumed', 'challenge_id', v_challenge.id);
  END IF;

  IF v_challenge.expires_at <= NOW() THEN
    UPDATE public.whatsapp_verification_challenges
    SET status = CASE WHEN status = 'pending' THEN 'expired' ELSE status END,
        status_reason = COALESCE(status_reason, 'challenge_expired')
    WHERE id = v_challenge.id;

    UPDATE public.whatsapp_webhook_events
    SET outcome = 'expired', challenge_id = v_challenge.id
    WHERE id = v_event_id;

    RETURN jsonb_build_object('status', 'expired', 'challenge_id', v_challenge.id);
  END IF;

  IF v_challenge.status = 'verified' THEN
    UPDATE public.whatsapp_webhook_events
    SET outcome = 'already_consumed', challenge_id = v_challenge.id
    WHERE id = v_event_id;

    RETURN jsonb_build_object('status', 'already_verified', 'challenge_id', v_challenge.id);
  END IF;

  -- Never verify when Meta omits the sender's real phone (e.g. username/BSUID-only privacy mode)
  IF NOT COALESCE(p_has_sender_phone, FALSE) OR NULLIF(COALESCE(p_sender_phone_hash, ''), '') IS NULL THEN
    UPDATE public.whatsapp_verification_challenges
    SET status = 'hidden_sender',
        status_reason = 'sender_phone_hidden_or_bsuid_only',
        matched_wamid = p_wamid
    WHERE id = v_challenge.id;

    UPDATE public.whatsapp_webhook_events
    SET outcome = 'hidden_sender', challenge_id = v_challenge.id
    WHERE id = v_event_id;

    RETURN jsonb_build_object('status', 'hidden_sender', 'challenge_id', v_challenge.id);
  END IF;

  -- Reject mismatching sender phone numbers
  IF p_sender_phone_hash <> v_challenge.phone_e164_hash THEN
    UPDATE public.whatsapp_verification_challenges
    SET status = 'sender_mismatch',
        status_reason = 'sender_phone_mismatch',
        matched_wamid = p_wamid
    WHERE id = v_challenge.id;

    UPDATE public.whatsapp_webhook_events
    SET outcome = 'sender_mismatch', challenge_id = v_challenge.id
    WHERE id = v_event_id;

    RETURN jsonb_build_object('status', 'sender_mismatch', 'challenge_id', v_challenge.id);
  END IF;

  -- Unexpired challenge + Meta-verified matching E.164 sender phone -> mark verified atomically
  UPDATE public.whatsapp_verification_challenges
  SET status = 'verified',
      status_reason = NULL,
      matched_wamid = p_wamid,
      verified_at = NOW()
  WHERE id = v_challenge.id;

  UPDATE public.whatsapp_webhook_events
  SET outcome = 'verified', challenge_id = v_challenge.id
  WHERE id = v_event_id;

  RETURN jsonb_build_object('status', 'verified', 'challenge_id', v_challenge.id);
END;
$$;

REVOKE ALL ON FUNCTION public.process_whatsapp_inbound_verification(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_whatsapp_inbound_verification(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN) TO service_role;

-- 6. Single-use atomic challenge consumption bound to originating session
CREATE OR REPLACE FUNCTION public.consume_whatsapp_verification_challenge(
  p_challenge_id UUID,
  p_origin_session_hash TEXT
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
    'phone_e164_hash', v_challenge.phone_e164_hash,
    'requested_username', v_challenge.requested_username
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_whatsapp_verification_challenge(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_whatsapp_verification_challenge(UUID, TEXT) TO service_role;

-- 7. Data minimization purge helper (removes expired/consumed records & stale buckets)
CREATE OR REPLACE FUNCTION public.purge_expired_whatsapp_verification_data(
  p_challenge_retention_hours INT DEFAULT 24,
  p_event_retention_days INT DEFAULT 7
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_challenges_deleted INT := 0;
  v_events_deleted INT := 0;
  v_limits_deleted INT := 0;
BEGIN
  DELETE FROM public.whatsapp_verification_challenges
  WHERE expires_at < NOW() - make_interval(hours => GREATEST(1, p_challenge_retention_hours))
     OR (consumed_at IS NOT NULL AND consumed_at < NOW() - make_interval(hours => GREATEST(1, p_challenge_retention_hours)));
  GET DIAGNOSTICS v_challenges_deleted = ROW_COUNT;

  DELETE FROM public.whatsapp_webhook_events
  WHERE received_at < NOW() - make_interval(days => GREATEST(1, p_event_retention_days));
  GET DIAGNOSTICS v_events_deleted = ROW_COUNT;

  DELETE FROM public.whatsapp_rate_limits
  WHERE updated_at < NOW() - INTERVAL '2 hours';
  GET DIAGNOSTICS v_limits_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'challenges_deleted', v_challenges_deleted,
    'events_deleted', v_events_deleted,
    'rate_limits_deleted', v_limits_deleted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_whatsapp_verification_data(INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_expired_whatsapp_verification_data(INT, INT) TO service_role;
