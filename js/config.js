/**
 * ==============================================================================
 * STALLION REALTIES - SYSTEM CONFIGURATION
 * ==============================================================================
 * On Vercel deployments, SUPABASE_URL, SUPABASE_ANON_KEY (or Publishable Key),
 * and ADMIN_EMAIL are read from Vercel Environment Variables via /api/config.
 *
 * The public client-safe Supabase URL and Publishable Key below serve as the
 * active fallback when Vercel Environment Variables are not yet configured.
 * (Never place a secret service_role key in client-side files.)
 * ==============================================================================
 */

window.STALLION_CONFIG = {
  SUPABASE_URL: 'https://zimxikrwhmsrubytssmd.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_ILoLxKyXDWW-nJ91NCeXzg_PkdVuzU8',
  ADMIN_EMAIL: 'stallionrealities2026@gmail.com'
};
