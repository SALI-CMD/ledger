-- Enable Supabase Realtime replication for cross-device live sync (idempotent)
-- Safe to run multiple times; preserves existing Row Level Security (RLS) policies.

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
