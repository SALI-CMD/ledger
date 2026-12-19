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
