import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import getPublicEnvConfig, { resolveSupabasePublicConfig } from '@/configs/public-env';
import { announceSupabaseClient } from '@/lib/supabase/client-registry';

let browserClient: SupabaseClient | undefined;

export function createClient() {
  if (browserClient) {
    return browserClient;
  }

  const publicEnv = getPublicEnvConfig();
  const config = resolveSupabasePublicConfig({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicEnv.supabasePublishableKey,
    NEXT_PUBLIC_SUPABASE_URL: publicEnv.supabaseUrl,
  });

  browserClient = createBrowserClient(
    config.url,
    config.publishableKey,
    {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    },
  );
  announceSupabaseClient(browserClient);

  return browserClient;
}
