-- TripLedger Complete Idempotent Database Setup & Row Level Security (RLS)
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query.
-- Monetary values are stored as BIGINT integer minor units (e.g., paise for INR).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles / Users
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT DEFAULT '',
  phone TEXT,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  default_currency TEXT NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.users
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN email SET DEFAULT '';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone TEXT;

-- 2. Trips
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  destination TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  description TEXT,
  cover_image TEXT,
  estimated_budget_minor BIGINT NOT NULL DEFAULT 0 CHECK (estimated_budget_minor >= 0),
  expected_contribution_minor BIGINT NOT NULL DEFAULT 0 CHECK (expected_contribution_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'ongoing', 'completed')),
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  read_only BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Categories (per trip, supports default & custom categories + budgets)
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  budget_minor BIGINT NOT NULL DEFAULT 0 CHECK (budget_minor >= 0),
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  color TEXT NOT NULL DEFAULT '#134E3D',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (trip_id, name)
);

-- 4. Members (with fund_minor and pay_mode)
CREATE TABLE IF NOT EXISTS public.members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT,
  expected_contribution_minor BIGINT NOT NULL DEFAULT 0 CHECK (expected_contribution_minor >= 0),
  fund_minor BIGINT NOT NULL DEFAULT 0 CHECK (fund_minor >= 0),
  pay_mode TEXT NOT NULL DEFAULT 'cash' CHECK (pay_mode IN ('cash', 'gpay')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS fund_minor BIGINT CHECK (fund_minor >= 0);

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS pay_mode TEXT CHECK (pay_mode IN ('cash', 'gpay'));

-- 5. Contributions (Legacy fund collection history preserved)
CREATE TABLE IF NOT EXISTS public.contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  payment_date DATE NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'UPI', 'Bank Transfer', 'Card', 'Others')),
  transaction_ref TEXT,
  notes TEXT,
  screenshot_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  category_name TEXT NOT NULL,
  date_time TIMESTAMPTZ NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'UPI', 'Bank Transfer', 'Card', 'Others')),
  payment_source TEXT NOT NULL CHECK (payment_source IN ('pooled_fund', 'personal')),
  paid_by_member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  notes TEXT,
  receipt_url TEXT,
  split_type TEXT NOT NULL CHECK (split_type IN ('equal_all', 'selected', 'custom_amount', 'custom_percentage')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Expense Splits
CREATE TABLE IF NOT EXISTS public.expense_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  percentage NUMERIC(6, 2),
  UNIQUE (expense_id, member_id)
);

-- 8. Settlements
CREATE TABLE IF NOT EXISTS public.settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('refund', 'reimbursement', 'due_collection')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  completed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Shared Reports
CREATE TABLE IF NOT EXISTS public.shared_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  share_token TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  include_phone_numbers BOOLEAN NOT NULL DEFAULT FALSE,
  include_screenshots BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);

-- 10. Activity Logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_trips_organizer ON public.trips(organizer_id);
CREATE INDEX IF NOT EXISTS idx_members_trip ON public.members(trip_id);
CREATE INDEX IF NOT EXISTS idx_contributions_trip ON public.contributions(trip_id);
CREATE INDEX IF NOT EXISTS idx_contributions_member ON public.contributions(member_id);
CREATE INDEX IF NOT EXISTS idx_expenses_trip ON public.expenses(trip_id);
CREATE INDEX IF NOT EXISTS idx_expense_splits_expense ON public.expense_splits(expense_id);
CREATE INDEX IF NOT EXISTS idx_settlements_trip ON public.settlements(trip_id);
CREATE INDEX IF NOT EXISTS idx_shared_reports_token ON public.shared_reports(share_token);
CREATE INDEX IF NOT EXISTS idx_activity_logs_trip ON public.activity_logs(trip_id);
CREATE INDEX IF NOT EXISTS idx_expense_splits_member ON public.expense_splits(member_id);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON public.expenses(category_id);
CREATE INDEX IF NOT EXISTS idx_expenses_paid_by_member ON public.expenses(paid_by_member_id);
CREATE INDEX IF NOT EXISTS idx_settlements_member ON public.settlements(member_id);
CREATE INDEX IF NOT EXISTS idx_shared_reports_trip ON public.shared_reports(trip_id);

-- Auto-create & sync user profile on signup (leaves phone user full_name empty until entered)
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
    full_name = CASE
      WHEN COALESCE(public.users.full_name, '') = '' THEN EXCLUDED.full_name
      ELSE public.users.full_name
    END,
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url),
    updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

INSERT INTO public.users (id, email, phone, full_name, avatar_url)
SELECT
  au.id,
  COALESCE(au.email, ''),
  au.phone,
  COALESCE(
    au.raw_user_meta_data->>'full_name',
    au.raw_user_meta_data->>'name',
    CASE
      WHEN COALESCE(au.email, '') <> '' THEN split_part(au.email, '@', 1)
      ELSE ''
    END
  ),
  COALESCE(
    au.raw_user_meta_data->>'avatar_url',
    au.raw_user_meta_data->>'picture'
  )
FROM auth.users au
ON CONFLICT (id) DO NOTHING;

-- Enable Row Level Security on all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Helper function to check trip ownership
CREATE OR REPLACE FUNCTION public.is_trip_organizer(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trips
    WHERE id = p_trip_id AND organizer_id = (select auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_trip_organizer(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_organizer(UUID) TO authenticated;

-- RLS Policies (idempotent, scoped to authenticated role)
DROP POLICY IF EXISTS "Users can view and update own profile" ON public.users;
CREATE POLICY "Users can view and update own profile" ON public.users
  FOR ALL TO authenticated
  USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

DROP POLICY IF EXISTS "Users can insert own profile" ON public.users;

DROP POLICY IF EXISTS "Organizers manage own trips" ON public.trips;
CREATE POLICY "Organizers manage own trips" ON public.trips
  FOR ALL TO authenticated
  USING (organizer_id = (select auth.uid())) WITH CHECK (organizer_id = (select auth.uid()));

DROP POLICY IF EXISTS "Organizers manage trip categories" ON public.categories;
CREATE POLICY "Organizers manage trip categories" ON public.categories
  FOR ALL TO authenticated
  USING (public.is_trip_organizer(trip_id)) WITH CHECK (public.is_trip_organizer(trip_id));

DROP POLICY IF EXISTS "Organizers manage trip members" ON public.members;
CREATE POLICY "Organizers manage trip members" ON public.members
  FOR ALL TO authenticated
  USING (public.is_trip_organizer(trip_id)) WITH CHECK (public.is_trip_organizer(trip_id));

DROP POLICY IF EXISTS "Organizers manage trip contributions" ON public.contributions;
CREATE POLICY "Organizers manage trip contributions" ON public.contributions
  FOR ALL TO authenticated
  USING (public.is_trip_organizer(trip_id)) WITH CHECK (public.is_trip_organizer(trip_id));

DROP POLICY IF EXISTS "Organizers manage trip expenses" ON public.expenses;
CREATE POLICY "Organizers manage trip expenses" ON public.expenses
  FOR ALL TO authenticated
  USING (public.is_trip_organizer(trip_id)) WITH CHECK (public.is_trip_organizer(trip_id));

DROP POLICY IF EXISTS "Organizers manage trip expense splits" ON public.expense_splits;
CREATE POLICY "Organizers manage trip expense splits" ON public.expense_splits
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND public.is_trip_organizer(e.trip_id)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND public.is_trip_organizer(e.trip_id)
    )
  );

DROP POLICY IF EXISTS "Organizers manage trip settlements" ON public.settlements;
CREATE POLICY "Organizers manage trip settlements" ON public.settlements
  FOR ALL TO authenticated
  USING (public.is_trip_organizer(trip_id)) WITH CHECK (public.is_trip_organizer(trip_id));

DROP POLICY IF EXISTS "Organizers manage shared reports" ON public.shared_reports;
CREATE POLICY "Organizers manage shared reports" ON public.shared_reports
  FOR ALL TO authenticated
  USING (public.is_trip_organizer(trip_id)) WITH CHECK (public.is_trip_organizer(trip_id));

DROP POLICY IF EXISTS "Organizers manage activity logs" ON public.activity_logs;
CREATE POLICY "Organizers manage activity logs" ON public.activity_logs
  FOR ALL TO authenticated
  USING (public.is_trip_organizer(trip_id)) WITH CHECK (public.is_trip_organizer(trip_id));

-- Secure Read-Only RPC for Public Shared Reports
CREATE OR REPLACE FUNCTION public.get_shared_trip_report(p_token TEXT, p_password_hash TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_share public.shared_reports%ROWTYPE;
  v_trip public.trips%ROWTYPE;
BEGIN
  SELECT * INTO v_share
  FROM public.shared_reports
  WHERE share_token = p_token
    AND is_revoked = FALSE
    AND (expires_at IS NULL OR expires_at > NOW());

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;

  IF v_share.password_hash IS NOT NULL AND v_share.password_hash <> COALESCE(p_password_hash, '') THEN
    RETURN jsonb_build_object('error', 'password_required');
  END IF;

  SELECT * INTO v_trip FROM public.trips WHERE id = v_share.trip_id;

  RETURN jsonb_build_object(
    'trip', to_jsonb(v_trip),
    'share', jsonb_build_object(
      'includePhoneNumbers', v_share.include_phone_numbers,
      'includeScreenshots', v_share.include_screenshots,
      'createdAt', v_share.created_at
    ),
    'categories', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM public.categories c WHERE c.trip_id = v_trip.id), '[]'::jsonb),
    'members', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'trip_id', m.trip_id,
          'full_name', m.full_name,
          'phone', CASE WHEN v_share.include_phone_numbers THEN m.phone ELSE NULL END,
          'expected_contribution_minor', m.expected_contribution_minor,
          'fund_minor', m.fund_minor,
          'pay_mode', m.pay_mode,
          'notes', m.notes,
          'created_at', m.created_at
        )
      ) FROM public.members m WHERE m.trip_id = v_trip.id
    ), '[]'::jsonb),
    'contributions', '[]'::jsonb,
    'expenses', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(ex) || jsonb_build_object(
          'receipt_url', CASE WHEN v_share.include_screenshots THEN ex.receipt_url ELSE NULL END,
          'splits', COALESCE((SELECT jsonb_agg(to_jsonb(sp)) FROM public.expense_splits sp WHERE sp.expense_id = ex.id), '[]'::jsonb)
        )
      ) FROM public.expenses ex WHERE ex.trip_id = v_trip.id
    ), '[]'::jsonb),
    'settlements', COALESCE((SELECT jsonb_agg(to_jsonb(st)) FROM public.settlements st WHERE st.trip_id = v_trip.id), '[]'::jsonb)
  );
END;
$$;

-- Storage bucket for receipts & payment screenshots
INSERT INTO storage.buckets (id, name, public)
VALUES ('trip-assets', 'trip-assets', FALSE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Organizers manage own trip assets" ON storage.objects;
CREATE POLICY "Organizers manage own trip assets" ON storage.objects
  FOR ALL USING (
    bucket_id = 'trip-assets' AND auth.uid()::text = (storage.foldername(name))[1]
  ) WITH CHECK (
    bucket_id = 'trip-assets' AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Enable Supabase Realtime replication for cross-device live sync (idempotent)
DO $$
DECLARE
  t TEXT;
  sync_tables TEXT[] := ARRAY[
    'trips',
    'categories',
    'members',
    'contributions',
    'expenses',
    'expense_splits',
    'settlements',
    'shared_reports',
    'activity_logs'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY sync_tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
