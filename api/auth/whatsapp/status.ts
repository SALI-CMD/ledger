import {
  createSupabaseServiceClient,
  createSupabaseWhatsAppStore,
} from '../../_lib/supabaseAdminStore.js';
import {
  handleChallengeStatusRequest,
  jsonResponse,
  readWhatsAppConfigFromEnv,
  safeMonitorLog,
} from '../../_lib/whatsappVerification.js';

export async function GET(request: Request): Promise<Response> {
  try {
    const config = readWhatsAppConfigFromEnv();
    const client = createSupabaseServiceClient();
    const store = createSupabaseWhatsAppStore(client);
    return await handleChallengeStatusRequest(request, config, store);
  } catch (err) {
    safeMonitorLog('error', 'challenge_status_failed', {
      message: err instanceof Error ? err.message : 'unknown_error',
    });
    return jsonResponse({ error: 'Unable to check verification status.' }, 500);
  }
}
