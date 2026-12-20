-- Migration 019: Grant table privileges to service_role for server-only WhatsApp verification tables
-- Keeps anon and authenticated completely blocked (zero grants + RLS enabled with no public policies).

REVOKE ALL ON TABLE public.whatsapp_verification_challenges FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_webhook_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_rate_limits FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_verification_challenges TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_webhook_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_rate_limits TO service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE public.users TO service_role;
