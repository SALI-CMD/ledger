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

NOTIFY pgrst, 'reload schema';
