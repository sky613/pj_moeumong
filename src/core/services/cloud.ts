import 'react-native-url-polyfill/auto';
import 'expo-sqlite/localStorage/install';

import { createClient, SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

/** Creates the Supabase client when public settings exist. Local screens never wait for it. */
export async function initializeCloud(): Promise<SupabaseClient | null> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !publicKey) return null;
  client ??= createClient(url, publicKey, {
    auth: { storage: localStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  });
  return client;
}

export const cloud = () => client;
