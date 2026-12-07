/**
 * Vercel Serverless Function: Exposes ONLY public client-safe Supabase config
 * from Vercel Environment Variables at runtime.
 * Never place SUPABASE_SERVICE_ROLE_KEY or database passwords in this response.
 */
function pickFirstEnv(candidates) {
  for (const name of candidates) {
    const val = process.env[name];
    if (typeof val === 'string' && val.trim().length > 0) {
      return { name, value: val.trim() };
    }
  }
  return { name: null, value: '' };
}

module.exports = function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const urlMatch = pickFirstEnv([
    'SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'VITE_SUPABASE_URL',
    'PUBLIC_SUPABASE_URL',
    'REACT_APP_SUPABASE_URL',
    'SUPABASE_PROJECT_URL',
    'NEXT_PUBLIC_SUPABASE_PROJECT_URL'
  ]);

  const keyMatch = pickFirstEnv([
    'SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'VITE_SUPABASE_ANON_KEY',
    'PUBLIC_SUPABASE_ANON_KEY',
    'REACT_APP_SUPABASE_ANON_KEY',
    'SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY',
    'SUPABASE_PUBLIC_KEY',
    'SUPABASE_API_KEY',
    'SUPABASE_KEY',
    'NEXT_PUBLIC_SUPABASE_KEY'
  ]);

  const adminEmailMatch = pickFirstEnv([
    'ADMIN_EMAIL',
    'NEXT_PUBLIC_ADMIN_EMAIL'
  ]);

  const supabaseUrl = urlMatch.value;
  const supabaseAnonKey = keyMatch.value;
  const adminEmail = adminEmailMatch.value || 'stallionrealities2026@gmail.com';

  // Expose ONLY env variable NAMES (never values) for troubleshooting
  const foundSupabaseEnvNames = Object.keys(process.env)
    .filter((k) => /supabase/i.test(k) && String(process.env[k] || '').trim().length > 0)
    .sort();

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  return res.status(200).json({
    supabaseUrl,
    supabaseAnonKey,
    adminEmail,
    configured: Boolean(supabaseUrl && supabaseAnonKey),
    diagnostics: {
      hasUrl: Boolean(supabaseUrl),
      hasKey: Boolean(supabaseAnonKey),
      urlEnv: urlMatch.name,
      keyEnv: keyMatch.name,
      vercelEnv: process.env.VERCEL_ENV || 'unknown',
      foundSupabaseEnvNames
    }
  });
};
