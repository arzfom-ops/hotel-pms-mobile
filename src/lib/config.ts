// Supabase project credentials.
//
// Environment variables win. The placeholders below exist so a deployment can be
// brought online by editing this file directly when Vercel env vars are unavailable.
// Replace both values, or ignore them and set NEXT_PUBLIC_SUPABASE_* instead.
const FALLBACK_SUPABASE_URL = "https://your-project.supabase.co";
const FALLBACK_SUPABASE_ANON_KEY = "your-anon-key";

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || FALLBACK_SUPABASE_URL;

export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || FALLBACK_SUPABASE_ANON_KEY;

/** True once real credentials are present, so the app leaves read-only demo mode. */
export function isSupabaseConfigured(): boolean {
  return (
    SUPABASE_URL.startsWith("http") &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_URL.includes("your-project") &&
    SUPABASE_ANON_KEY !== FALLBACK_SUPABASE_ANON_KEY
  );
}
