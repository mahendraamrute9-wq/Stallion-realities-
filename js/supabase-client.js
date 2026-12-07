/**
 * ==============================================================================
 * STALLION REALTIES - SUPABASE CLIENT & STORAGE HELPER
 * ==============================================================================
 * Initializes the shared Supabase client using Vercel runtime configuration
 * (/api/config) with graceful fallback to window.STALLION_CONFIG.
 * ==============================================================================
 */

const StallionSupabase = (() => {
  const STORAGE_BUCKET = 'property-images';
  let initPromise = null;
  let clientInstance = null;
  let resolvedConfig = {
    supabaseUrl: '',
    supabaseAnonKey: '',
    adminEmail: 'stallionrealities2026@gmail.com'
  };

  async function loadRuntimeConfig() {
    // 1. Try Vercel Serverless config endpoint when served over HTTP(S)
    if (typeof window !== 'undefined' && window.location && window.location.protocol !== 'file:') {
      try {
        const res = await fetch('/api/config', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && data.supabaseUrl && data.supabaseAnonKey) {
            return {
              supabaseUrl: String(data.supabaseUrl).trim(),
              supabaseAnonKey: String(data.supabaseAnonKey).trim(),
              adminEmail: String(data.adminEmail || 'stallionrealities2026@gmail.com').trim()
            };
          }
          if (data && data.adminEmail) {
            resolvedConfig.adminEmail = String(data.adminEmail).trim();
          }
        }
      } catch (err) {
        // Fallback silently for static hosts without /api/config
      }
    }

    // 2. Fallback to window.STALLION_CONFIG (optional local preview)
    const localCfg = (typeof window !== 'undefined' && window.STALLION_CONFIG) ? window.STALLION_CONFIG : {};
    return {
      supabaseUrl: String(localCfg.SUPABASE_URL || '').trim(),
      supabaseAnonKey: String(localCfg.SUPABASE_ANON_KEY || '').trim(),
      adminEmail: String(localCfg.ADMIN_EMAIL || resolvedConfig.adminEmail || 'stallionrealities2026@gmail.com').trim()
    };
  }

  async function init() {
    if (clientInstance) return clientInstance;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      resolvedConfig = await loadRuntimeConfig();

      if (!resolvedConfig.supabaseUrl || !resolvedConfig.supabaseAnonKey) {
        console.warn('[Stallion] Supabase environment variables are not configured yet.');
        return null;
      }

      if (typeof window === 'undefined' || !window.supabase || typeof window.supabase.createClient !== 'function') {
        console.error('[Stallion] Supabase JS SDK failed to load.');
        return null;
      }

      clientInstance = window.supabase.createClient(
        resolvedConfig.supabaseUrl,
        resolvedConfig.supabaseAnonKey,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        }
      );

      return clientInstance;
    })();

    return initPromise;
  }

  async function getClient() {
    return init();
  }

  async function isConfigured() {
    const client = await getClient();
    return Boolean(client);
  }

  function getAdminEmail() {
    return resolvedConfig.adminEmail || 'stallionrealities2026@gmail.com';
  }

  async function getSession() {
    const client = await getClient();
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error) return null;
    return data?.session || null;
  }

  async function checkIsAdmin() {
    const client = await getClient();
    if (!client) return false;
    const session = await getSession();
    if (!session || !session.user) return false;

    const { data, error } = await client.rpc('check_is_admin');
    if (error) {
      console.warn('[Stallion] Admin role check failed:', error.message);
      return false;
    }
    return data === true;
  }

  /**
   * Compress & resize an image file to JPEG/WebP Blob for fast mobile/desktop uploads
   */
  function compressImageToBlob(file, maxWidth = 1400, quality = 0.85) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('No image file selected.'));
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const ratio = Math.min(1, maxWidth / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          canvas.toBlob(
            (blob) => {
              if (blob) {
                resolve({ blob, contentType: outputType, ext: outputType === 'image/png' ? 'png' : 'jpg' });
              } else {
                resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: 'jpg' });
              }
            },
            outputType,
            quality
          );
        };
        img.onerror = () => resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: 'jpg' });
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.readAsDataURL(file);
    });
  }

  /**
   * Upload image Blob/File to Supabase Storage ("property-images" bucket)
   */
  async function uploadPropertyImage(file, propertyId = 'listing', label = 'photo') {
    const client = await getClient();
    if (!client) {
      throw new Error('Supabase is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel Environment Variables.');
    }

    const { blob, contentType, ext } = await compressImageToBlob(file);
    const safePropId = String(propertyId || 'listing').replace(/[^a-zA-Z0-9_-]/g, '');
    const safeLabel = String(label || 'photo').replace(/[^a-zA-Z0-9_-]/g, '');
    const randomSuffix = Math.random().toString(36).substring(2, 8);
    const filePath = `properties/${safePropId}/${Date.now()}-${safeLabel}-${randomSuffix}.${ext}`;

    const { error: uploadError } = await client.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, blob, {
        contentType,
        cacheControl: '31536000',
        upsert: false
      });

    if (uploadError) {
      throw new Error(uploadError.message || 'Image upload failed.');
    }

    const { data: publicData } = client.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(filePath);

    return {
      path: filePath,
      url: publicData.publicUrl
    };
  }

  /**
   * Remove Storage objects when deleting a property (ignores external URLs)
   */
  async function deletePropertyImages(imageUrls = []) {
    const client = await getClient();
    if (!client || !Array.isArray(imageUrls) || imageUrls.length === 0) return;

    const marker = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
    const pathsToDelete = imageUrls
      .filter(url => typeof url === 'string' && url.includes(marker))
      .map(url => decodeURIComponent(url.split(marker)[1].split('?')[0]));

    if (pathsToDelete.length === 0) return;

    const { error } = await client.storage
      .from(STORAGE_BUCKET)
      .remove(pathsToDelete);

    if (error) {
      console.warn('[Stallion] Storage cleanup warning:', error.message);
    }
  }

  // Begin initializing immediately
  if (typeof window !== 'undefined') {
    init();
  }

  return {
    STORAGE_BUCKET,
    init,
    getClient,
    isConfigured,
    getAdminEmail,
    getSession,
    checkIsAdmin,
    uploadPropertyImage,
    deletePropertyImages
  };
})();

if (typeof window !== 'undefined') {
  window.StallionSupabase = StallionSupabase;
}
