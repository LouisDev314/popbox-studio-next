import type { SupabaseClient } from '@supabase/supabase-js';

type TClientListener = (client: SupabaseClient) => void;

const SESSION_COOKIE_PATTERN = /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/;

let readyClient: SupabaseClient | null = null;
let pendingClient: Promise<SupabaseClient> | null = null;
const listeners = new Set<TClientListener>();

/**
 * Lets the store know a Supabase client exists without importing the library itself, so visitors
 * who are not signed in never download it. `createClient` announces the client it creates.
 */
export function announceSupabaseClient(client: SupabaseClient) {
  readyClient = client;
  listeners.forEach((listener) => listener(client));
}

export function onSupabaseClientReady(listener: TClientListener) {
  listeners.add(listener);

  if (readyClient) {
    listener(readyClient);
  }

  return () => {
    listeners.delete(listener);
  };
}

/** Downloads the auth library the first time something needs it. */
export function loadSupabaseClient(): Promise<SupabaseClient> {
  pendingClient ??= import('@/lib/supabase/client')
    .then(({ createClient }) => createClient())
    .catch((error: unknown) => {
      // Let the next caller try again after a dropped connection.
      pendingClient = null;
      throw error;
    });

  return pendingClient;
}

export function hasSupabaseSessionCookie() {
  return typeof document !== 'undefined' && SESSION_COOKIE_PATTERN.test(document.cookie);
}
