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

-- Multi-user roles, invitations, and role-based RLS (idempotent sync with 008 & 009)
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

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_by_name TEXT;
CREATE INDEX IF NOT EXISTS idx_expenses_created_by ON public.expenses(created_by_user_id);

ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor ON public.activity_logs(actor_user_id);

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
CREATE INDEX IF NOT EXISTS idx_trip_invitations_created_by ON public.trip_invitations(created_by);
ALTER TABLE public.trip_invitations ENABLE ROW LEVEL SECURITY;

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

DROP POLICY IF EXISTS "Organizers manage own trips" ON public.trips;
DROP POLICY IF EXISTS "Trip members view trips" ON public.trips;
DROP POLICY IF EXISTS "Admins insert own trips" ON public.trips;
DROP POLICY IF EXISTS "Admins update own trips" ON public.trips;
DROP POLICY IF EXISTS "Admins delete own trips" ON public.trips;
CREATE POLICY "Trip members view trips" ON public.trips FOR SELECT TO authenticated USING (organizer_id = (select auth.uid()) OR public.is_trip_member(id));
CREATE POLICY "Admins insert own trips" ON public.trips FOR INSERT TO authenticated WITH CHECK (organizer_id = (select auth.uid()));
CREATE POLICY "Admins update own trips" ON public.trips FOR UPDATE TO authenticated USING (organizer_id = (select auth.uid()) OR public.is_trip_admin(id)) WITH CHECK (organizer_id = (select auth.uid()) OR public.is_trip_admin(id));
CREATE POLICY "Admins delete own trips" ON public.trips FOR DELETE TO authenticated USING (public.is_trip_admin(id));

DROP POLICY IF EXISTS "Organizers manage trip categories" ON public.categories;
DROP POLICY IF EXISTS "Trip members view categories" ON public.categories;
DROP POLICY IF EXISTS "Admins insert trip categories" ON public.categories;
DROP POLICY IF EXISTS "Admins update trip categories" ON public.categories;
DROP POLICY IF EXISTS "Admins delete trip categories" ON public.categories;
CREATE POLICY "Trip members view categories" ON public.categories FOR SELECT TO authenticated USING (public.is_trip_member(trip_id));
CREATE POLICY "Admins insert trip categories" ON public.categories FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update trip categories" ON public.categories FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete trip categories" ON public.categories FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Organizers manage trip members" ON public.members;
DROP POLICY IF EXISTS "Trip members view members" ON public.members;
DROP POLICY IF EXISTS "Admins insert trip members" ON public.members;
DROP POLICY IF EXISTS "Admins update trip members" ON public.members;
DROP POLICY IF EXISTS "Admins delete trip members" ON public.members;
CREATE POLICY "Trip members view members" ON public.members FOR SELECT TO authenticated USING (public.is_trip_member(trip_id));
CREATE POLICY "Admins insert trip members" ON public.members FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update trip members" ON public.members FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete trip members" ON public.members FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Organizers manage trip contributions" ON public.contributions;
DROP POLICY IF EXISTS "Trip members view contributions" ON public.contributions;
DROP POLICY IF EXISTS "Admins insert trip contributions" ON public.contributions;
DROP POLICY IF EXISTS "Admins update trip contributions" ON public.contributions;
DROP POLICY IF EXISTS "Admins delete trip contributions" ON public.contributions;
CREATE POLICY "Trip members view contributions" ON public.contributions FOR SELECT TO authenticated USING (public.is_trip_member(trip_id));
CREATE POLICY "Admins insert trip contributions" ON public.contributions FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update trip contributions" ON public.contributions FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete trip contributions" ON public.contributions FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Organizers manage trip expenses" ON public.expenses;
DROP POLICY IF EXISTS "Trip members view expenses" ON public.expenses;
DROP POLICY IF EXISTS "Trip members insert expenses" ON public.expenses;
DROP POLICY IF EXISTS "Trip members update expenses" ON public.expenses;
DROP POLICY IF EXISTS "Trip members delete expenses" ON public.expenses;
CREATE POLICY "Trip members view expenses" ON public.expenses FOR SELECT TO authenticated USING (public.is_trip_member(trip_id));
CREATE POLICY "Trip members insert expenses" ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (
    public.is_trip_member(trip_id)
    AND EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_id AND t.read_only = FALSE)
    AND (public.is_trip_admin(trip_id) OR created_by_user_id = (select auth.uid()))
  );
CREATE POLICY "Trip members update expenses" ON public.expenses FOR UPDATE TO authenticated
  USING (public.is_trip_admin(trip_id) OR (public.is_trip_member(trip_id) AND created_by_user_id = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_id AND t.read_only = FALSE)))
  WITH CHECK (public.is_trip_admin(trip_id) OR (public.is_trip_member(trip_id) AND created_by_user_id = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_id AND t.read_only = FALSE)));
CREATE POLICY "Trip members delete expenses" ON public.expenses FOR DELETE TO authenticated
  USING (public.is_trip_admin(trip_id) OR (public.is_trip_member(trip_id) AND created_by_user_id = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_id AND t.read_only = FALSE)));

DROP POLICY IF EXISTS "Organizers manage trip expense splits" ON public.expense_splits;
DROP POLICY IF EXISTS "Trip members view expense splits" ON public.expense_splits;
DROP POLICY IF EXISTS "Trip members insert own expense splits" ON public.expense_splits;
DROP POLICY IF EXISTS "Trip members update own expense splits" ON public.expense_splits;
DROP POLICY IF EXISTS "Trip members delete own expense splits" ON public.expense_splits;
CREATE POLICY "Trip members view expense splits" ON public.expense_splits FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.expenses e WHERE e.id = expense_id AND public.is_trip_member(e.trip_id)));
CREATE POLICY "Trip members insert own expense splits" ON public.expense_splits FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.expenses e JOIN public.trips t ON t.id = e.trip_id WHERE e.id = expense_id AND (public.is_trip_admin(e.trip_id) OR (public.is_trip_member(e.trip_id) AND e.created_by_user_id = (select auth.uid()) AND t.read_only = FALSE))));
CREATE POLICY "Trip members update own expense splits" ON public.expense_splits FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.expenses e JOIN public.trips t ON t.id = e.trip_id WHERE e.id = expense_id AND (public.is_trip_admin(e.trip_id) OR (public.is_trip_member(e.trip_id) AND e.created_by_user_id = (select auth.uid()) AND t.read_only = FALSE))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.expenses e JOIN public.trips t ON t.id = e.trip_id WHERE e.id = expense_id AND (public.is_trip_admin(e.trip_id) OR (public.is_trip_member(e.trip_id) AND e.created_by_user_id = (select auth.uid()) AND t.read_only = FALSE))));
CREATE POLICY "Trip members delete own expense splits" ON public.expense_splits FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.expenses e JOIN public.trips t ON t.id = e.trip_id WHERE e.id = expense_id AND (public.is_trip_admin(e.trip_id) OR (public.is_trip_member(e.trip_id) AND e.created_by_user_id = (select auth.uid()) AND t.read_only = FALSE))));

DROP POLICY IF EXISTS "Organizers manage trip settlements" ON public.settlements;
DROP POLICY IF EXISTS "Trip members view settlements" ON public.settlements;
DROP POLICY IF EXISTS "Admins insert trip settlements" ON public.settlements;
DROP POLICY IF EXISTS "Admins update trip settlements" ON public.settlements;
DROP POLICY IF EXISTS "Admins delete trip settlements" ON public.settlements;
CREATE POLICY "Trip members view settlements" ON public.settlements FOR SELECT TO authenticated USING (public.is_trip_member(trip_id));
CREATE POLICY "Admins insert trip settlements" ON public.settlements FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update trip settlements" ON public.settlements FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete trip settlements" ON public.settlements FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Organizers manage shared reports" ON public.shared_reports;
DROP POLICY IF EXISTS "Trip members view shared reports" ON public.shared_reports;
DROP POLICY IF EXISTS "Admins insert shared reports" ON public.shared_reports;
DROP POLICY IF EXISTS "Admins update shared reports" ON public.shared_reports;
DROP POLICY IF EXISTS "Admins delete shared reports" ON public.shared_reports;
CREATE POLICY "Trip members view shared reports" ON public.shared_reports FOR SELECT TO authenticated USING (public.is_trip_member(trip_id));
CREATE POLICY "Admins insert shared reports" ON public.shared_reports FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins update shared reports" ON public.shared_reports FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete shared reports" ON public.shared_reports FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Organizers manage activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Trip members view activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Trip members insert activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admins update activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admins delete activity logs" ON public.activity_logs;
CREATE POLICY "Trip members view activity logs" ON public.activity_logs FOR SELECT TO authenticated USING (public.is_trip_member(trip_id));
CREATE POLICY "Trip members insert activity logs" ON public.activity_logs FOR INSERT TO authenticated WITH CHECK (public.is_trip_member(trip_id));
CREATE POLICY "Admins update activity logs" ON public.activity_logs FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));
CREATE POLICY "Admins delete activity logs" ON public.activity_logs FOR DELETE TO authenticated USING (public.is_trip_admin(trip_id));

DROP POLICY IF EXISTS "Admins manage trip invitations" ON public.trip_invitations;
CREATE POLICY "Admins manage trip invitations" ON public.trip_invitations FOR ALL TO authenticated USING (public.is_trip_admin(trip_id)) WITH CHECK (public.is_trip_admin(trip_id));

CREATE OR REPLACE FUNCTION public.get_trip_invitation_preview(p_token_or_code TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_clean TEXT := TRIM(COALESCE(p_token_or_code, ''));
  v_inv public.trip_invitations%ROWTYPE;
  v_trip public.trips%ROWTYPE;
BEGIN
  IF v_clean = '' THEN RETURN jsonb_build_object('valid', FALSE, 'error', 'invalid_code'); END IF;
  SELECT * INTO v_inv FROM public.trip_invitations WHERE (invite_token = v_clean OR UPPER(join_code) = UPPER(v_clean)) AND is_active = TRUE AND (expires_at IS NULL OR expires_at > NOW()) LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('valid', FALSE, 'error', 'not_found'); END IF;
  SELECT * INTO v_trip FROM public.trips WHERE id = v_inv.trip_id;
  IF NOT FOUND OR v_trip.archived THEN RETURN jsonb_build_object('valid', FALSE, 'error', 'trip_unavailable'); END IF;
  RETURN jsonb_build_object(
    'valid', TRUE,
    'tripId', v_trip.id,
    'tripName', v_trip.name,
    'destination', v_trip.destination,
    'startDate', v_trip.start_date,
    'endDate', v_trip.end_date,
    'status', v_trip.status,
    'memberCount', (SELECT count(*) FROM public.members m WHERE m.trip_id = v_trip.id),
    'unlinkedMembers', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'fullName', m.full_name) ORDER BY m.created_at) FROM public.members m WHERE m.trip_id = v_trip.id AND m.user_id IS NULL), '[]'::jsonb)
  );
END;
$$;

DROP FUNCTION IF EXISTS public.accept_trip_invitation(TEXT, UUID);
CREATE OR REPLACE FUNCTION public.accept_trip_invitation(p_token_or_code TEXT, p_link_member_id UUID DEFAULT NULL, p_member_name TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  IF v_uid IS NULL THEN RETURN jsonb_build_object('error', 'authentication_required'); END IF;
  SELECT * INTO v_inv FROM public.trip_invitations WHERE (invite_token = v_clean OR UPPER(join_code) = UPPER(v_clean)) AND is_active = TRUE AND (expires_at IS NULL OR expires_at > NOW()) LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'invalid_or_expired_invite'); END IF;
  SELECT * INTO v_trip FROM public.trips WHERE id = v_inv.trip_id;
  IF NOT FOUND OR v_trip.archived THEN RETURN jsonb_build_object('error', 'trip_unavailable'); END IF;
  SELECT COALESCE(au.email, ''), COALESCE(NULLIF(TRIM(p_member_name), ''), NULLIF(TRIM(au.raw_user_meta_data->>'full_name'), ''), NULLIF(TRIM(au.raw_user_meta_data->>'name'), ''), NULLIF(split_part(COALESCE(au.email, ''), '@', 1), ''), 'Member') INTO v_email, v_full_name FROM auth.users au WHERE au.id = v_uid;
  INSERT INTO public.users (id, email, full_name) VALUES (v_uid, v_email, v_full_name) ON CONFLICT (id) DO UPDATE SET email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.users.email END, full_name = CASE WHEN COALESCE(TRIM(p_member_name), '') <> '' AND COALESCE(TRIM(public.users.full_name), '') = '' THEN TRIM(p_member_name) WHEN COALESCE(public.users.full_name, '') = '' THEN EXCLUDED.full_name ELSE public.users.full_name END;
  SELECT COALESCE(NULLIF(TRIM(p_member_name), ''), NULLIF(TRIM(u.full_name), ''), v_full_name), COALESCE(NULLIF(u.email, ''), v_email) INTO v_member_name, v_email FROM public.users u WHERE u.id = v_uid;
  IF v_trip.organizer_id = v_uid THEN RETURN jsonb_build_object('status', 'already_member', 'tripId', v_trip.id, 'role', 'admin'); END IF;
  SELECT * INTO v_existing_member FROM public.members WHERE trip_id = v_trip.id AND user_id = v_uid LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('status', 'already_member', 'tripId', v_trip.id, 'memberId', v_existing_member.id, 'role', v_existing_member.role); END IF;
  IF p_link_member_id IS NOT NULL THEN
    UPDATE public.members SET user_id = v_uid, email = v_email, full_name = COALESCE(NULLIF(TRIM(p_member_name), ''), full_name) WHERE id = p_link_member_id AND trip_id = v_trip.id AND user_id IS NULL RETURNING id INTO v_member_id;
  END IF;
  IF v_member_id IS NULL THEN
    SELECT id INTO v_member_id FROM public.members WHERE trip_id = v_trip.id AND user_id IS NULL AND LOWER(TRIM(full_name)) = LOWER(TRIM(v_member_name)) ORDER BY created_at LIMIT 1;
    IF v_member_id IS NOT NULL THEN UPDATE public.members SET user_id = v_uid, email = v_email WHERE id = v_member_id; END IF;
  END IF;
  IF v_member_id IS NULL THEN
    INSERT INTO public.members (trip_id, user_id, full_name, email, role, expected_contribution_minor, fund_minor, pay_mode) VALUES (v_trip.id, v_uid, v_member_name, v_email, 'member', 0, 0, 'cash') ON CONFLICT (trip_id, user_id) WHERE user_id IS NOT NULL DO NOTHING RETURNING id INTO v_member_id;
    IF v_member_id IS NULL THEN
      SELECT * INTO v_existing_member FROM public.members WHERE trip_id = v_trip.id AND user_id = v_uid LIMIT 1;
      RETURN jsonb_build_object('status', 'already_member', 'tripId', v_trip.id, 'memberId', v_existing_member.id, 'role', COALESCE(v_existing_member.role, 'member'));
    END IF;
    SELECT ARRAY_AGG(id ORDER BY created_at, id) INTO v_member_ids FROM public.members WHERE trip_id = v_trip.id;
    v_count := COALESCE(array_length(v_member_ids, 1), 0);
    IF v_count > 0 THEN
      FOR v_exp IN SELECT id, amount_minor FROM public.expenses WHERE trip_id = v_trip.id AND (payment_source = 'pooled_fund' OR split_type = 'equal_all') LOOP
        DELETE FROM public.expense_splits WHERE expense_id = v_exp.id;
        v_base := v_exp.amount_minor / v_count;
        v_rem := v_exp.amount_minor % v_count;
        v_idx := 0;
        FOREACH v_mid IN ARRAY v_member_ids LOOP
          v_idx := v_idx + 1;
          INSERT INTO public.expense_splits (expense_id, member_id, amount_minor) VALUES (v_exp.id, v_mid, v_base + CASE WHEN v_idx <= v_rem THEN 1 ELSE 0 END);
        END LOOP;
      END LOOP;
    END IF;
  END IF;
  INSERT INTO public.activity_logs (trip_id, actor_user_id, actor_name, action, entity_type, summary) VALUES (v_trip.id, v_uid, v_member_name, 'joined', 'member', v_member_name || ' joined the trip');
  RETURN jsonb_build_object('status', 'joined', 'tripId', v_trip.id, 'memberId', v_member_id, 'role', 'member');
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.trip_invitations TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_trip_invitation_preview(TEXT) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.accept_trip_invitation(TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_trip_invitation(TEXT, UUID, TEXT) TO authenticated;

DROP POLICY IF EXISTS "Organizers manage own trip assets" ON storage.objects;
CREATE POLICY "Organizers manage own trip assets" ON storage.objects
  FOR ALL TO authenticated USING (
    bucket_id = 'trip-assets' AND (
      (select auth.uid())::text = (storage.foldername(name))[1]
      OR EXISTS (SELECT 1 FROM public.trips t WHERE t.id::text = (storage.foldername(name))[1] AND public.is_trip_member(t.id))
    )
  ) WITH CHECK (
    bucket_id = 'trip-assets' AND (
      (select auth.uid())::text = (storage.foldername(name))[1]
      OR EXISTS (SELECT 1 FROM public.trips t WHERE t.id::text = (storage.foldername(name))[1] AND public.is_trip_member(t.id))
    )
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
    'activity_logs',
    'trip_invitations'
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

-- Support simplified Create/Edit Trip form (Trip Name + Start Date + End Date, INR default, date range check)
ALTER TABLE public.trips
  ALTER COLUMN destination SET DEFAULT '',
  ALTER COLUMN estimated_budget_minor SET DEFAULT 0,
  ALTER COLUMN expected_contribution_minor SET DEFAULT 0,
  ALTER COLUMN currency SET DEFAULT 'INR';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'trips_name_nonempty_check'
      AND conrelid = 'public.trips'::regclass
  ) THEN
    ALTER TABLE public.trips
      ADD CONSTRAINT trips_name_nonempty_check CHECK (char_length(trim(name)) > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'trips_date_range_check'
      AND conrelid = 'public.trips'::regclass
  ) THEN
    ALTER TABLE public.trips
      ADD CONSTRAINT trips_date_range_check CHECK (end_date >= start_date);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.sync_trip_defaults()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.name := TRIM(COALESCE(NEW.name, ''));
  NEW.destination := COALESCE(NULLIF(TRIM(COALESCE(NEW.destination, '')), ''), NEW.name);
  NEW.currency := COALESCE(NULLIF(TRIM(COALESCE(NEW.currency, '')), ''), 'INR');
  NEW.estimated_budget_minor := COALESCE(NEW.estimated_budget_minor, 0);
  NEW.expected_contribution_minor := COALESCE(NEW.expected_contribution_minor, 0);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_trip_defaults ON public.trips;
CREATE TRIGGER trg_sync_trip_defaults
  BEFORE INSERT OR UPDATE ON public.trips
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_trip_defaults();

-- ============================================================================
-- Inbound-Only WhatsApp Cloud API Phone Verification & Existing Account Migration
-- ============================================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phone_e164_hash TEXT,
  ADD COLUMN IF NOT EXISTS phone_verification_method TEXT,
  ADD COLUMN IF NOT EXISTS legacy_migrated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_phone_verification_method_check'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_phone_verification_method_check
      CHECK (phone_verification_method IN ('whatsapp_inbound', 'independent_sms', 'migrated_confirmed_phone'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_verified_phone_hash
  ON public.users (phone_e164_hash)
  WHERE phone_verified = TRUE AND phone_e164_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_phone_verified
  ON public.users (phone_verified)
  WHERE phone_verified = TRUE;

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

CREATE OR REPLACE FUNCTION public.is_phone_verified_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = (select auth.uid()) AND u.phone_verified = TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.is_phone_verified_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_phone_verified_user() TO authenticated;

DROP POLICY IF EXISTS "Require verified phone" ON public.trips;
CREATE POLICY "Require verified phone" ON public.trips AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.categories;
CREATE POLICY "Require verified phone" ON public.categories AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.members;
CREATE POLICY "Require verified phone" ON public.members AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.contributions;
CREATE POLICY "Require verified phone" ON public.contributions AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.expenses;
CREATE POLICY "Require verified phone" ON public.expenses AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.expense_splits;
CREATE POLICY "Require verified phone" ON public.expense_splits AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.settlements;
CREATE POLICY "Require verified phone" ON public.settlements AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.shared_reports;
CREATE POLICY "Require verified phone" ON public.shared_reports AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.trip_invitations;
CREATE POLICY "Require verified phone" ON public.trip_invitations AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());
DROP POLICY IF EXISTS "Require verified phone" ON public.activity_logs;
CREATE POLICY "Require verified phone" ON public.activity_logs AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.is_phone_verified_user()) WITH CHECK (public.is_phone_verified_user());

CREATE TABLE IF NOT EXISTS public.whatsapp_verification_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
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

ALTER TABLE public.whatsapp_verification_challenges
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_wa_challenges_session
  ON public.whatsapp_verification_challenges (id, origin_session_hash);
CREATE INDEX IF NOT EXISTS idx_wa_challenges_user_session
  ON public.whatsapp_verification_challenges (user_id, id, origin_session_hash);
CREATE INDEX IF NOT EXISTS idx_wa_challenges_expires
  ON public.whatsapp_verification_challenges (expires_at);
CREATE INDEX IF NOT EXISTS idx_wa_challenges_phone_hash
  ON public.whatsapp_verification_challenges (phone_e164_hash);

ALTER TABLE public.whatsapp_verification_challenges ENABLE ROW LEVEL SECURITY;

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

CREATE TABLE IF NOT EXISTS public.whatsapp_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  hit_count INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.whatsapp_rate_limits ENABLE ROW LEVEL SECURITY;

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
    RETURN jsonb_build_object('allowed', false, 'remaining', 0, 'reset_at', v_reset_at, 'retry_after_seconds', v_retry_after);
  END IF;

  RETURN jsonb_build_object('allowed', true, 'remaining', GREATEST(0, p_limit - v_row.hit_count), 'reset_at', v_reset_at, 'retry_after_seconds', 0);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_whatsapp_rate_limit(TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_whatsapp_rate_limit(TEXT, INT, INT) TO service_role;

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
  INSERT INTO public.whatsapp_webhook_events (wamid, recipient_phone_number_id, sender_kind, outcome)
  VALUES (p_wamid, COALESCE(p_recipient_phone_number_id, ''), COALESCE(p_sender_kind, 'missing'), 'ignored')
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
    UPDATE public.whatsapp_webhook_events SET outcome = 'no_match' WHERE id = v_event_id;
    RETURN jsonb_build_object('status', 'no_match', 'event_id', v_event_id);
  END IF;

  IF v_challenge.consumed_at IS NOT NULL OR v_challenge.status = 'consumed' THEN
    UPDATE public.whatsapp_webhook_events SET outcome = 'already_consumed', challenge_id = v_challenge.id WHERE id = v_event_id;
    RETURN jsonb_build_object('status', 'already_consumed', 'challenge_id', v_challenge.id);
  END IF;

  IF v_challenge.expires_at <= NOW() THEN
    UPDATE public.whatsapp_verification_challenges
    SET status = CASE WHEN status = 'pending' THEN 'expired' ELSE status END,
        status_reason = COALESCE(status_reason, 'challenge_expired')
    WHERE id = v_challenge.id;
    UPDATE public.whatsapp_webhook_events SET outcome = 'expired', challenge_id = v_challenge.id WHERE id = v_event_id;
    RETURN jsonb_build_object('status', 'expired', 'challenge_id', v_challenge.id);
  END IF;

  IF v_challenge.status = 'verified' THEN
    UPDATE public.whatsapp_webhook_events SET outcome = 'already_consumed', challenge_id = v_challenge.id WHERE id = v_event_id;
    RETURN jsonb_build_object('status', 'already_verified', 'challenge_id', v_challenge.id);
  END IF;

  IF NOT COALESCE(p_has_sender_phone, FALSE) OR NULLIF(COALESCE(p_sender_phone_hash, ''), '') IS NULL THEN
    UPDATE public.whatsapp_verification_challenges
    SET status = 'hidden_sender', status_reason = 'sender_phone_hidden_or_bsuid_only', matched_wamid = p_wamid
    WHERE id = v_challenge.id;
    UPDATE public.whatsapp_webhook_events SET outcome = 'hidden_sender', challenge_id = v_challenge.id WHERE id = v_event_id;
    RETURN jsonb_build_object('status', 'hidden_sender', 'challenge_id', v_challenge.id);
  END IF;

  IF p_sender_phone_hash <> v_challenge.phone_e164_hash THEN
    UPDATE public.whatsapp_verification_challenges
    SET status = 'sender_mismatch', status_reason = 'sender_phone_mismatch', matched_wamid = p_wamid
    WHERE id = v_challenge.id;
    UPDATE public.whatsapp_webhook_events SET outcome = 'sender_mismatch', challenge_id = v_challenge.id WHERE id = v_event_id;
    RETURN jsonb_build_object('status', 'sender_mismatch', 'challenge_id', v_challenge.id);
  END IF;

  UPDATE public.whatsapp_verification_challenges
  SET status = 'verified', status_reason = NULL, matched_wamid = p_wamid, verified_at = NOW()
  WHERE id = v_challenge.id;
  UPDATE public.whatsapp_webhook_events SET outcome = 'verified', challenge_id = v_challenge.id WHERE id = v_event_id;

  RETURN jsonb_build_object('status', 'verified', 'challenge_id', v_challenge.id);
END;
$$;

REVOKE ALL ON FUNCTION public.process_whatsapp_inbound_verification(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_whatsapp_inbound_verification(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN) TO service_role;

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
  WHERE id = p_challenge_id AND origin_session_hash = p_origin_session_hash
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
    SELECT 1 FROM public.users u
    WHERE u.phone_verified = TRUE
      AND u.phone_e164_hash = v_challenge.phone_e164_hash
      AND (p_user_id IS NULL OR u.id <> p_user_id)
  ) INTO v_phone_in_use;

  IF v_phone_in_use THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_already_verified');
  END IF;

  UPDATE public.whatsapp_verification_challenges
  SET status = 'consumed', consumed_at = NOW()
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
    WHERE u.phone_verified = TRUE AND u.phone_e164_hash = p_phone_e164_hash AND u.id <> p_user_id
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

  RETURN jsonb_build_object('ok', true, 'user_id', p_user_id, 'method', p_method);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_user_phone_verified_server(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_user_phone_verified_server(UUID, TEXT, TEXT, TEXT) TO service_role;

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

REVOKE ALL ON TABLE public.whatsapp_verification_challenges FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_webhook_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_verification_challenges TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_webhook_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_rate_limits TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.users TO service_role;

NOTIFY pgrst, 'reload schema';
