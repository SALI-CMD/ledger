-- Migration 013: First-time profile setup (username, avatar_url, profile_completed)
-- Preserves all existing user accounts (backfilled with profile_completed = TRUE) and trip data.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN NOT NULL DEFAULT TRUE;

-- Enforce case-insensitive uniqueness on non-empty usernames
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
  ON public.users (LOWER(username))
  WHERE username IS NOT NULL AND TRIM(username) <> '';

-- Allow auth sign-ups created with profile_completed=false metadata to enter first-time setup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_profile_completed BOOLEAN := COALESCE((NEW.raw_user_meta_data->>'profile_completed')::BOOLEAN, TRUE);
BEGIN
  INSERT INTO public.users (id, email, phone, full_name, avatar_url, profile_completed)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NEW.phone,
    CASE
      WHEN v_profile_completed = FALSE THEN ''
      ELSE COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
        CASE
          WHEN COALESCE(NEW.email, '') <> '' THEN split_part(NEW.email, '@', 1)
          ELSE ''
        END
      )
    END,
    COALESCE(
      NEW.raw_user_meta_data->>'avatar_url',
      NEW.raw_user_meta_data->>'picture'
    ),
    v_profile_completed
  )
  ON CONFLICT (id) DO UPDATE SET
    email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.users.email END,
    phone = COALESCE(EXCLUDED.phone, public.users.phone),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url),
    profile_completed = public.users.profile_completed OR EXCLUDED.profile_completed,
    updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Case-insensitive username availability check (safe for client lookup without exposing user rows)
CREATE OR REPLACE FUNCTION public.check_username_available(p_username TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_clean TEXT := LOWER(TRIM(COALESCE(p_username, '')));
  v_uid UUID := (select auth.uid());
BEGIN
  IF v_clean !~ '^[a-z0-9_]{3,24}$' THEN
    RETURN FALSE;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE LOWER(u.username) = v_clean
      AND (v_uid IS NULL OR u.id <> v_uid)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_username_available(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_username_available(TEXT) TO authenticated, anon;

-- Atomic first-time profile setup completion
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
  v_email TEXT := '';
  v_full_name TEXT := TRIM(COALESCE(p_full_name, ''));
  v_username TEXT := LOWER(TRIM(COALESCE(p_username, '')));
  v_avatar TEXT := NULLIF(TRIM(COALESCE(p_avatar_url, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;

  IF CHAR_LENGTH(v_full_name) < 2 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_full_name');
  END IF;

  IF v_username !~ '^[a-z0-9_]{3,24}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_username');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.users u
    WHERE LOWER(u.username) = v_username AND u.id <> v_uid
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'username_taken');
  END IF;

  SELECT COALESCE(au.email, '') INTO v_email FROM auth.users au WHERE au.id = v_uid;

  INSERT INTO public.users (id, email, full_name, username, avatar_url, profile_completed)
  VALUES (v_uid, v_email, v_full_name, v_username, v_avatar, TRUE)
  ON CONFLICT (id) DO UPDATE SET
    email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.users.email END,
    full_name = EXCLUDED.full_name,
    username = EXCLUDED.username,
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url),
    profile_completed = TRUE,
    updated_at = NOW();

  RETURN jsonb_build_object(
    'ok', true,
    'fullName', v_full_name,
    'username', v_username,
    'avatarUrl', v_avatar
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'username_taken');
END;
$$;

REVOKE ALL ON FUNCTION public.complete_user_profile(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_user_profile(TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
