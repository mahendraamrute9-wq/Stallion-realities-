/**
 * ==============================================================================
 * STALLION REALTIES - SUPABASE PERSISTENCE & PROPERTY REPOSITORY ENGINE
 * ==============================================================================
 * Connects directly to Supabase PostgreSQL database and Supabase Storage CDN.
 * Provides instant local cache reactivity with cloud synchronization, complete
 * CRUD operations, image uploading to Supabase Storage, and inquiries storage.
 * ==============================================================================
 */

const PropertyStorage = (() => {
  const LOCAL_CACHE_KEY = 'STALLION_PROPERTIES_STORE';
  const CFG_URL_KEY = 'STALLION_SUPABASE_URL';
  const CFG_KEY_KEY = 'STALLION_SUPABASE_ANON_KEY';
  const BUCKET_NAME = (window.STALLION_CONFIG && window.STALLION_CONFIG.STORAGE_BUCKET) || 'property-images';

  let supabaseClient = null;
  let isFetching = false;

  /**
   * Retrieve active Supabase credentials
   */
  function getCredentials() {
    const url = (
      (typeof localStorage !== 'undefined' && localStorage.getItem(CFG_URL_KEY)) ||
      (window.STALLION_CONFIG && window.STALLION_CONFIG.SUPABASE_URL) ||
      ''
    ).trim();

    const anonKey = (
      (typeof localStorage !== 'undefined' && localStorage.getItem(CFG_KEY_KEY)) ||
      (window.STALLION_CONFIG && window.STALLION_CONFIG.SUPABASE_ANON_KEY) ||
      ''
    ).trim();

    return { url, anonKey };
  }

  /**
   * Initialize Supabase JavaScript client
   */
  function initSupabase() {
    const { url, anonKey } = getCredentials();
    if (!url || !anonKey) {
      supabaseClient = null;
      return null;
    }

    if (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function') {
      try {
        supabaseClient = window.supabase.createClient(url, anonKey);
        return supabaseClient;
      } catch (err) {
        console.warn('[Stallion] Supabase initialization failed:', err);
        supabaseClient = null;
        return null;
      }
    }
    return null;
  }

  /**
   * Normalize DB row or raw property object to standard frontend structure
   */
  function normalizeProperty(p) {
    if (!p) return null;

    const isRent = (p.purpose && p.purpose.toLowerCase().includes('rent')) || (p.status && p.status.toLowerCase() === 'rent');
    const purpose = p.purpose || (isRent ? 'For Rent' : 'For Sale');
    const status = isRent ? 'rent' : 'sale';

    // Parse images array
    let images = [];
    if (Array.isArray(p.images)) {
      images = p.images;
    } else if (typeof p.images === 'string') {
      try { images = JSON.parse(p.images); } catch (e) { images = [p.images]; }
    }
    const mainImg = p.main_image || p.mainImage || (images.length > 0 ? images[0] : 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80');
    if (!images || images.length === 0) {
      images = [mainImg];
    }

    // Parse features array
    let features = [];
    if (Array.isArray(p.features)) {
      features = p.features;
    } else if (typeof p.features === 'string') {
      try { features = JSON.parse(p.features); } catch (e) { features = [p.features]; }
    }

    const priceNum = Number(p.price) || 0;
    let priceDisplay = (p.price_display || p.priceDisplay || '').trim();
    if (priceDisplay.startsWith('?')) priceDisplay = '₹' + priceDisplay.substring(1).trim();
    if (!priceDisplay && priceNum) {
      priceDisplay = purpose === 'For Rent'
        ? `₹${priceNum.toLocaleString('en-IN')} / month`
        : `₹${priceNum.toLocaleString('en-IN')}`;
    }

    return {
      id: p.id || ('stallion-' + Math.floor(100 + Math.random() * 900)),
      isSample: p.is_sample !== undefined ? Boolean(p.is_sample) : (p.isSample !== undefined ? Boolean(p.isSample) : false),
      isDemo: p.is_demo !== undefined ? Boolean(p.is_demo) : (p.isDemo !== undefined ? Boolean(p.isDemo) : false),
      featured: Boolean(p.featured),
      title: p.title || 'Untitled Property',
      purpose: purpose,
      status: status,
      type: p.type || 'House',
      price: priceNum,
      priceDisplay: priceDisplay || 'Price on Request',
      location: p.location || 'Metro City',
      address: p.address || p.location || '',
      area: Number(p.area) || 0,
      areaUnit: p.area_unit || p.areaUnit || 'sq. ft.',
      bedrooms: (p.bedrooms !== undefined && p.bedrooms !== null && p.bedrooms !== '') ? Number(p.bedrooms) : null,
      bathrooms: (p.bathrooms !== undefined && p.bathrooms !== null && p.bathrooms !== '') ? Number(p.bathrooms) : null,
      shortDescription: p.short_description || p.shortDescription || p.description || '',
      description: p.description || p.short_description || p.shortDescription || '',
      mainImage: mainImg,
      heroImage: mainImg,
      additionalImages: (p.additionalImages && p.additionalImages.length > 0) ? p.additionalImages : images.slice(1),
      images: images,
      features: features,
      availability: p.availability || 'Available',
      whatsappNumber: (!p.whatsapp_number && !p.whatsappNumber) ? '919925027051' : (p.whatsapp_number || p.whatsappNumber),
      contactLink: p.contact_link || p.contactLink || '',
      // Confidential Owner Details (Admin Only)
      ownerName: (p.owner_name || p.ownerName || '').trim(),
      ownerPhone: (p.owner_phone || p.ownerPhone || '').trim(),
      ownerEmail: (p.owner_email || p.ownerEmail || '').trim(),
      ownerNotes: (p.owner_notes || p.ownerNotes || '').trim(),
      createdAt: p.created_at || p.createdAt || new Date().toISOString()
    };
  }

  /**
   * Convert frontend property object to Supabase PostgreSQL table row
   */
  function toDatabaseRow(p) {
    const norm = normalizeProperty(p);
    return {
      id: norm.id,
      title: norm.title,
      description: norm.description,
      short_description: norm.shortDescription,
      purpose: norm.purpose,
      status: norm.status,
      type: norm.type,
      price: norm.price,
      price_display: norm.priceDisplay,
      location: norm.location,
      address: norm.address,
      area: norm.area,
      area_unit: norm.areaUnit,
      bedrooms: norm.bedrooms,
      bathrooms: norm.bathrooms,
      main_image: norm.mainImage,
      images: norm.images,
      features: norm.features,
      availability: norm.availability,
      featured: norm.featured,
      whatsapp_number: norm.whatsappNumber,
      contact_link: norm.contactLink,
      owner_name: norm.ownerName,
      owner_phone: norm.ownerPhone,
      owner_email: norm.ownerEmail,
      owner_notes: norm.ownerNotes,
      is_sample: norm.isSample,
      is_demo: norm.isDemo
    };
  }

  /**
   * Strip sensitive owner confidential details for public visitors
   */
  function sanitizeForPublic(prop) {
    if (!prop) return null;
    if (typeof window !== 'undefined' && window.AuthManager && window.AuthManager.isAuthenticated()) {
      return prop;
    }
    const sanitized = { ...prop };
    delete sanitized.ownerName;
    delete sanitized.ownerPhone;
    delete sanitized.ownerEmail;
    delete sanitized.ownerNotes;
    return sanitized;
  }

  /**
   * Read cached properties from localStorage (with fallback to default seed)
   */
  function readLocalCache() {
    try {
      const stored = localStorage.getItem(LOCAL_CACHE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(normalizeProperty);
        }
      }
    } catch (e) {
      console.warn('[Stallion] Could not read local cache:', e);
    }

    // Fallback to PROPERTIES_DATA
    if (typeof window !== 'undefined' && Array.isArray(window.PROPERTIES_DATA)) {
      return window.PROPERTIES_DATA.map(normalizeProperty);
    }
    return [];
  }

  /**
   * Write properties list to localStorage and update memory
   */
  function writeLocalCache(list) {
    try {
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(list));
      if (typeof window !== 'undefined') {
        window.PROPERTIES_DATA = list;
      }
    } catch (e) {
      console.error('[Stallion] Cache storage quota exceeded:', e);
    }
  }

  /**
   * Fetch all properties live from Supabase
   */
  async function fetchLiveFromSupabase() {
    if (isFetching) return;
    const client = initSupabase();
    if (!client) return null;

    isFetching = true;
    try {
      const { data, error } = await client
        .from('properties')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('[Stallion] Error fetching properties from Supabase:', error);
        return null;
      }

      if (Array.isArray(data) && data.length > 0) {
        const normalized = data.map(normalizeProperty);
        writeLocalCache(normalized);
        PropertyStorage.syncRepository();
        return normalized;
      }
    } catch (err) {
      console.warn('[Stallion] Supabase connection error:', err);
    } finally {
      isFetching = false;
    }
    return null;
  }

  // Initialize client on load
  initSupabase();

  // Trigger background fetch if credentials exist
  if (typeof window !== 'undefined') {
    setTimeout(fetchLiveFromSupabase, 80);
  }

  return {
    /**
     * Check if Supabase credentials are configured
     */
    isConfigured() {
      const { url, anonKey } = getCredentials();
      return Boolean(url && anonKey);
    },

    /**
     * Get active Supabase configuration
     */
    getSupabaseConfig() {
      return getCredentials();
    },

    /**
     * Set Supabase configuration (persists in localStorage)
     */
    setSupabaseConfig(url, anonKey) {
      if (typeof localStorage !== 'undefined') {
        if (url) localStorage.setItem(CFG_URL_KEY, url.trim());
        else localStorage.removeItem(CFG_URL_KEY);

        if (anonKey) localStorage.setItem(CFG_KEY_KEY, anonKey.trim());
        else localStorage.removeItem(CFG_KEY_KEY);
      }
      initSupabase();
      return this.fetchLiveProperties();
    },

    /**
     * Test connection to Supabase database
     */
    async testConnection(targetUrl, targetAnonKey) {
      const url = targetUrl || getCredentials().url;
      const anonKey = targetAnonKey || getCredentials().anonKey;

      if (!url || !anonKey) {
        return { success: false, message: 'Please provide both Supabase Project URL and Public Anon Key.' };
      }

      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        return { success: false, message: 'Supabase JS client library is not loaded. Please check your internet connection.' };
      }

      try {
        const testClient = window.supabase.createClient(url, anonKey);
        const { data, error } = await testClient.from('properties').select('id').limit(1);

        if (error) {
          return { success: false, message: `Database query failed: ${error.message}` };
        }

        return {
          success: true,
          message: 'Connected to Supabase successfully! Properties table verified.'
        };
      } catch (err) {
        return { success: false, message: `Connection error: ${err.message}` };
      }
    },

    /**
     * Fetch live properties from Supabase
     */
    async fetchLiveProperties() {
      return await fetchLiveFromSupabase();
    },

    /**
     * Get all active properties (from immediate cache, synced with Supabase)
     */
    getAll() {
      return readLocalCache();
    },

    /**
     * Get single property by ID
     */
    getById(id) {
      if (!id) return null;
      const all = readLocalCache();
      return all.find(p => p.id.toLowerCase() === id.toLowerCase()) || null;
    },

    /**
     * Save property to Supabase & update local cache immediately (CREATE / UPDATE)
     */
    async save(propData) {
      const normalized = normalizeProperty(propData);
      const all = readLocalCache();

      // 1. Immediately update local cache for snappy UI
      const existingIdx = all.findIndex(p => p.id.toLowerCase() === normalized.id.toLowerCase());
      if (existingIdx >= 0) {
        all[existingIdx] = normalized;
      } else {
        all.unshift(normalized);
      }
      writeLocalCache(all);
      this.syncRepository();

      // 2. Persist to Supabase if configured
      const client = initSupabase();
      if (client) {
        try {
          const row = toDatabaseRow(normalized);
          const { data, error } = await client
            .from('properties')
            .upsert(row, { onConflict: 'id' })
            .select();

          if (error) {
            console.error('[Stallion] Supabase save error:', error);
            throw error;
          }
          console.log('[Stallion] Property saved to Supabase successfully:', normalized.id);
        } catch (dbErr) {
          console.error('[Stallion] Failed to persist property to Supabase:', dbErr);
          throw dbErr;
        }
      }

      return normalized;
    },

    /**
     * Delete property from Supabase & update local cache (DELETE)
     */
    async delete(id) {
      if (!id) return false;

      // 1. Immediately update local cache
      const all = readLocalCache();
      const filtered = all.filter(p => p.id.toLowerCase() !== id.toLowerCase());
      writeLocalCache(filtered);
      this.syncRepository();

      // 2. Delete from Supabase if configured
      const client = initSupabase();
      if (client) {
        try {
          const { error } = await client
            .from('properties')
            .delete()
            .eq('id', id);

          if (error) {
            console.error('[Stallion] Supabase delete error:', error);
            throw error;
          }
          console.log('[Stallion] Property deleted from Supabase:', id);
        } catch (dbErr) {
          console.error('[Stallion] Failed to delete property from Supabase:', dbErr);
          throw dbErr;
        }
      }

      return true;
    },

    /**
     * Upload an image file directly to Supabase Storage bucket 'property-images'
     * Returns permanent public CDN URL
     */
    async uploadImage(file, folder = 'properties') {
      const client = initSupabase();
      if (!client) {
        throw new Error('Supabase is not configured. Please enter your Supabase URL & Anon Key in Database Settings.');
      }

      // Generate clean unique filename
      const cleanName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_').toLowerCase();
      const uniqueSuffix = Date.now() + '-' + Math.floor(Math.random() * 1000);
      const filePath = `${folder}/${uniqueSuffix}-${cleanName}`;

      const { data, error } = await client.storage
        .from(BUCKET_NAME)
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: true
        });

      if (error) {
        console.error('[Stallion] Supabase Storage upload error:', error);
        throw error;
      }

      // Retrieve public CDN URL
      const { data: urlData } = client.storage
        .from(BUCKET_NAME)
        .getPublicUrl(filePath);

      if (!urlData || !urlData.publicUrl) {
        throw new Error('Could not retrieve public URL for uploaded photo.');
      }

      return {
        success: true,
        url: urlData.publicUrl,
        path: filePath
      };
    },

    /**
     * Record lead inquiry or private tour request in Supabase 'inquiries' table
     */
    async saveInquiry(inquiryData) {
      const client = initSupabase();
      if (!client) return { success: false, error: 'Database not connected' };

      try {
        const payload = {
          type: inquiryData.type || 'tour_request',
          name: inquiryData.name || '',
          phone: inquiryData.phone || '',
          email: inquiryData.email || '',
          property_id: inquiryData.propertyId || inquiryData.property_id || '',
          property_title: inquiryData.propertyTitle || inquiryData.property_title || '',
          price: inquiryData.price || '',
          location: inquiryData.location || '',
          message: inquiryData.message || inquiryData.notes || '',
          tour_date: inquiryData.tourDate || inquiryData.tour_date || ''
        };

        const { data, error } = await client
          .from('inquiries')
          .insert([payload]);

        if (error) {
          console.warn('[Stallion] Inquiries table save error:', error);
          return { success: false, error: error.message };
        }
        return { success: true };
      } catch (err) {
        console.warn('[Stallion] Failed to save inquiry to Supabase:', err);
        return { success: false, error: err.message };
      }
    },

    /**
     * Reset to default demo listings
     */
    resetToDefaults() {
      localStorage.removeItem(LOCAL_CACHE_KEY);
      if (typeof window !== 'undefined' && Array.isArray(window.PROPERTIES_DATA)) {
        writeLocalCache(window.PROPERTIES_DATA.map(normalizeProperty));
      }
      this.syncRepository();
      return this.getAll();
    },

    /**
     * Sync with PropertyRepository used across pages
     */
    syncRepository() {
      const self = this;
      if (typeof window !== 'undefined') {
        const allProps = self.getAll();
        window.PROPERTIES_DATA = allProps;

        if (window.PropertyRepository) {
          window.PropertyRepository.getAll = () => self.getAll().map(p => sanitizeForPublic(p));
          window.PropertyRepository.getById = (id) => sanitizeForPublic(self.getById(id));

          // Homepage Featured listings
          window.PropertyRepository.getFeatured = () => {
            const all = self.getAll().map(p => sanitizeForPublic(p));
            const custom = all.filter(p => !p.isSample);
            const featured = all.filter(p => p.featured);

            const result = [];
            const seen = new Set();

            // 1. Newly added listings from admin
            custom.forEach(p => {
              if (!seen.has(p.id)) {
                result.push(p);
                seen.add(p.id);
              }
            });

            // 2. Curated featured listings
            featured.forEach(p => {
              if (!seen.has(p.id)) {
                result.push(p);
                seen.add(p.id);
              }
            });

            // 3. Other portfolio listings
            all.forEach(p => {
              if (!seen.has(p.id)) {
                result.push(p);
                seen.add(p.id);
              }
            });

            return result;
          };

          // Filter listings
          window.PropertyRepository.filter = (criteria = {}) => {
            const all = self.getAll();
            const { purpose, status, type, location, minPrice, maxPrice, bedrooms, maxArea, availability } = criteria;
            return all
              .filter(p => {
                const targetPurpose = purpose || status;
                if (targetPurpose && targetPurpose !== 'all') {
                  const pStatus = (p.status || '').toLowerCase();
                  const pPurpose = (p.purpose || '').toLowerCase();
                  const target = targetPurpose.toLowerCase();

                  if (target === 'buy' || target === 'sale' || target === 'for sale') {
                    if (pStatus !== 'sale' && !pPurpose.includes('sale')) return false;
                  } else if (target === 'rent' || target === 'for rent') {
                    if (pStatus !== 'rent' && !pPurpose.includes('rent')) return false;
                  }
                }

                if (availability && availability !== 'all') {
                  if ((p.availability || '').toLowerCase() !== availability.toLowerCase()) return false;
                }

                if (type && type !== 'all' && (p.type || '').toLowerCase() !== type.toLowerCase()) {
                  return false;
                }

                if (location && location.trim() !== '') {
                  const query = location.toLowerCase().trim();
                  const match = (p.location || '').toLowerCase().includes(query) ||
                                (p.title || '').toLowerCase().includes(query);
                  if (!match) return false;
                }

                if (minPrice && p.price < Number(minPrice)) return false;
                if (maxPrice && p.price > Number(maxPrice)) return false;

                if (bedrooms && bedrooms !== 'all') {
                  if (!p.bedrooms) return false;
                  if (bedrooms === '4+' && p.bedrooms < 4) return false;
                  if (bedrooms !== '4+' && p.bedrooms !== Number(bedrooms)) return false;
                }

                if (maxArea && p.area > Number(maxArea)) return false;

                return true;
              })
              .map(p => sanitizeForPublic(p));
          };

          window.PropertyRepository.getSimilar = (currentId, limit = 3) => {
            const current = self.getById(currentId);
            const all = self.getAll();
            if (!current) return all.slice(0, limit).map(p => sanitizeForPublic(p));
            return all
              .filter(p => p.id !== current.id && (
                (p.type || '').toLowerCase() === (current.type || '').toLowerCase() ||
                (p.purpose || '').toLowerCase() === (current.purpose || '').toLowerCase()
              ))
              .slice(0, limit)
              .map(p => sanitizeForPublic(p));
          };
        }

        // Notify open pages that properties were updated
        window.dispatchEvent(new CustomEvent('properties-updated', { detail: allProps }));
      }
    },

    /**
     * Backward compatibility helpers
     */
    getSheetApiUrl() {
      return '';
    },
    exportDataFile() {
      const dataStr = 'const PROPERTIES_DATA = ' + JSON.stringify(this.getAll(), null, 2) + ';\n';
      const blob = new Blob([dataStr], { type: 'application/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'properties-data.js';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };
})();

// Attach globally
if (typeof window !== 'undefined') {
  window.PropertyStorage = PropertyStorage;
}
