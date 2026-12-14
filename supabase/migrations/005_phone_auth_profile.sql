-- Migration 005: Support Supabase Phone OTP authentication alongside existing accounts
-- Preserves all existing trips, members, contributions, expenses, and user rows.

ALTER TABLE public.users
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN email SET DEFAULT '';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone TEXT;

CREATE INDEX IF NOT EXISTS idx_users_phone ON public.users(phone);

-- Auto-create profile row for phone or email auth users without overwriting existing names.
-- Brand-new phone users intentionally start with full_name = '' so the app prompts for their name once.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, phone, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NEW.phone,
    COALESCE(
      NEW.raw_user_meta_data->>'full_name',
      NEW.raw_user_meta_data->>'name',
      CASE
        WHEN COALESCE(NEW.email, '') <> '' THEN split_part(NEW.email, '@', 1)
        ELSE ''
      END
    ),
    COALESCE(
      NEW.raw_user_meta_data->>'avatar_url',
      NEW.raw_user_meta_data->>'picture'
    )
  )
  ON CONFLICT (id) DO UPDATE SET
    email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.users.email END,
    phone = COALESCE(EXCLUDED.phone, public.users.phone),
    updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Backfill phone for any existing auth.users rows missing it
UPDATE public.users u
SET phone = au.phone
FROM auth.users au
WHERE u.id = au.id
  AND u.phone IS NULL
  AND au.phone IS NOT NULL;
