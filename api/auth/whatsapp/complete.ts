import {
  createSupabaseAuthProvisioner,
  createSupabaseServiceClient,
  createSupabaseWhatsAppStore,
} from '../../_lib/supabaseAdminStore.js';
import {
  handleCompleteAuthRequest,
  jsonResponse,
  readWhatsAppConfigFromEnv,
  safeMonitorLog,
} from '../../_lib/whatsappVerification.js';

export async function POST(request: Request): Promise<Response> {
  try {
    const config = readWhatsAppConfigFromEnv();
    const client = createSupabaseServiceClient();
    const store = createSupabaseWhatsAppStore(client);
    const provisioner = createSupabaseAuthProvisioner(client);
    return await handleCompleteAuthRequest(request, config, store, provisioner);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown_error';
    safeMonitorLog('error', 'whatsapp_auth_complete_failed', { message: msg });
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
    return jsonResponse({ error: 'Unable to complete WhatsApp authentication.' }, 500);
  }
}
