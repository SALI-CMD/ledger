-- Remove redundant permissive INSERT policy on public.users (FOR ALL policy already covers INSERT)
DROP POLICY IF EXISTS "Users can insert own profile" ON public.users;

-- Restrict helper/trigger SECURITY DEFINER function execution privileges
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_trip_organizer(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_organizer(UUID) TO authenticated;

-- Add covering indexes for foreign keys
CREATE INDEX IF NOT EXISTS idx_activity_logs_trip ON public.activity_logs(trip_id);
CREATE INDEX IF NOT EXISTS idx_expense_splits_member ON public.expense_splits(member_id);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON public.expenses(category_id);
CREATE INDEX IF NOT EXISTS idx_expenses_paid_by_member ON public.expenses(paid_by_member_id);
CREATE INDEX IF NOT EXISTS idx_settlements_member ON public.settlements(member_id);
CREATE INDEX IF NOT EXISTS idx_shared_reports_trip ON public.shared_reports(trip_id);
