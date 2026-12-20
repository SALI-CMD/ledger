import {
  createSupabaseServiceClient,
  createSupabaseUserResolver,
  createSupabaseWhatsAppStore,
} from '../../_lib/supabaseAdminStore.js';
import {
  handleCreateChallengeRequest,
  jsonResponse,
  readWhatsAppConfigFromEnv,
  safeMonitorLog,
} from '../../_lib/whatsappVerification.js';

export async function POST(request: Request): Promise<Response> {
  try {
    const config = readWhatsAppConfigFromEnv();
    const client = createSupabaseServiceClient();
    const store = createSupabaseWhatsAppStore(client);
    const resolver = createSupabaseUserResolver(client);
    return await handleCreateChallengeRequest(request, config, store, resolver);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown_error';
    safeMonitorLog('error', 'challenge_create_failed', { message: msg });
    if (
      msg.includes('SUPABASE_SECRET_KEY') ||
      msg.includes('SUPABASE_SERVICE_ROLE_KEY') ||
      msg.includes('Missing SUPABASE_URL')
    ) {
      return jsonResponse(
        { error: 'WhatsApp verification server credentials are not configured yet.' },
        503
      );
    }
    return jsonResponse({ error: 'Unable to start WhatsApp verification.' }, 500);
  }
}
