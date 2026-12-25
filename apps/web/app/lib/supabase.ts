/**
 * Legacy import path kept as a thin, zero-config safe wrapper around `@supabase/ssr`.
 * Returns `null` gracefully when `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`
 * are not configured (instant demo mode works without Supabase credentials).
 */
export { createBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client'
