/**
 * ==============================================================================
 * STALLION REALTIES - CLIENT AUTHENTICATION SYSTEM (SUPABASE AUTH + BOOKMARKS)
 * Handles customer registration, login, session management, & saved properties
 * ==============================================================================
 */

const UserAuth = (() => {
  const SESSION_CACHE_KEY = 'STALLION_USER_SESSION';
  let cachedUser = null;
  let cachedSavedIds = [];

  function setCachedSession(userObj) {
    cachedUser = userObj;
    try {
      if (userObj) {
        sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(userObj));
      } else {
        sessionStorage.removeItem(SESSION_CACHE_KEY);
      }
    } catch (e) {}
  }

  function loadCachedSession() {
    if (cachedUser) return cachedUser;
    try {
      const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
      if (!raw) return null;
      cachedUser = JSON.parse(raw);
      return cachedUser;
    } catch (e) {
      return null;
    }
  }

  async function syncSavedProperties(client, userId) {
    if (!client || !userId) {
      cachedSavedIds = [];
      return [];
    }
    const { data, error } = await client
      .from('saved_properties')
      .select('property_id')
      .eq('user_id', userId);

    if (!error && Array.isArray(data)) {
      cachedSavedIds = data.map(r => r.property_id);
    }
    return cachedSavedIds;
  }

  async function syncSessionFromSupabase() {
    if (!window.StallionSupabase) return null;
    const client = await window.StallionSupabase.getClient();
    if (!client) return null;

    const { data, error } = await client.auth.getSession();
    const user = data?.session?.user;
    if (error || !user) {
      setCachedSession(null);
      cachedSavedIds = [];
      return null;
    }

    const sessionObj = {
      id: user.id,
      name: user.user_metadata?.full_name || user.email.split('@')[0],
      email: user.email,
      phone: user.user_metadata?.phone || ''
    };
    setCachedSession(sessionObj);
    await syncSavedProperties(client, user.id);
    window.dispatchEvent(new CustomEvent('user-auth-changed', { detail: sessionObj }));
    return sessionObj;
  }

  if (typeof window !== 'undefined') {
    setTimeout(syncSessionFromSupabase, 80);
  }

  async function register(name, email, phone, password) {
    if (!password || password.length < 6) {
      return { ok: false, msg: 'Password must be at least 6 characters.' };
    }

    const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
    if (!client) {
      return { ok: false, msg: 'Cloud authentication service is not configured yet.' };
    }

    const { data, error } = await client.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: {
          full_name: name.trim(),
          phone: phone.trim()
        }
      }
    });

    if (error) {
      return { ok: false, msg: error.message || 'Could not create account.' };
    }

    const user = data?.user;
    const needsConfirmation = !data?.session;
    const sessionObj = user ? {
      id: user.id,
      name: name.trim(),
      email: user.email,
      phone: phone.trim()
    } : null;

    if (!needsConfirmation && sessionObj) {
      setCachedSession(sessionObj);
      window.dispatchEvent(new CustomEvent('user-auth-changed', { detail: sessionObj }));
    }

    return { ok: true, user: sessionObj, needsConfirmation };
  }

  async function login(email, password) {
    const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
    if (!client) {
      return { ok: false, msg: 'Cloud authentication service is not configured yet.' };
    }

    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password
    });

    if (error || !data?.user) {
      return { ok: false, msg: error?.message || 'Incorrect email or password.' };
    }

    const user = data.user;
    const sessionObj = {
      id: user.id,
      name: user.user_metadata?.full_name || user.email.split('@')[0],
      email: user.email,
      phone: user.user_metadata?.phone || ''
    };
    setCachedSession(sessionObj);
    await syncSavedProperties(client, user.id);

    if (window.AuthManager && typeof window.AuthManager.verifyAdminSession === 'function') {
      await window.AuthManager.verifyAdminSession();
    }

    window.dispatchEvent(new CustomEvent('user-auth-changed', { detail: sessionObj }));
    return { ok: true, user: sessionObj };
  }

  function getSession() {
    return loadCachedSession();
  }

  async function logout() {
    setCachedSession(null);
    cachedSavedIds = [];
    try {
      const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
      if (client) await client.auth.signOut();
    } catch (e) {}
    window.dispatchEvent(new CustomEvent('user-auth-changed', { detail: null }));
  }

  function isLoggedIn() {
    return getSession() !== null;
  }

  async function toggleSaved(propId) {
    const session = getSession();
    const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
    if (!session || !client) return false;

    const exists = cachedSavedIds.includes(propId);
    if (exists) {
      const { error } = await client
        .from('saved_properties')
        .delete()
        .eq('user_id', session.id)
        .eq('property_id', propId);
      if (!error) {
        cachedSavedIds = cachedSavedIds.filter(id => id !== propId);
      }
      return false;
    } else {
      const { error } = await client
        .from('saved_properties')
        .insert({ user_id: session.id, property_id: propId });
      if (!error) {
        cachedSavedIds.push(propId);
      }
      return true;
    }
  }

  function isSaved(propId) {
    return cachedSavedIds.includes(propId);
  }

  function getSavedProperties() {
    return [...cachedSavedIds];
  }

  return {
    register,
    login,
    logout,
    getSession,
    isLoggedIn,
    toggleSaved,
    isSaved,
    getSavedProperties,
    syncSessionFromSupabase
  };
})();

if (typeof window !== 'undefined') {
  window.UserAuth = UserAuth;
}
