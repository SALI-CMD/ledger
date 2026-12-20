import {
  createSupabaseServiceClient,
  createSupabaseWhatsAppStore,
} from '../_lib/supabaseAdminStore.js';
import {
  handleWhatsAppWebhookGet,
  handleWhatsAppWebhookPost,
  readWhatsAppConfigFromEnv,
  safeMonitorLog,
} from '../_lib/whatsappVerification.js';

export async function GET(request: Request): Promise<Response> {
  const config = readWhatsAppConfigFromEnv();
  return handleWhatsAppWebhookGet(request, config);
}

export async function POST(request: Request): Promise<Response> {
  try {
    const config = readWhatsAppConfigFromEnv();
    const client = createSupabaseServiceClient();
    const store = createSupabaseWhatsAppStore(client);
    const { response } = await handleWhatsAppWebhookPost(request, config, store);
    return response;
  } catch (err) {
    safeMonitorLog('error', 'webhook_post_unhandled', {
      message: err instanceof Error ? err.message : 'unknown_error',
    });
    return new Response('Internal server error', { status: 500 });
  }
}
