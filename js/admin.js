/**
 * ==============================================================================
 * STALLION REALTIES - ADMIN DASHBOARD CONTROLLER
 * Connected directly to Supabase PostgreSQL, Supabase Storage & Supabase Auth
 * ==============================================================================
 */

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Guard route: verify active Supabase JWT & admin role
  const isAuthorized = await AuthManager.requireAuth();
  if (!isAuthorized) return;

  const adminMain = document.getElementById('adminMainContent');
  if (adminMain) adminMain.style.visibility = 'visible';

  // 2. Set active user label
  const userLabel = document.getElementById('activeUserLabel');
  if (userLabel) {
    userLabel.textContent = AuthManager.getCurrentUser();
  }

  // 3. State management
  let currentMainImage = '';
  let currentAdditionalImages = [];
  let pendingDeleteId = null;
  let activeUploads = 0;

  // Cache DOM elements
  const tableBody = document.getElementById('adminTableBody');
  const searchInput = document.getElementById('adminSearchInput');
  const statusFilter = document.getElementById('adminStatusFilter');
  const purposeFilter = document.getElementById('adminPurposeFilter');

  // Modals
  const propModal = document.getElementById('propertyModal');
  const deleteModal = document.getElementById('deleteModal');
  const passwordModal = document.getElementById('passwordModal');
  const enquiriesModal = document.getElementById('enquiriesModal');
  const propForm = document.getElementById('propertyForm');
  const passwordForm = document.getElementById('passwordForm');
  const savePropertyBtn = document.getElementById('savePropertyBtn');

  // Image Upload Controls
  const mainDropzone = document.getElementById('mainImageDropzone');
  const mainFileInput = document.getElementById('mainImageFileInput');
  const mainUrlInput = document.getElementById('propMainImageUrl');
  const mainPreviewWrap = document.getElementById('mainImagePreviewWrap');
  const mainPreviewImg = document.getElementById('mainImagePreviewImg');

  const addDropzone = document.getElementById('additionalImagesDropzone');
  const addFileInput = document.getElementById('additionalImagesFileInput');
  const addPreviewStrip = document.getElementById('additionalImagesPreviewStrip');

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setUploadBusy(isStarting) {
    activeUploads = Math.max(0, activeUploads + (isStarting ? 1 : -1));
    if (savePropertyBtn) {
      savePropertyBtn.disabled = activeUploads > 0;
      savePropertyBtn.textContent = activeUploads > 0 ? 'Uploading Photos...' : 'Save Property Listing';
    }
  }

  /* ==========================================================================
     CLOUD STATUS BANNER
     ========================================================================== */
  async function updateDatabaseBannerStatus() {
    const liveSyncDot = document.getElementById('liveSyncStatusDot');
    const liveSyncText = document.getElementById('liveSyncStatusText');
    const configured = window.StallionSupabase ? await window.StallionSupabase.isConfigured() : false;

    if (configured) {
      if (liveSyncDot) liveSyncDot.style.background = 'var(--accent-green)';
      if (liveSyncText) {
        liveSyncText.innerHTML = '<strong>Cloud Database:</strong> <span style="color: var(--accent-green);">&#10003; Connected to Supabase PostgreSQL &amp; Storage</span>';
      }
    } else {
      if (liveSyncDot) liveSyncDot.style.background = 'var(--accent-red)';
      if (liveSyncText) {
        liveSyncText.innerHTML = '<strong>Cloud Database:</strong> <span style="color: var(--accent-red);">Supabase Environment Variables Missing</span>';
      }
    }
  }

  /* ==========================================================================
     METRICS CALCULATION
     ========================================================================== */
  function updateMetrics(list) {
    const total = list.length;
    let available = 0, sold = 0, rented = 0, comingSoon = 0;

    list.forEach(p => {
      const avail = (p.availability || '').toLowerCase();
      if (avail === 'available') available++;
      else if (avail === 'sold') sold++;
      else if (avail === 'rented') rented++;
      else if (avail === 'coming soon') comingSoon++;
    });

    document.getElementById('metricTotal').textContent = total;
    document.getElementById('metricAvailable').textContent = available;
    document.getElementById('metricSold').textContent = sold;
    document.getElementById('metricRented').textContent = rented;
    document.getElementById('metricComingSoon').textContent = comingSoon;
  }

  /* ==========================================================================
     TABLE RENDERING & FILTERING
     ========================================================================== */
  function renderTable() {
    const all = PropertyStorage.getAll();
    updateMetrics(all);

    const query = (searchInput?.value || '').toLowerCase().trim();
    const statusVal = statusFilter?.value || 'all';
    const purposeVal = purposeFilter?.value || 'all';

    const filtered = all.filter(p => {
      if (query) {
        const matchTitle = (p.title || '').toLowerCase().includes(query);
        const matchLoc = (p.location || '').toLowerCase().includes(query);
        const matchId = (p.id || '').toLowerCase().includes(query);
        if (!matchTitle && !matchLoc && !matchId) return false;
      }

      if (statusVal !== 'all') {
        if ((p.availability || '').toLowerCase() !== statusVal.toLowerCase()) return false;
      }

      if (purposeVal !== 'all') {
        if ((p.purpose || '').toLowerCase() !== purposeVal.toLowerCase()) return false;
      }

      return true;
    });

    if (filtered.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align: center; padding: 45px 20px; color: var(--text-muted);">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="var(--gold-primary)" style="margin-bottom: 8px;"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
            <div style="font-size: 1.05rem; font-weight: 600; color: #fff;">No property listings match your filters</div>
            <div style="font-size: 0.85rem; margin-top: 4px;">Click "+ Add New Property" above to create a listing in Supabase.</div>
          </td>
        </tr>
      `;
      return;
    }

    tableBody.innerHTML = filtered.map(p => {
      const avail = p.availability || 'Available';
      let availClass = 'badge-avail-available';
      if (avail.toLowerCase() === 'sold') availClass = 'badge-avail-sold';
      else if (avail.toLowerCase() === 'rented') availClass = 'badge-avail-rented';
      else if (avail.toLowerCase() === 'coming soon') availClass = 'badge-avail-coming-soon';

      const thumbUrl = p.mainImage || (p.images && p.images[0]) || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=120&q=80';
      const unit = p.areaUnit || 'sq. ft.';

      const ownerName = p.ownerName ? escapeHtml(p.ownerName) : '—';
      const safePhone = escapeHtml(p.ownerPhone || '');
      const ownerPhone = p.ownerPhone
        ? `<a href="tel:${safePhone}" style="color: var(--gold-light); text-decoration: none; font-weight: 600;">${safePhone}</a>`
        : '<span style="color: var(--text-muted); font-size: 0.78rem;">Not set</span>';
      const ownerWa = p.ownerPhone
        ? `<a href="https://wa.me/${p.ownerPhone.replace(/[^0-9]/g, '')}" target="_blank" rel="noopener" style="color: #25d366; margin-left: 6px; text-decoration: none;" title="Chat with Owner on WhatsApp">💬</a>`
        : '';

      return `
        <tr data-id="${escapeHtml(p.id)}">
          <td>
            <img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(p.title)}" class="table-prop-thumb" loading="lazy" />
          </td>
          <td>
            <div class="table-prop-info">
              <span class="table-prop-title">${escapeHtml(p.title)}</span>
              <span class="table-prop-meta">ID: ${escapeHtml(p.id)} &bull; ${escapeHtml(p.location)}</span>
            </div>
          </td>
          <td><span class="badge badge-type">${escapeHtml(p.type)}</span></td>
          <td><strong style="color: #fff;">${escapeHtml(p.purpose)}</strong></td>
          <td><span style="color: var(--gold-light); font-weight: 700;">${escapeHtml(p.priceDisplay)}</span></td>
          <td>${escapeHtml(p.area)} ${escapeHtml(unit)}</td>
          <td><span class="badge ${availClass}">${escapeHtml(avail)}</span></td>
          <td style="background: rgba(212, 175, 55, 0.03); border-left: 1px solid rgba(212, 175, 55, 0.15); border-right: 1px solid rgba(212, 175, 55, 0.15);">
            <div style="font-size: 0.88rem; font-weight: 600; color: #fff;">${ownerName}</div>
            <div style="font-size: 0.82rem; margin-top: 2px;">
              ${ownerPhone} ${ownerWa}
            </div>
            ${p.ownerNotes ? `<div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px; max-width: 170px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(p.ownerNotes)}">📝 ${escapeHtml(p.ownerNotes)}</div>` : ''}
          </td>
          <td style="text-align: right;">
            <div class="action-btns">
              <button class="btn-action btn-share-row share-btn" data-id="${escapeHtml(p.id)}" title="Share Listing" style="color: var(--gold-light); border-color: rgba(212, 175, 55, 0.4);">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92c0-1.61-1.31-2.92-2.92-2.92z"/></svg>
                Share
              </button>

              <button class="btn-action btn-edit edit-btn" data-id="${escapeHtml(p.id)}" title="Edit Listing">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
                Edit
              </button>

              <button class="btn-action btn-delete delete-btn" data-id="${escapeHtml(p.id)}" data-title="${escapeHtml(p.title)}" title="Delete Listing">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
                Delete
              </button>

              <a href="property-details.html?id=${encodeURIComponent(p.id)}" target="_blank" class="btn-action btn-view-live" title="View Listing Live">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>
              </a>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    document.querySelectorAll('.share-btn').forEach(b => {
      b.addEventListener('click', () => {
        if (window.PropertyShare) window.PropertyShare.open(b.dataset.id);
      });
    });

    document.querySelectorAll('.edit-btn').forEach(b => {
      b.addEventListener('click', () => openEditModal(b.dataset.id));
    });

    document.querySelectorAll('.delete-btn').forEach(b => {
      b.addEventListener('click', () => openDeleteModal(b.dataset.id, b.dataset.title));
    });
  }

  /* ==========================================================================
     SUPABASE STORAGE IMAGE UPLOADS (MAIN & GALLERY)
     ========================================================================== */
  function getActiveUploadId() {
    const existing = document.getElementById('propId')?.value?.trim();
    if (existing) return existing;
    const tempId = 'stallion-' + Date.now().toString().slice(-6);
    const idField = document.getElementById('propId');
    if (idField) idField.value = tempId;
    return tempId;
  }

  if (mainDropzone) {
    mainDropzone.addEventListener('click', () => mainFileInput.click());
  }

  if (mainFileInput) {
    mainFileInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const propId = getActiveUploadId();
      setUploadBusy(true);
      try {
        const uploaded = await window.StallionSupabase.uploadPropertyImage(file, propId, 'main');
        setMainImage(uploaded.url);
        if (mainUrlInput) mainUrlInput.value = uploaded.url;
        window.showToast('Main photo uploaded to Supabase Storage!', 'success');
      } catch (err) {
        window.showToast('Image upload failed: ' + err.message, 'error');
      } finally {
        setUploadBusy(false);
        mainFileInput.value = '';
      }
    });
  }

  if (mainUrlInput) {
    mainUrlInput.addEventListener('input', () => {
      const url = mainUrlInput.value.trim();
      if (url) setMainImage(url);
    });
  }

  function setMainImage(src) {
    currentMainImage = src;
    if (mainPreviewImg && mainPreviewWrap) {
      mainPreviewImg.src = src;
      mainPreviewWrap.style.display = 'block';
    }
  }

  if (addDropzone) {
    addDropzone.addEventListener('click', () => addFileInput.click());
  }

  if (addFileInput) {
    addFileInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files);
      if (files.length === 0) return;

      const propId = getActiveUploadId();
      setUploadBusy(true);
      let uploadedCount = 0;

      for (const file of files) {
        try {
          const uploaded = await window.StallionSupabase.uploadPropertyImage(file, propId, 'gallery');
          currentAdditionalImages.push(uploaded.url);
          uploadedCount++;
        } catch (err) {
          window.showToast(`Failed to upload ${file.name}: ${err.message}`, 'error');
        }
      }

      renderAdditionalImagesPreview();
      if (uploadedCount > 0) {
        window.showToast(`Uploaded ${uploadedCount} gallery photo(s) to Supabase Storage!`, 'success');
      }
      setUploadBusy(false);
      addFileInput.value = '';
    });
  }

  function renderAdditionalImagesPreview() {
    if (!addPreviewStrip) return;
    addPreviewStrip.innerHTML = currentAdditionalImages.map((src, index) => `
      <div class="preview-thumb-wrap">
        <img src="${escapeHtml(src)}" alt="Gallery ${index + 1}" />
        <button type="button" class="preview-remove-btn" data-index="${index}" title="Remove photo">&times;</button>
      </div>
    `).join('');

    addPreviewStrip.querySelectorAll('.preview-remove-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.index, 10);
        const removedUrl = currentAdditionalImages.splice(idx, 1)[0];
        if (removedUrl && window.StallionSupabase) {
          window.StallionSupabase.deletePropertyImages([removedUrl]);
        }
        renderAdditionalImagesPreview();
      });
    });
  }

  /* ==========================================================================
     MODAL CONTROLS: ADD / EDIT
     ========================================================================== */
  const AMENITY_ALIASES = {
    'television': 'Television (TV)',
    'tv': 'Television (TV)',
    'television (tv)': 'Television (TV)',
    'air conditioner': 'Air Conditioner (AC)',
    'ac': 'Air Conditioner (AC)',
    'air conditioner (ac)': 'Air Conditioner (AC)',
    'refrigerator': 'Refrigerator / Fridge',
    'fridge': 'Refrigerator / Fridge',
    'refrigerator / fridge': 'Refrigerator / Fridge',
    'wardrobe': 'Wardrobe / Cupboard',
    'cupboard': 'Wardrobe / Cupboard',
    'wardrobe / cupboard': 'Wardrobe / Cupboard',
    'bed': 'Beds',
    'beds': 'Beds',
    'double bed': 'Double Beds',
    'double beds': 'Double Beds',
    'chair': 'Chairs',
    'chairs': 'Chairs',
    'fan': 'Fans',
    'fans': 'Fans'
  };

  function getAmenityCheckboxes() {
    return Array.from(document.querySelectorAll('.amenity-checkbox'));
  }

  function updateAmenitiesSelectedCount() {
    const countEl = document.getElementById('amenitiesSelectedCount');
    if (!countEl) return;
    const checkedCount = getAmenityCheckboxes().filter(cb => cb.checked).length;
    countEl.textContent = `${checkedCount} selected`;
  }

  function setAmenityCheckboxes(featuresList = []) {
    const checkboxes = getAmenityCheckboxes();
    checkboxes.forEach(cb => { cb.checked = false; });

    const valueByLower = new Map();
    checkboxes.forEach(cb => valueByLower.set(cb.value.toLowerCase(), cb));

    const customFeatures = [];
    const seenCustom = new Set();

    (Array.isArray(featuresList) ? featuresList : []).forEach(rawItem => {
      const item = String(rawItem || '').trim();
      if (!item) return;
      const lower = item.toLowerCase();
      const canonical = AMENITY_ALIASES[lower] || item;
      const matchedCb = valueByLower.get(canonical.toLowerCase()) || valueByLower.get(lower);

      if (matchedCb) {
        matchedCb.checked = true;
      } else if (!seenCustom.has(lower)) {
        seenCustom.add(lower);
        customFeatures.push(item);
      }
    });

    const customInput = document.getElementById('propCustomFeatures');
    if (customInput) {
      customInput.value = customFeatures.join(', ');
    }
    updateAmenitiesSelectedCount();
  }

  function getSelectedAmenities() {
    const result = [];
    const seen = new Set();

    getAmenityCheckboxes().forEach(cb => {
      if (cb.checked) {
        const val = cb.value.trim();
        const lower = val.toLowerCase();
        if (val && !seen.has(lower)) {
          seen.add(lower);
          result.push(val);
        }
      }
    });

    const customRaw = document.getElementById('propCustomFeatures')?.value || '';
    customRaw
      .split(',')
      .map(f => f.trim())
      .filter(f => f.length > 0)
      .forEach(item => {
        const lower = item.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          result.push(item);
        }
      });

    return result;
  }

  getAmenityCheckboxes().forEach(cb => {
    cb.addEventListener('change', updateAmenitiesSelectedCount);
  });

  document.getElementById('selectAllAmenitiesBtn')?.addEventListener('click', () => {
    getAmenityCheckboxes().forEach(cb => { cb.checked = true; });
    updateAmenitiesSelectedCount();
  });

  document.getElementById('clearAllAmenitiesBtn')?.addEventListener('click', () => {
    getAmenityCheckboxes().forEach(cb => { cb.checked = false; });
    updateAmenitiesSelectedCount();
  });

  function updatePricePreviewHint() {
    const previewEl = document.getElementById('pricePreviewHint');
    if (!previewEl) return;
    const rawVal = document.getElementById('propPrice')?.value;
    const purpose = document.getElementById('propPurpose')?.value || 'For Sale';
    const num = Number(rawVal);
    if (!rawVal || !Number.isFinite(num) || num <= 0) {
      previewEl.textContent = 'Enter amount above';
      return;
    }
    const formatted = window.PropertyStorage && typeof window.PropertyStorage.formatIndianPrice === 'function'
      ? window.PropertyStorage.formatIndianPrice(num, purpose)
      : `₹${num.toLocaleString('en-IN')}`;
    previewEl.textContent = formatted;
  }

  document.getElementById('propPrice')?.addEventListener('input', updatePricePreviewHint);
  document.getElementById('propPurpose')?.addEventListener('change', updatePricePreviewHint);

  function openAddModal() {
    propForm.reset();
    document.getElementById('propId').value = '';
    document.getElementById('modalTitle').textContent = 'Add New Property Listing';
    document.getElementById('propFeatured').checked = true;
    const parkingEl = document.getElementById('propParking');
    if (parkingEl) parkingEl.value = '';
    setAmenityCheckboxes([]);
    updatePricePreviewHint();
    currentMainImage = '';
    currentAdditionalImages = [];
    if (mainPreviewWrap) mainPreviewWrap.style.display = 'none';
    if (mainPreviewImg) mainPreviewImg.src = '';
    renderAdditionalImagesPreview();
    propModal.classList.add('open');
  }

  function openEditModal(id) {
    const prop = PropertyStorage.getById(id);
    if (!prop) return;

    propForm.reset();
    document.getElementById('modalTitle').textContent = `Edit Property: ${prop.title}`;
    document.getElementById('propId').value = prop.id;
    document.getElementById('propTitle').value = prop.title || '';
    document.getElementById('propPurpose').value = prop.purpose || 'For Sale';
    document.getElementById('propType').value = prop.type || 'House';
    document.getElementById('propPrice').value = prop.price || '';
    document.getElementById('propLocation').value = prop.location || '';
    document.getElementById('propArea').value = prop.area || '';
    document.getElementById('propAreaUnit').value = prop.areaUnit || 'sq. ft.';
    document.getElementById('propAvailability').value = prop.availability || 'Available';
    document.getElementById('propBedrooms').value = prop.bedrooms !== null ? prop.bedrooms : '';
    document.getElementById('propBathrooms').value = prop.bathrooms !== null ? prop.bathrooms : '';
    const parkingEl = document.getElementById('propParking');
    if (parkingEl) {
      const validParking = ['Private Parking', 'Public Parking', 'Not Available'].includes(prop.parking)
        ? prop.parking
        : '';
      parkingEl.value = validParking;
    }
    document.getElementById('propDescription').value = prop.shortDescription || prop.description || '';
    setAmenityCheckboxes(prop.features || []);
    updatePricePreviewHint();
    document.getElementById('propWhatsapp').value = prop.whatsappNumber && !prop.whatsappNumber.includes('[YOUR') ? prop.whatsappNumber : '';
    document.getElementById('propFeatured').checked = Boolean(prop.featured);

    document.getElementById('propOwnerName').value = prop.ownerName || '';
    document.getElementById('propOwnerPhone').value = prop.ownerPhone || '';
    document.getElementById('propOwnerEmail').value = prop.ownerEmail || '';
    document.getElementById('propOwnerNotes').value = prop.ownerNotes || '';

    currentMainImage = prop.mainImage || (prop.images && prop.images[0]) || '';
    if (currentMainImage) {
      setMainImage(currentMainImage);
      if (mainUrlInput) mainUrlInput.value = currentMainImage.startsWith('data:') ? '' : currentMainImage;
    } else {
      if (mainPreviewWrap) mainPreviewWrap.style.display = 'none';
    }

    currentAdditionalImages = (prop.additionalImages && prop.additionalImages.length > 0)
      ? [...prop.additionalImages]
      : (prop.images ? prop.images.slice(1) : []);
    renderAdditionalImagesPreview();

    propModal.classList.add('open');
  }

  function closeModal() {
    propModal.classList.remove('open');
  }

  propForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (activeUploads > 0) {
      window.showToast('Please wait for image uploads to finish.', 'info');
      return;
    }

    const title = document.getElementById('propTitle').value.trim();
    const purpose = document.getElementById('propPurpose').value;
    const type = document.getElementById('propType').value;
    const price = Number(document.getElementById('propPrice').value);
    const location = document.getElementById('propLocation').value.trim();
    const area = Number(document.getElementById('propArea').value);
    const areaUnit = document.getElementById('propAreaUnit').value;
    const availability = document.getElementById('propAvailability').value;
    const bedrooms = document.getElementById('propBedrooms').value ? Number(document.getElementById('propBedrooms').value) : null;
    const bathrooms = document.getElementById('propBathrooms').value ? Number(document.getElementById('propBathrooms').value) : null;
    const parking = document.getElementById('propParking').value;
    const description = document.getElementById('propDescription').value.trim();
    const whatsapp = document.getElementById('propWhatsapp').value.trim();
    const featured = document.getElementById('propFeatured').checked;
    const existingId = document.getElementById('propId').value.trim();

    const ownerName = document.getElementById('propOwnerName').value.trim();
    const ownerPhone = document.getElementById('propOwnerPhone').value.trim();
    const ownerEmail = document.getElementById('propOwnerEmail').value.trim();
    const ownerNotes = document.getElementById('propOwnerNotes').value.trim();

    const priceDisplay = window.PropertyStorage && typeof window.PropertyStorage.formatIndianPrice === 'function'
      ? window.PropertyStorage.formatIndianPrice(price, purpose)
      : (purpose === 'For Rent'
        ? `₹${price.toLocaleString('en-IN')} / month`
        : `₹${price.toLocaleString('en-IN')}`);

    const features = getSelectedAmenities();

    const mainImg = currentMainImage || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80';
    const allImages = [mainImg, ...currentAdditionalImages];

    const propData = {
      id: existingId || ('stallion-' + Date.now().toString().slice(-6)),
      isSample: false,
      isDemo: false,
      title,
      purpose,
      type,
      price,
      priceDisplay,
      location,
      area,
      areaUnit,
      availability,
      bedrooms,
      bathrooms,
      parking,
      shortDescription: description,
      description,
      features,
      mainImage: mainImg,
      heroImage: mainImg,
      additionalImages: currentAdditionalImages,
      images: allImages,
      whatsappNumber: whatsapp || '919925027051',
      featured,
      ownerName,
      ownerPhone,
      ownerEmail,
      ownerNotes
    };

    if (savePropertyBtn) {
      savePropertyBtn.disabled = true;
      savePropertyBtn.textContent = 'Saving to Supabase...';
    }

    const res = await PropertyStorage.saveToCloud(propData);

    if (savePropertyBtn) {
      savePropertyBtn.disabled = false;
      savePropertyBtn.textContent = 'Save Property Listing';
    }

    if (!res || !res.success) {
      window.showToast('Save failed: ' + (res?.message || 'Database error.'), 'error');
      return;
    }

    closeModal();
    window.showToast(`Property "${title}" is now live in Supabase!`, 'success');
    renderTable();
  });

  /* ==========================================================================
     MODAL CONTROLS: DELETE
     ========================================================================== */
  function openDeleteModal(id, title) {
    pendingDeleteId = id;
    document.getElementById('deleteModalMsg').textContent =
      `Are you sure you want to permanently delete "${title}" (Ref ID: ${id})? It will be removed from Supabase and all public website pages immediately.`;
    deleteModal.classList.add('open');
  }

  function closeDeleteModal() {
    deleteModal.classList.remove('open');
    pendingDeleteId = null;
  }

  document.getElementById('confirmDeleteBtn')?.addEventListener('click', async () => {
    if (!pendingDeleteId) return;
    const btn = document.getElementById('confirmDeleteBtn');
    const origText = btn ? btn.textContent : 'Confirm Delete';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Deleting...';
    }

    const res = await PropertyStorage.deleteFromCloud(pendingDeleteId);

    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }

    if (!res || !res.success) {
      window.showToast('Delete failed: ' + (res?.message || 'Database error.'), 'error');
      return;
    }

    closeDeleteModal();
    window.showToast('Property removed from Supabase successfully.', 'success');
    renderTable();
  });

  /* ==========================================================================
     MODAL CONTROLS: CHANGE PASSWORD
     ========================================================================== */
  function openPasswordModal() {
    passwordForm.reset();
    passwordModal.classList.add('open');
  }

  function closePasswordModal() {
    passwordModal.classList.remove('open');
  }

  passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const current = document.getElementById('currentPassInput').value;
    const newPass = document.getElementById('newPassInput').value;
    const confirmPass = document.getElementById('confirmPassInput').value;

    if (newPass !== confirmPass) {
      alert('New password and confirmation do not match.');
      return;
    }

    const result = await AuthManager.changePassword(current, newPass);
    if (result.success) {
      closePasswordModal();
      window.showToast(result.message, 'success');
    } else {
      alert(result.message);
    }
  });

  /* ==========================================================================
     MODAL CONTROLS: CUSTOMER ENQUIRIES VIEWER (SUPABASE)
     ========================================================================== */
  async function loadEnquiries(renderInsideModal = false) {
    const countBadge = document.getElementById('enquiriesCountBadge');
    const listContainer = document.getElementById('enquiriesListContainer');
    if (renderInsideModal && listContainer) {
      listContainer.innerHTML = '<div style="color: var(--text-muted); text-align: center; padding: 30px;">Loading enquiries from Supabase...</div>';
    }

    const res = await PropertyStorage.fetchEnquiries();
    if (!res.success) {
      if (renderInsideModal && listContainer) {
        listContainer.innerHTML = `<div style="color: var(--accent-red); padding: 20px;">Could not load enquiries: ${escapeHtml(res.message)}</div>`;
      }
      return;
    }

    const rows = res.data || [];
    if (countBadge) countBadge.textContent = rows.length;

    if (!renderInsideModal || !listContainer) return;

    if (rows.length === 0) {
      listContainer.innerHTML = '<div style="color: var(--text-muted); text-align: center; padding: 36px;">No customer enquiries received yet.</div>';
      return;
    }

    listContainer.innerHTML = rows.map(item => {
      const dateStr = item.created_at
        ? new Date(item.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
        : '';
      const cleanWa = String(item.phone || '').replace(/[^0-9]/g, '');
      const typeLabel = item.source_type === 'tour_request' ? 'Private Tour Request' : 'Contact Enquiry';
      return `
        <div style="background: rgba(10, 15, 29, 0.7); border: 1px solid rgba(255,255,255,0.1); border-radius: var(--radius-sm); padding: 14px 16px;">
          <div style="display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 8px;">
            <div>
              <strong style="color: #fff; font-size: 1rem;">${escapeHtml(item.name)}</strong>
              <span class="badge badge-type" style="margin-left: 8px;">${typeLabel}</span>
              ${item.property_title ? `<span style="color: var(--gold-light); font-size: 0.84rem; margin-left: 8px;">${escapeHtml(item.property_title)}</span>` : ''}
            </div>
            <div style="font-size: 0.78rem; color: var(--text-muted);">${escapeHtml(dateStr)}</div>
          </div>
          <div style="font-size: 0.88rem; color: var(--text-secondary); display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 8px;">
            <span>📞 <a href="tel:${escapeHtml(item.phone)}" style="color: var(--gold-light); text-decoration: none;">${escapeHtml(item.phone)}</a></span>
            ${item.email ? `<span>✉️ <a href="mailto:${escapeHtml(item.email)}" style="color: var(--text-secondary); text-decoration: none;">${escapeHtml(item.email)}</a></span>` : ''}
            ${item.interest ? `<span>🏷️ ${escapeHtml(item.interest)}</span>` : ''}
          </div>
          ${item.message ? `<div style="font-size: 0.86rem; color: #fff; background: rgba(255,255,255,0.04); padding: 8px 10px; border-radius: 4px; margin-bottom: 10px;">${escapeHtml(item.message)}</div>` : ''}
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center; justify-content: space-between;">
            <div style="display: flex; gap: 8px;">
              ${cleanWa ? `<a href="https://wa.me/${cleanWa}" target="_blank" rel="noopener noreferrer" class="btn-action" style="background: rgba(37, 211, 102, 0.15); color: #25d366; border-color: rgba(37, 211, 102, 0.4); text-decoration: none;">WhatsApp</a>` : ''}
              <select class="admin-filter-select enquiry-status-select" data-id="${escapeHtml(item.id)}" style="padding: 4px 8px; font-size: 0.78rem;">
                <option value="New" ${item.status === 'New' ? 'selected' : ''}>New</option>
                <option value="Contacted" ${item.status === 'Contacted' ? 'selected' : ''}>Contacted</option>
                <option value="Closed" ${item.status === 'Closed' ? 'selected' : ''}>Closed</option>
              </select>
            </div>
            <button type="button" class="btn-action btn-delete delete-enquiry-btn" data-id="${escapeHtml(item.id)}">Delete</button>
          </div>
        </div>
      `;
    }).join('');

    listContainer.querySelectorAll('.enquiry-status-select').forEach(sel => {
      sel.addEventListener('change', async () => {
        const resUpd = await PropertyStorage.updateEnquiryStatus(sel.dataset.id, sel.value);
        if (resUpd.success) window.showToast('Enquiry status updated.', 'success');
      });
    });

    listContainer.querySelectorAll('.delete-enquiry-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this enquiry record?')) return;
        const resDel = await PropertyStorage.deleteEnquiry(btn.dataset.id);
        if (resDel.success) {
          window.showToast('Enquiry deleted.', 'success');
          loadEnquiries(true);
        }
      });
    });
  }

  function openEnquiriesModal() {
    if (!enquiriesModal) return;
    enquiriesModal.classList.add('open');
    loadEnquiries(true);
  }

  function closeEnquiriesModal() {
    if (enquiriesModal) enquiriesModal.classList.remove('open');
  }

  /* ==========================================================================
     TOOLBAR & GLOBAL EVENT BINDINGS
     ========================================================================== */
  document.getElementById('addNewPropBtn')?.addEventListener('click', openAddModal);
  document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);
  document.getElementById('cancelModalBtn')?.addEventListener('click', closeModal);

  document.getElementById('closeDeleteModalBtn')?.addEventListener('click', closeDeleteModal);
  document.getElementById('cancelDeleteBtn')?.addEventListener('click', closeDeleteModal);

  document.getElementById('changePassBtn')?.addEventListener('click', openPasswordModal);
  document.getElementById('closePasswordModalBtn')?.addEventListener('click', closePasswordModal);
  document.getElementById('cancelPasswordBtn')?.addEventListener('click', closePasswordModal);

  document.getElementById('viewEnquiriesBtn')?.addEventListener('click', openEnquiriesModal);
  document.getElementById('closeEnquiriesModalBtn')?.addEventListener('click', closeEnquiriesModal);
  document.getElementById('closeEnquiriesFooterBtn')?.addEventListener('click', closeEnquiriesModal);
  document.getElementById('refreshEnquiriesModalBtn')?.addEventListener('click', () => loadEnquiries(true));

  document.getElementById('logoutBtn')?.addEventListener('click', () => AuthManager.logout());

  document.getElementById('refreshCloudBtn')?.addEventListener('click', async () => {
    window.showToast('Refreshing from Supabase...', 'info');
    await PropertyStorage.fetchLiveProperties({ includeOwnerDetails: true });
    await loadEnquiries(false);
    renderTable();
    window.showToast('Live database synced!', 'success');
  });

  document.getElementById('shareWebsiteLinkBtn')?.addEventListener('click', () => {
    const catalogUrl = PropertyStorage.getCatalogShareUrl('index.html');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(catalogUrl).then(() => {
        window.showToast('Copied website link to clipboard!', 'success');
      }).catch(() => {
        prompt('Website link:', catalogUrl);
      });
    } else {
      prompt('Website link:', catalogUrl);
    }
  });

  document.getElementById('exportDataBtn')?.addEventListener('click', () => {
    PropertyStorage.exportDataFile();
    window.showToast('Downloaded backup properties-data.js file!', 'success');
  });

  if (searchInput) searchInput.addEventListener('input', renderTable);
  if (statusFilter) statusFilter.addEventListener('change', renderTable);
  if (purposeFilter) purposeFilter.addEventListener('change', renderTable);

  window.addEventListener('properties-updated', renderTable);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      closeDeleteModal();
      closePasswordModal();
      closeEnquiriesModal();
    }
  });

  // Initial load from Supabase PostgreSQL
  await updateDatabaseBannerStatus();
  await PropertyStorage.fetchLiveProperties({ includeOwnerDetails: true });
  await loadEnquiries(false);
  renderTable();
});
