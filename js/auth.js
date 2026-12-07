/**
 * ==============================================================================
 * STALLION REALTIES - SUPABASE ADMIN AUTHENTICATION ENGINE
 * Uses Supabase Auth (JWT) + PostgreSQL admin_users verification & RLS
 * ==============================================================================
 */

const AuthManager = (() => {
  const SESSION_CACHE_KEY = 'STALLION_ADMIN_SESSION';
  const ATTEMPTS_KEY = 'STALLION_AUTH_ATTEMPTS';
  const LOCKOUT_KEY = 'STALLION_AUTH_LOCKOUT';

  const MAX_ATTEMPTS = 5;
  const LOCKOUT_DURATION_MS = 60 * 1000;

  let cachedAdminSession = null;

  function loadCachedSession() {
    if (cachedAdminSession) return cachedAdminSession;
    try {
      const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
      if (!raw) return null;
      cachedAdminSession = JSON.parse(raw);
      return cachedAdminSession;
    } catch (e) {
      return null;
    }
  }

  function setCachedSession(sessionObj) {
    cachedAdminSession = sessionObj;
    try {
      if (sessionObj) {
        sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(sessionObj));
      } else {
        sessionStorage.removeItem(SESSION_CACHE_KEY);
      }
    } catch (e) {}
  }

  function isLockedOut() {
    const lockoutUntil = parseInt(localStorage.getItem(LOCKOUT_KEY) || '0', 10);
    const now = Date.now();
    if (lockoutUntil > now) {
      return { locked: true, remainingSec: Math.ceil((lockoutUntil - now) / 1000) };
    }
    return { locked: false, remainingSec: 0 };
  }

  function recordFailedAttempt() {
    const current = parseInt(localStorage.getItem(ATTEMPTS_KEY) || '0', 10) + 1;
    localStorage.setItem(ATTEMPTS_KEY, current.toString());
    if (current >= MAX_ATTEMPTS) {
      localStorage.setItem(LOCKOUT_KEY, (Date.now() + LOCKOUT_DURATION_MS).toString());
      localStorage.removeItem(ATTEMPTS_KEY);
    }
  }

  function clearFailedAttempts() {
    localStorage.removeItem(ATTEMPTS_KEY);
    localStorage.removeItem(LOCKOUT_KEY);
  }

  function resolveAdminEmail(identifier) {
    const trimmed = String(identifier || '').trim();
    if (!trimmed) return '';
    if (trimmed.includes('@')) return trimmed.toLowerCase();
    if (trimmed.toLowerCase() === 'admin') {
      return (window.StallionSupabase ? window.StallionSupabase.getAdminEmail() : 'stallionrealities2026@gmail.com').toLowerCase();
    }
    return '';
  }

  async function verifySessionWithServer() {
    if (!window.StallionSupabase) return null;
    const client = await window.StallionSupabase.getClient();
    if (!client) return null;

    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    const session = sessionData?.session;
    if (sessionErr || !session || !session.user) {
      setCachedSession(null);
      return null;
    }

    const isAdmin = await window.StallionSupabase.checkIsAdmin();
    if (!isAdmin) {
      setCachedSession(null);
      return null;
    }

    const adminInfo = {
      userId: session.user.id,
      email: session.user.email,
      user: session.user.user_metadata?.full_name || session.user.email || 'Admin',
      verifiedAt: Date.now()
    };
    setCachedSession(adminInfo);
    return adminInfo;
  }

  // Sync admin status asynchronously on page load
  if (typeof window !== 'undefined') {
    setTimeout(async () => {
      const info = await verifySessionWithServer();
      window.dispatchEvent(new CustomEvent('auth-state-changed', { detail: { isAdmin: Boolean(info) } }));
    }, 50);
  }

  return {
    /**
     * Authenticate administrator via Supabase Auth + admin_users authorization
     */
    async login(identifier, password) {
      const lockoutCheck = isLockedOut();
      if (lockoutCheck.locked) {
        return {
          success: false,
          message: `Too many failed attempts. Please wait ${lockoutCheck.remainingSec} seconds before trying again.`
        };
      }

      if (!identifier || !password) {
        return { success: false, message: 'Please enter both admin email and password.' };
      }

      const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
      if (!client) {
        return {
          success: false,
          message: 'Supabase is not configured. Please set SUPABASE_URL and SUPABASE_ANON_KEY in Vercel Environment Variables.'
        };
      }

      const email = resolveAdminEmail(identifier);
      if (!email) {
        return { success: false, message: 'Please enter a valid administrator email address (or "admin").' };
      }

      const { data, error } = await client.auth.signInWithPassword({
        email,
        password
      });

      if (error || !data?.session?.user) {
        recordFailedAttempt();
        const currentAttempts = parseInt(localStorage.getItem(ATTEMPTS_KEY) || '1', 10);
        const remaining = Math.max(0, MAX_ATTEMPTS - currentAttempts);
        const baseMsg = error?.message || 'Invalid email or password.';
        return {
          success: false,
          message: remaining > 0 ? `${baseMsg} (${remaining} attempts remaining)` : 'Too many failed attempts. Locked out for 60 seconds.'
        };
      }

      // Confirm user is explicitly listed in public.admin_users
      const isAdmin = await window.StallionSupabase.checkIsAdmin();
      if (!isAdmin) {
        await client.auth.signOut();
        setCachedSession(null);
        recordFailedAttempt();
        return {
          success: false,
          message: 'Access denied: this account does not have administrator privileges.'
        };
      }

      clearFailedAttempts();
      const adminInfo = {
        userId: data.session.user.id,
        email: data.session.user.email,
        user: data.session.user.user_metadata?.full_name || data.session.user.email,
        verifiedAt: Date.now()
      };
      setCachedSession(adminInfo);
      window.dispatchEvent(new CustomEvent('auth-state-changed', { detail: { isAdmin: true } }));
      return { success: true, user: adminInfo };
    },

    /**
     * Synchronous check backed by verified Supabase admin session cache
     */
    isAuthenticated() {
      return Boolean(loadCachedSession());
    },

    /**
     * Asynchronous authoritative check against Supabase Auth & RLS
     */
    async verifyAdminSession() {
      return verifySessionWithServer();
    },

    /**
     * Verify password for sensitive admin actions using Supabase Auth
     */
    async verifyPassword(password) {
      if (!password) return false;
      const sessionInfo = await verifySessionWithServer();
      if (!sessionInfo || !sessionInfo.email) return false;
      const client = await window.StallionSupabase.getClient();
      if (!client) return false;
      const { error } = await client.auth.signInWithPassword({
        email: sessionInfo.email,
        password
      });
      return !error;
    },

    /**
     * Get active administrator display label
     */
    getCurrentUser() {
      const s = loadCachedSession();
      return (s && (s.email || s.user)) ? (s.email || s.user) : 'Admin';
    },

    /**
     * Route guard for admin.html — verifies real Supabase JWT & admin role
     */
    async requireAuth() {
      const verified = await verifySessionWithServer();
      if (!verified) {
        setCachedSession(null);
        window.location.href = 'admin-login.html';
        return false;
      }
      return true;
    },

    /**
     * Sign out of Supabase Auth and clear local cache
     */
    async logout({ redirect = true } = {}) {
      setCachedSession(null);
      try {
        const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
        if (client) {
          await client.auth.signOut();
        }
      } catch (e) {}
      window.dispatchEvent(new CustomEvent('auth-state-changed', { detail: { isAdmin: false } }));
      if (redirect) {
        window.location.href = 'admin-login.html';
      }
    },

    /**
     * Update admin password directly in Supabase Auth
     */
    async changePassword(currentPassword, newPassword) {
      if (!newPassword || newPassword.length < 6) {
        return { success: false, message: 'New password must be at least 6 characters long.' };
      }

      const validCurrent = await this.verifyPassword(currentPassword);
      if (!validCurrent) {
        return { success: false, message: 'Current password is incorrect.' };
      }

      const client = await window.StallionSupabase.getClient();
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) {
        return { success: false, message: error.message || 'Could not update password.' };
      }

      return { success: true, message: 'Admin password updated securely in Supabase Auth!' };
    }
  };
})();

if (typeof window !== 'undefined') {
  window.AuthManager = AuthManager;
}
