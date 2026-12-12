-- Non-destructive migration: add per-member `pay_mode` column ('cash' | 'gpay')
-- and backfill from legacy `contributions` (UPI -> 'gpay', everything else -> 'cash')
-- without deleting phone, notes, expected_contribution_minor, or contributions.

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS pay_mode TEXT CHECK (pay_mode IN ('cash', 'gpay'));

UPDATE public.members m
SET pay_mode = COALESCE((
  SELECT CASE
    WHEN c.payment_method = 'UPI' THEN 'gpay'
    ELSE 'cash'
  END
  FROM public.contributions c
  WHERE c.member_id = m.id
  ORDER BY c.payment_date DESC, c.created_at DESC
  LIMIT 1
), 'cash')
WHERE m.pay_mode IS NULL;

-- Update shared report RPC so `members` includes `pay_mode`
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
