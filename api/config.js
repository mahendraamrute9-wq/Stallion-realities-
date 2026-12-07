/**
 * Vercel Serverless Function: Exposes ONLY public client-safe Supabase config
 * from Vercel Environment Variables at runtime.
 * Never place SUPABASE_SERVICE_ROLE_KEY in this response.
 */
module.exports = function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();

  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const adminEmail = (
    process.env.ADMIN_EMAIL ||
    'stallionrealities2026@gmail.com'
  ).trim();

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  return res.status(200).json({
    supabaseUrl,
    supabaseAnonKey,
    adminEmail,
    configured: Boolean(supabaseUrl && supabaseAnonKey)
  });
};
