/**
 * ==============================================================================
 * STALLION REALTIES - SYSTEM CONFIGURATION
 * ==============================================================================
 * Central configuration for Supabase PostgreSQL database and Storage CDN.
 *
 * TO CONFIGURE YOUR SUPABASE PROJECT:
 * 1. Log in to your Supabase Dashboard: https://supabase.com/dashboard
 * 2. Go to Project Settings -> API
 * 3. Copy your "Project URL" and paste it in SUPABASE_URL below
 * 4. Copy your "anon public" API key and paste it in SUPABASE_ANON_KEY below
 *
 * Note: You can also enter and save these keys directly inside the
 * Admin Portal under "Database Settings"!
 * ==============================================================================
 */

window.STALLION_CONFIG = {
  // Supabase Project REST Endpoint (e.g., https://xyzcompany.supabase.co)
  SUPABASE_URL: '',

  // Supabase Public Anonymous API Key (safe for frontend use with RLS)
  SUPABASE_ANON_KEY: '',

  // Supabase Storage Bucket for property photos
  STORAGE_BUCKET: 'property-images',

  // Contact & Lead Email
  LEAD_EMAIL: 'stallionrealities2026@gmail.com'
};
