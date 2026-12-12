-- Non-destructive migration: add per-member `fund_minor` column and backfill
-- from legacy `contributions` without deleting `public.contributions`.

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS fund_minor BIGINT CHECK (fund_minor >= 0);

UPDATE public.members m
SET fund_minor = COALESCE((
  SELECT SUM(c.amount_minor)
  FROM public.contributions c
  WHERE c.member_id = m.id
), 0)
WHERE m.fund_minor IS NULL;

-- Update shared report RPC so `members` includes `fund_minor`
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
