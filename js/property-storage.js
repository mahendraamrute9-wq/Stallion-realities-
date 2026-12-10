/**
 * ==============================================================================
 * STALLION REALTIES - PROPERTY STORAGE & SUPABASE PERSISTENCE ENGINE
 * Connects local state, PropertyRepository, and live Supabase PostgreSQL DB
 * ==============================================================================
 */

const PropertyStorage = (() => {
  const STORAGE_KEY = 'STALLION_PROPERTIES_STORE';
  let hasSyncedFromCloud = false;
  let cloudFetchPromise = null;

  const PARKING_MARKER_PREFIX = '__parking:';
  const VALID_PARKING_OPTIONS = ['Private Parking', 'Public Parking', 'Not Available'];

  /**
   * Format numeric price into clean Indian currency display
   * e.g. 45000 (rent) -> ₹45,000 / month, 5000000 -> ₹50 Lakh, 28500000 -> ₹2.85 Crore
   */
  function formatIndianPrice(amount, purposeOrStatus = 'For Sale') {
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      return 'Price on Request';
    }

    const isRent = String(purposeOrStatus || '').toLowerCase().includes('rent');
    let formatted = '';

    if (num >= 10000000) {
      const crores = Number((num / 10000000).toFixed(2));
      formatted = `₹${crores} Crore`;
    } else if (num >= 100000) {
      const lakhs = Number((num / 100000).toFixed(2));
      formatted = `₹${lakhs} Lakh`;
    } else {
      formatted = `₹${Math.round(num).toLocaleString('en-IN')}`;
    }

    return isRent ? `${formatted} / month` : formatted;
  }

  function extractParkingAndCleanFeatures(rawFeatures, explicitParking) {
    let parking = explicitParking ? String(explicitParking).trim() : '';
    const cleanFeatures = [];

    (Array.isArray(rawFeatures) ? rawFeatures : []).forEach(item => {
      const text = String(item || '').trim();
      if (!text) return;
      if (text.startsWith(PARKING_MARKER_PREFIX)) {
        if (!parking) {
          parking = text.slice(PARKING_MARKER_PREFIX.length).trim();
        }
      } else {
        cleanFeatures.push(text);
      }
    });

    if (parking && !VALID_PARKING_OPTIONS.includes(parking)) {
      const matched = VALID_PARKING_OPTIONS.find(opt => opt.toLowerCase() === parking.toLowerCase());
      parking = matched || parking;
    }

    return { parking, cleanFeatures };
  }

  /**
   * Normalize property object to ensure all required fields are populated
   */
  function normalizeProperty(p) {
    const isRent = (p.purpose && p.purpose.toLowerCase().includes('rent')) || (p.status && p.status.toLowerCase() === 'rent');
    const purpose = p.purpose || (isRent ? 'For Rent' : 'For Sale');
    const status = isRent ? 'rent' : 'sale';

    const mainFallback = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80';
    const rawImages = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
    const rawAddImages = Array.isArray(p.additionalImages) ? p.additionalImages.filter(Boolean) : [];
    const mainImg = p.mainImage || rawImages[0] || mainFallback;
    const addImages = rawAddImages.length > 0 ? rawAddImages : rawImages.slice(1);
    const images = rawImages.length > 0 ? rawImages : [mainImg, ...addImages];

    const numericPrice = Number(p.price) || 0;
    const { parking, cleanFeatures } = extractParkingAndCleanFeatures(p.features, p.parking);

    return {
      id: p.id || 'stallion-' + Date.now().toString().slice(-6),
      isSample: p.isSample !== undefined ? Boolean(p.isSample) : false,
      isDemo: p.isDemo !== undefined ? Boolean(p.isDemo) : false,
      featured: Boolean(p.featured),
      title: p.title || 'Untitled Property',
      purpose: purpose,
      status: status,
      type: p.type || 'House',
      price: numericPrice,
      priceDisplay: (() => {
        if (numericPrice > 0) {
          return formatIndianPrice(numericPrice, purpose);
        }
        let pd = (p.priceDisplay || '').trim();
        if (pd.startsWith('?')) pd = '₹' + pd.substring(1).trim();
        return pd || 'Price on Request';
      })(),
      location: p.location || 'Ahmedabad',
      area: Number(p.area) || 0,
      areaUnit: p.areaUnit || 'sq. ft.',
      bedrooms: p.bedrooms !== undefined && p.bedrooms !== null && p.bedrooms !== '' ? Number(p.bedrooms) : null,
      bathrooms: p.bathrooms !== undefined && p.bathrooms !== null && p.bathrooms !== '' ? Number(p.bathrooms) : null,
      parking: parking,
      shortDescription: p.shortDescription || p.description || '',
      description: p.description || p.shortDescription || '',
      mainImage: mainImg,
      heroImage: p.heroImage || mainImg,
      additionalImages: addImages,
      images: images,
      features: cleanFeatures,
      availability: p.availability || 'Available',
      whatsappNumber: (!p.whatsappNumber || p.whatsappNumber.includes('[YOUR')) ? '919925027051' : p.whatsappNumber,
      contactLink: p.contactLink || '',
      // Confidential Owner Details (Stored in restricted property_owner_details table)
      ownerName: p.ownerName ? String(p.ownerName).trim() : '',
      ownerPhone: p.ownerPhone ? String(p.ownerPhone).trim() : '',
      ownerEmail: p.ownerEmail ? String(p.ownerEmail).trim() : '',
      ownerNotes: p.ownerNotes ? String(p.ownerNotes).trim() : ''
    };
  }

  /**
   * Convert PostgreSQL row + optional confidential owner row into frontend object
   */
  function fromDbRow(row, ownerRow = null) {
    return normalizeProperty({
      id: row.id,
      title: row.title,
      purpose: row.purpose,
      status: row.status,
      type: row.type,
      price: row.price,
      priceDisplay: row.price_display,
      location: row.location,
      area: row.area,
      areaUnit: row.area_unit,
      bedrooms: row.bedrooms,
      bathrooms: row.bathrooms,
      parking: row.parking || '',
      shortDescription: row.short_description,
      description: row.description,
      mainImage: row.main_image,
      heroImage: row.hero_image,
      additionalImages: Array.isArray(row.additional_images) ? row.additional_images : [],
      images: Array.isArray(row.images) ? row.images : [],
      features: Array.isArray(row.features) ? row.features : [],
      availability: row.availability,
      whatsappNumber: row.whatsapp_number,
      contactLink: row.contact_link,
      isSample: row.is_sample,
      isDemo: row.is_demo,
      featured: row.featured,
      ownerName: ownerRow?.owner_name || '',
      ownerPhone: ownerRow?.owner_phone || '',
      ownerEmail: ownerRow?.owner_email || '',
      ownerNotes: ownerRow?.owner_notes || ''
    });
  }

  function toDbPropertyRow(prop) {
    const p = normalizeProperty(prop);
    return {
      id: p.id,
      title: p.title,
      purpose: p.purpose,
      status: p.status,
      type: p.type,
      price: p.price,
      price_display: p.priceDisplay,
      location: p.location,
      area: p.area,
      area_unit: p.areaUnit,
      bedrooms: p.bedrooms,
      bathrooms: p.bathrooms,
      parking: p.parking,
      short_description: p.shortDescription,
      description: p.description,
      main_image: p.mainImage,
      hero_image: p.heroImage,
      additional_images: p.additionalImages,
      images: p.images,
      features: p.features,
      availability: p.availability,
      whatsapp_number: p.whatsappNumber,
      contact_link: p.contactLink,
      is_sample: p.isSample,
      is_demo: p.isDemo,
      featured: p.featured
    };
  }

  function toDbOwnerRow(prop) {
    const p = normalizeProperty(prop);
    return {
      property_id: p.id,
      owner_name: p.ownerName,
      owner_phone: p.ownerPhone,
      owner_email: p.ownerEmail,
      owner_notes: p.ownerNotes
    };
  }

  /**
   * Strip sensitive owner confidential details for public visitors & payloads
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

  function getPublicPayload(p) {
    if (!p) return null;
    const cleanImg = (p.mainImage && !p.mainImage.startsWith('data:'))
      ? p.mainImage
      : (p.images && p.images[0] && !p.images[0].startsWith('data:')
          ? p.images[0]
          : 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80');

    const cleanImages = (p.images && Array.isArray(p.images))
      ? p.images.filter(img => typeof img === 'string' && !img.startsWith('data:') && img.length < 500)
      : [];

    return {
      id: p.id,
      title: p.title,
      purpose: p.purpose,
      status: p.status,
      type: p.type,
      price: Number(p.price) || 0,
      priceDisplay: p.priceDisplay || (p.price ? '₹' + Number(p.price).toLocaleString('en-IN') : 'Price on Request'),
      location: p.location,
      area: Number(p.area) || 0,
      areaUnit: p.areaUnit || 'sq. ft.',
      bedrooms: p.bedrooms,
      bathrooms: p.bathrooms,
      description: p.description || p.shortDescription || '',
      shortDescription: p.shortDescription || p.description || '',
      features: Array.isArray(p.features) ? p.features : [],
      availability: p.availability || 'Available',
      whatsappNumber: p.whatsappNumber || '919925027051',
      contactLink: p.contactLink || '',
      mainImage: cleanImg,
      heroImage: cleanImg,
      images: cleanImages.length > 0 ? cleanImages : [cleanImg],
      additionalImages: cleanImages.slice(1),
      isSample: false,
      isDemo: false
    };
  }

  function toUrlBase64(data) {
    try {
      const jsonStr = JSON.stringify(data);
      const bytes = new TextEncoder().encode(jsonStr);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) {
      return '';
    }
  }

  function fromUrlBase64(base64Str) {
    try {
      if (!base64Str) return null;
      let str = base64Str.replace(/-/g, '+').replace(/_/g, '/');
      while (str.length % 4) str += '=';
      const binary = atob(str);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return null;
    }
  }

  function loadProperties() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && (parsed.length > 0 || hasSyncedFromCloud)) {
          return parsed.map(normalizeProperty);
        }
      }
    } catch (e) {
      console.warn('[Stallion] Could not read properties cache:', e);
    }

    if (typeof window !== 'undefined' && Array.isArray(window.PROPERTIES_DATA)) {
      const normalized = window.PROPERTIES_DATA.map(normalizeProperty);
      saveToLocalStorage(normalized);
      return normalized;
    }

    return [];
  }

  function saveToLocalStorage(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      if (typeof window !== 'undefined') {
        window.PROPERTIES_DATA = list;
      }
    } catch (e) {
      console.warn('[Stallion] Local cache write skipped:', e);
    }
  }

  /**
   * Fetch live properties from Supabase PostgreSQL
   */
  async function fetchLiveProperties({ includeOwnerDetails = false } = {}) {
    if (cloudFetchPromise && !includeOwnerDetails) {
      return cloudFetchPromise;
    }

    const runner = (async () => {
      if (!window.StallionSupabase) return null;
      const client = await window.StallionSupabase.getClient();
      if (!client) return null;

      try {
        const { data: rows, error } = await client
          .from('properties')
          .select('*')
          .order('is_sample', { ascending: true })
          .order('created_at', { ascending: false });

        if (error) {
          console.warn('[Stallion] Supabase properties query error:', error.message);
          return null;
        }

        const ownerMap = new Map();
        const isAdmin = includeOwnerDetails || (typeof window !== 'undefined' && window.AuthManager && window.AuthManager.isAuthenticated());
        if (isAdmin) {
          const { data: ownerRows, error: ownerErr } = await client
            .from('property_owner_details')
            .select('*');
          if (!ownerErr && Array.isArray(ownerRows)) {
            ownerRows.forEach(o => ownerMap.set(o.property_id, o));
          }
        }

        hasSyncedFromCloud = true;
        const normalized = (rows || []).map(r => fromDbRow(r, ownerMap.get(r.id) || null));
        saveToLocalStorage(normalized);
        PropertyStorage.syncRepository();
        return normalized;
      } catch (e) {
        console.warn('[Stallion] Live Supabase sync error:', e);
        return null;
      } finally {
        cloudFetchPromise = null;
      }
    })();

    if (!includeOwnerDetails) {
      cloudFetchPromise = runner;
    }
    return runner;
  }

  if (typeof window !== 'undefined') {
    setTimeout(() => fetchLiveProperties(), 40);
    window.addEventListener('auth-state-changed', (e) => {
      if (e?.detail?.isAdmin) {
        fetchLiveProperties({ includeOwnerDetails: true });
      }
    });
  }

  const PropertyStorage = {
    isCloudLoaded() {
      return hasSyncedFromCloud;
    },

    async isCloudConfigured() {
      return Boolean(window.StallionSupabase && await window.StallionSupabase.isConfigured());
    },

    getAll() {
      return loadProperties();
    },

    getById(id) {
      if (!id) return null;
      const all = loadProperties();
      return all.find(p => p.id.toLowerCase() === id.toLowerCase()) || null;
    },

    save(propData) {
      const all = loadProperties();
      const normalized = normalizeProperty(propData);
      const existingIndex = all.findIndex(p => p.id.toLowerCase() === normalized.id.toLowerCase());

      if (existingIndex >= 0) {
        all[existingIndex] = normalized;
      } else {
        all.unshift(normalized);
      }

      saveToLocalStorage(all);
      this.syncRepository();
      return normalized;
    },

    delete(id) {
      if (!id) return false;
      const all = loadProperties();
      const filtered = all.filter(p => p.id.toLowerCase() !== id.toLowerCase());
      if (filtered.length === all.length) return false;

      saveToLocalStorage(filtered);
      this.syncRepository();
      return true;
    },

    resetToDefaults() {
      hasSyncedFromCloud = false;
      localStorage.removeItem(STORAGE_KEY);
      if (typeof window !== 'undefined' && Array.isArray(window.PROPERTIES_DATA)) {
        saveToLocalStorage(window.PROPERTIES_DATA);
      }
      this.syncRepository();
      return this.getAll();
    },

    exportDataFile() {
      const fileContent = this.generatePropertiesDataJs();
      const blob = new Blob([fileContent], { type: 'application/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const downloadAnchor = document.createElement('a');
      downloadAnchor.href = url;
      downloadAnchor.download = 'properties-data.js';
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      document.body.removeChild(downloadAnchor);
      URL.revokeObjectURL(url);
    },

    /**
     * Sync dynamic storage with PropertyRepository used by existing pages
     */
    syncRepository() {
      const self = this;
      if (typeof window !== 'undefined') {
        const allProps = self.getAll();
        window.PROPERTIES_DATA = allProps;

        if (window.PropertyRepository) {
          window.PropertyRepository.getAll = () => self.getAll().map(p => sanitizeForPublic(p));
          window.PropertyRepository.getById = (id) => sanitizeForPublic(self.getById(id));

          window.PropertyRepository.getFeatured = () => {
            const all = self.getAll().map(p => sanitizeForPublic(p));
            const custom = all.filter(p => !p.isSample);
            const featured = all.filter(p => p.featured);
            const result = [];
            const seen = new Set();

            custom.forEach(p => {
              if (!seen.has(p.id)) {
                result.push(p);
                seen.add(p.id);
              }
            });
            featured.forEach(p => {
              if (!seen.has(p.id)) {
                result.push(p);
                seen.add(p.id);
              }
            });
            all.forEach(p => {
              if (!seen.has(p.id)) {
                result.push(p);
                seen.add(p.id);
              }
            });
            return result;
          };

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

        window.dispatchEvent(new CustomEvent('properties-updated', { detail: allProps }));
      }
    },

    toUrlBase64,
    fromUrlBase64,
    getPublicPayload,
    formatIndianPrice,

    getPropertyShareUrl(id) {
      if (typeof window === 'undefined') return '';
      const origin = window.location.origin;
      const pathname = window.location.pathname;
      const dir = pathname.substring(0, pathname.lastIndexOf('/') + 1);
      const baseUrl = (window.location.protocol === 'file:')
        ? window.location.href.split('?')[0].substring(0, window.location.href.split('?')[0].lastIndexOf('/') + 1)
        : `${origin}${dir}`;
      return `${baseUrl}property-details.html?id=${encodeURIComponent(id)}`;
    },

    getCatalogShareUrl(targetPage = 'properties.html') {
      if (typeof window === 'undefined') return '';
      const origin = window.location.origin;
      const pathname = window.location.pathname;
      const dir = pathname.substring(0, pathname.lastIndexOf('/') + 1);
      const baseUrl = (window.location.protocol === 'file:')
        ? window.location.href.split('?')[0].substring(0, window.location.href.split('?')[0].lastIndexOf('/') + 1)
        : `${origin}${dir}`;
      return `${baseUrl}${targetPage}`;
    },

    generatePropertiesDataJs() {
      const currentList = this.getAll().map(p => {
        const sanitized = { ...p };
        delete sanitized.ownerName;
        delete sanitized.ownerPhone;
        delete sanitized.ownerEmail;
        delete sanitized.ownerNotes;
        return sanitized;
      });
      const jsonContent = JSON.stringify(currentList, null, 2);

      return `/**
 * ==============================================================================
 * STALLION REALTIES - PROPERTY LISTINGS DATABASE (BACKUP SNAPSHOT)
 * Exported: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
 * ==============================================================================
 */

const PROPERTIES_DATA = ${jsonContent};

if (typeof window !== 'undefined') {
  window.PROPERTIES_DATA = PROPERTIES_DATA;
}
`;
    },

    fetchLiveProperties,

    /**
     * Save or update property + confidential owner details in Supabase PostgreSQL
     */
    async saveToCloud(propData) {
      const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
      if (!client) {
        return { success: false, message: 'Supabase client is not configured.' };
      }

      const normalized = normalizeProperty(propData);
      const propertyRow = toDbPropertyRow(normalized);
      const ownerRow = toDbOwnerRow(normalized);

      let { error: propError } = await client
        .from('properties')
        .upsert(propertyRow, { onConflict: 'id' });

      // Backward-compatibility: if live DB has not added `parking` column yet, store structured marker in `features` JSONB
      if (propError && /parking/i.test(propError.message || '')) {
        const fallbackRow = { ...propertyRow };
        delete fallbackRow.parking;
        if (normalized.parking) {
          fallbackRow.features = [
            ...(Array.isArray(normalized.features) ? normalized.features : []),
            `${PARKING_MARKER_PREFIX}${normalized.parking}`
          ];
        }
        const retryRes = await client
          .from('properties')
          .upsert(fallbackRow, { onConflict: 'id' });
        propError = retryRes.error;
      }

      if (propError) {
        return { success: false, message: propError.message || 'Database rejected property write.' };
      }

      const { error: ownerError } = await client
        .from('property_owner_details')
        .upsert(ownerRow, { onConflict: 'property_id' });

      if (ownerError) {
        return { success: false, message: 'Property saved, but owner details error: ' + ownerError.message };
      }

      this.save(normalized);
      return { success: true, property: normalized };
    },

    /**
     * Delete property from Supabase PostgreSQL and clean up Storage images
     */
    async deleteFromCloud(id) {
      const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
      if (!client) {
        return { success: false, message: 'Supabase client is not configured.' };
      }

      const existing = this.getById(id);
      const { error } = await client
        .from('properties')
        .delete()
        .eq('id', id);

      if (error) {
        return { success: false, message: error.message || 'Failed to delete property from database.' };
      }

      if (existing && Array.isArray(existing.images) && window.StallionSupabase) {
        window.StallionSupabase.deletePropertyImages(existing.images);
      }

      this.delete(id);
      return { success: true };
    },

    /**
     * Submit customer tour request or contact enquiry to Supabase enquiries table
     */
    async submitEnquiry(enquiry) {
      const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
      if (!client) {
        return { success: false, message: 'Database connection unavailable.' };
      }

      const payload = {
        source_type: enquiry.sourceType === 'tour_request' ? 'tour_request' : 'contact_enquiry',
        property_id: enquiry.propertyId || null,
        property_title: enquiry.propertyTitle || '',
        name: String(enquiry.name || '').trim(),
        phone: String(enquiry.phone || '').trim(),
        email: String(enquiry.email || '').trim(),
        interest: String(enquiry.interest || '').trim(),
        message: String(enquiry.message || '').trim()
      };

      const { error } = await client
        .from('enquiries')
        .insert(payload);

      if (error) {
        return { success: false, message: error.message || 'Could not save enquiry.' };
      }

      return { success: true };
    },

    /**
     * Admin-only: Fetch customer enquiries from Supabase
     */
    async fetchEnquiries() {
      const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
      if (!client) return { success: false, data: [], message: 'Supabase not configured.' };

      const { data, error } = await client
        .from('enquiries')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        return { success: false, data: [], message: error.message };
      }

      return { success: true, data: data || [] };
    },

    /**
     * Admin-only: Update enquiry status or delete enquiry
     */
    async updateEnquiryStatus(id, status) {
      const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
      if (!client) return { success: false };
      const { error } = await client.from('enquiries').update({ status }).eq('id', id);
      return { success: !error, message: error?.message };
    },

    async deleteEnquiry(id) {
      const client = window.StallionSupabase ? await window.StallionSupabase.getClient() : null;
      if (!client) return { success: false };
      const { error } = await client.from('enquiries').delete().eq('id', id);
      return { success: !error, message: error?.message };
    }
  };

  return PropertyStorage;
})();

if (typeof window !== 'undefined') {
  window.PropertyStorage = PropertyStorage;
  PropertyStorage.syncRepository();
}
