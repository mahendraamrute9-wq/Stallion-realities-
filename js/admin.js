/**
 * ==============================================================================
 * STALLION REALTIES - ADMIN DASHBOARD CONTROLLER
 * Full CRUD, Supabase Database & Storage Integration, Live Metrics & Security
 * ==============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Guard route: require authenticated session
  AuthManager.requireAuth();

  // 2. Set active user label
  const userLabel = document.getElementById('activeUserLabel');
  if (userLabel) {
    userLabel.textContent = AuthManager.getCurrentUser();
  }

  // 3. State management for image uploads
  let currentMainImage = '';
  let currentAdditionalImages = [];
  let pendingDeleteId = null;

  // Cache DOM elements
  const tableBody = document.getElementById('adminTableBody');
  const searchInput = document.getElementById('adminSearchInput');
  const statusFilter = document.getElementById('adminStatusFilter');
  const purposeFilter = document.getElementById('adminPurposeFilter');
  
  // Modals
  const propModal = document.getElementById('propertyModal');
  const deleteModal = document.getElementById('deleteModal');
  const passwordModal = document.getElementById('passwordModal');
  const propForm = document.getElementById('propertyForm');
  const passwordForm = document.getElementById('passwordForm');

  // Image Upload Controls
  const mainDropzone = document.getElementById('mainImageDropzone');
  const mainFileInput = document.getElementById('mainImageFileInput');
  const mainUrlInput = document.getElementById('propMainImageUrl');
  const mainPreviewWrap = document.getElementById('mainImagePreviewWrap');
  const mainPreviewImg = document.getElementById('mainImagePreviewImg');

  const addDropzone = document.getElementById('additionalImagesDropzone');
  const addFileInput = document.getElementById('additionalImagesFileInput');
  const addPreviewStrip = document.getElementById('additionalImagesPreviewStrip');

  /* ==========================================================================
     IMAGE RESIZING & FILEREADER FALLBACK
     ========================================================================== */
  function fileToDataUrl(file, maxWidth = 1200, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          if (img.width <= maxWidth && img.height <= maxWidth) {
            resolve(e.target.result);
            return;
          }
          const ratio = Math.min(maxWidth / img.width, maxWidth / img.height);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => resolve(e.target.result);
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  /**
   * Upload image to Supabase Storage if configured; otherwise fallback to data URL
   */
  async function processImageUpload(file, folder = 'properties') {
    if (PropertyStorage.isConfigured()) {
      try {
        const res = await PropertyStorage.uploadImage(file, folder);
        if (res && res.url) {
          return res.url;
        }
      } catch (err) {
        console.warn('[Stallion] Supabase Storage upload failed, using local format:', err);
        window.showToast('Note: Supabase Storage upload error (' + err.message + '). Using local photo preview.', 'warning');
      }
    }
    return await fileToDataUrl(file);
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
            <div style="font-size: 0.85rem; margin-top: 4px;">Click "+ Add New Property" above to create a listing.</div>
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
      else if (avail.toLowerCase() === 'coming soon') availClass = 'badge-avail-coming';

      const purposeClass = (p.purpose && p.purpose.toLowerCase().includes('rent')) 
        ? 'badge-purpose-rent' 
        : 'badge-purpose-sale';

      const isSampleBadge = p.isSample 
        ? '<span style="font-size: 0.68rem; background: rgba(255,255,255,0.08); padding: 1px 6px; border-radius: 3px; color: var(--text-muted); margin-left: 6px;">Sample</span>' 
        : '<span style="font-size: 0.68rem; background: rgba(16, 185, 129, 0.2); padding: 1px 6px; border-radius: 3px; color: var(--accent-green); margin-left: 6px;">Live</span>';

      const photoUrl = p.mainImage || (p.images && p.images[0]) || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=400&q=80';

      const ownerDetailsHtml = (p.ownerName || p.ownerPhone || p.ownerEmail || p.ownerNotes) ? `
        <div style="font-size: 0.82rem; line-height: 1.35; color: #fff;">
          <strong>${p.ownerName || 'Confidential Owner'}</strong>
          ${p.ownerPhone ? `<div style="color: var(--gold-light); font-size: 0.78rem;"><a href="tel:${p.ownerPhone}" style="color: inherit; text-decoration: none;">${p.ownerPhone}</a></div>` : ''}
          ${p.ownerEmail ? `<div style="color: var(--text-muted); font-size: 0.74rem;">${p.ownerEmail}</div>` : ''}
          ${p.ownerNotes ? `<div style="color: #cbd5e1; font-style: italic; font-size: 0.72rem; margin-top: 3px; max-width: 170px;">"${p.ownerNotes}"</div>` : ''}
        </div>
      ` : `
        <span style="font-size: 0.75rem; color: var(--text-muted); font-style: italic;">Not added</span>
      `;

      return `
        <tr>
          <td>
            <div class="prop-thumb" style="width: 58px; height: 42px; border-radius: 4px; overflow: hidden; background: #000;">
              <img src="${photoUrl}" alt="${p.title}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.src='https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=400&q=80'" />
            </div>
          </td>
          <td>
            <div style="font-weight: 600; color: #fff; font-size: 0.95rem; display: flex; align-items: center;">
              ${p.title}
              ${isSampleBadge}
            </div>
            <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">
              ${p.location} &bull; <span style="font-family: monospace; color: var(--gold-light);">Ref: ${p.id}</span>
            </div>
          </td>
          <td>
            <span style="font-size: 0.85rem; color: var(--text-secondary);">${p.type}</span>
          </td>
          <td>
            <span class="badge ${purposeClass}">${p.purpose}</span>
          </td>
          <td>
            <strong style="color: var(--gold-primary); font-size: 0.95rem;">${p.priceDisplay}</strong>
          </td>
          <td>
            <span style="font-size: 0.85rem; color: var(--text-secondary);">${p.area} ${p.areaUnit}</span>
          </td>
          <td>
            <span class="badge ${availClass}">${avail}</span>
          </td>
          <td style="background: rgba(212, 175, 55, 0.03); border-left: 1px solid rgba(212, 175, 55, 0.15); border-right: 1px solid rgba(212, 175, 55, 0.15); padding: 8px 12px;">
            ${ownerDetailsHtml}
          </td>
          <td>
            <div class="action-btn-group" style="justify-content: flex-end;">
              <!-- View on public site -->
              <a href="property-details.html?id=${p.id}" target="_blank" class="action-btn" title="View Property Page">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>
              </a>

              <!-- Edit Listing -->
              <button class="action-btn edit-btn" data-id="${p.id}" title="Edit Listing Details">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
              </button>

              <!-- Delete Listing -->
              <button class="action-btn delete-btn" data-id="${p.id}" data-title="${encodeURIComponent(p.title)}" title="Delete Listing">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    // Attach row button events
    tableBody.querySelectorAll('.edit-btn').forEach(btn => {
      btn.addEventListener('click', () => openEditModal(btn.dataset.id));
    });

    tableBody.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        openDeleteModal(btn.dataset.id, decodeURIComponent(btn.dataset.title));
      });
    });
  }

  /* ==========================================================================
     IMAGE UPLOAD CONTROLS & PREVIEWS
     ========================================================================== */
  if (mainDropzone) {
    mainDropzone.addEventListener('click', () => mainFileInput.click());
  }

  if (mainFileInput) {
    mainFileInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const origText = mainDropzone.querySelector('div')?.textContent || '';
      if (mainDropzone.querySelector('div')) {
        mainDropzone.querySelector('div').textContent = 'Uploading to Supabase Storage...';
      }

      try {
        const uploadedUrl = await processImageUpload(file, 'properties/main');
        setMainImage(uploadedUrl);
        if (mainUrlInput) mainUrlInput.value = uploadedUrl.startsWith('data:') ? '' : uploadedUrl;
      } catch (err) {
        alert('Could not process main image file.');
      } finally {
        if (mainDropzone.querySelector('div')) {
          mainDropzone.querySelector('div').textContent = 'Click or Drag to Upload Main Photo';
        }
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

      const labelEl = addDropzone.querySelector('div');
      const origText = labelEl ? labelEl.textContent : '';
      if (labelEl) labelEl.textContent = `Uploading ${files.length} photo(s) to Supabase Storage...`;

      for (const file of files) {
        try {
          const uploadedUrl = await processImageUpload(file, 'properties/gallery');
          currentAdditionalImages.push(uploadedUrl);
        } catch (err) {
          console.warn('Skipped unreadable photo:', file.name);
        }
      }

      if (labelEl) labelEl.textContent = 'Click to Select Multiple Gallery Photos';
      renderAdditionalImagesPreview();
      addFileInput.value = '';
    });
  }

  function renderAdditionalImagesPreview() {
    if (!addPreviewStrip) return;
    addPreviewStrip.innerHTML = currentAdditionalImages.map((src, index) => `
      <div class="preview-thumb-wrap">
        <img src="${src}" alt="Gallery ${index + 1}" />
        <button type="button" class="preview-remove-btn" data-index="${index}" title="Remove photo">&times;</button>
      </div>
    `).join('');

    addPreviewStrip.querySelectorAll('.preview-remove-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.index, 10);
        currentAdditionalImages.splice(idx, 1);
        renderAdditionalImagesPreview();
      });
    });
  }

  /* ==========================================================================
     MODAL CONTROLS: ADD / EDIT
     ========================================================================== */
  function openAddModal() {
    propForm.reset();
    document.getElementById('propId').value = '';
    document.getElementById('modalTitle').textContent = 'Add New Property Listing';
    document.getElementById('propFeatured').checked = true;
    currentMainImage = '';
    currentAdditionalImages = [];
    if (mainPreviewWrap) mainPreviewWrap.style.display = 'none';
    if (mainPreviewImg) mainPreviewImg.src = '';
    if (mainUrlInput) mainUrlInput.value = '';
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
    document.getElementById('propPriceDisplay').value = prop.priceDisplay || '';
    document.getElementById('propLocation').value = prop.location || '';
    document.getElementById('propArea').value = prop.area || '';
    document.getElementById('propAreaUnit').value = prop.areaUnit || 'sq. ft.';
    document.getElementById('propAvailability').value = prop.availability || 'Available';
    document.getElementById('propBedrooms').value = prop.bedrooms !== null ? prop.bedrooms : '';
    document.getElementById('propBathrooms').value = prop.bathrooms !== null ? prop.bathrooms : '';
    document.getElementById('propDescription').value = prop.shortDescription || prop.description || '';
    document.getElementById('propFeatures').value = (prop.features || []).join(', ');
    document.getElementById('propWhatsapp').value = prop.whatsappNumber && !prop.whatsappNumber.includes('[YOUR') ? prop.whatsappNumber : '';
    document.getElementById('propFeatured').checked = Boolean(prop.featured);

    // Populate Confidential Owner Details
    document.getElementById('propOwnerName').value = prop.ownerName || '';
    document.getElementById('propOwnerPhone').value = prop.ownerPhone || '';
    document.getElementById('propOwnerEmail').value = prop.ownerEmail || '';
    document.getElementById('propOwnerNotes').value = prop.ownerNotes || '';

    // Set images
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

  // Handle Form Submit (CREATE / UPDATE)
  propForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const title = document.getElementById('propTitle').value.trim();
    const purpose = document.getElementById('propPurpose').value;
    const type = document.getElementById('propType').value;
    const price = Number(document.getElementById('propPrice').value);
    let priceDisplay = document.getElementById('propPriceDisplay').value.trim();
    const location = document.getElementById('propLocation').value.trim();
    const area = Number(document.getElementById('propArea').value);
    const areaUnit = document.getElementById('propAreaUnit').value;
    const availability = document.getElementById('propAvailability').value;
    const bedrooms = document.getElementById('propBedrooms').value ? Number(document.getElementById('propBedrooms').value) : null;
    const bathrooms = document.getElementById('propBathrooms').value ? Number(document.getElementById('propBathrooms').value) : null;
    const description = document.getElementById('propDescription').value.trim();
    const featuresRaw = document.getElementById('propFeatures').value;
    const whatsapp = document.getElementById('propWhatsapp').value.trim();
    const featured = document.getElementById('propFeatured').checked;
    const existingId = document.getElementById('propId').value;

    // Confidential Owner Details
    const ownerName = document.getElementById('propOwnerName').value.trim();
    const ownerPhone = document.getElementById('propOwnerPhone').value.trim();
    const ownerEmail = document.getElementById('propOwnerEmail').value.trim();
    const ownerNotes = document.getElementById('propOwnerNotes').value.trim();

    // Fallback display price
    if (!priceDisplay) {
      priceDisplay = purpose === 'For Rent' 
        ? `₹${price.toLocaleString('en-IN')} / month`
        : `₹${price.toLocaleString('en-IN')}`;
    }

    // Parse features
    const features = featuresRaw
      .split(',')
      .map(f => f.trim())
      .filter(f => f.length > 0);

    // Fallback main image
    const mainImg = currentMainImage || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80';
    const allImages = [mainImg, ...currentAdditionalImages];

    const propData = {
      id: existingId || ('stallion-' + Math.floor(100 + Math.random() * 900)),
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

    const saveBtn = document.getElementById('savePropertyBtn');
    const origBtnText = saveBtn ? saveBtn.innerHTML : 'Save Property Listing';
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = 'Saving to Supabase...';
    }

    try {
      await PropertyStorage.save(propData);
      closeModal();
      window.showToast(`Property "${title}" saved successfully to Supabase!`, 'success');
      renderTable();
    } catch (saveErr) {
      console.error('[Stallion] Save listing error:', saveErr);
      window.showToast('Error saving listing to Supabase: ' + (saveErr.message || saveErr), 'error');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = origBtnText;
      }
    }
  });

  /* ==========================================================================
     MODAL CONTROLS: DELETE
     ========================================================================== */
  function openDeleteModal(id, title) {
    pendingDeleteId = id;
    document.getElementById('deleteModalMsg').textContent = 
      `Are you sure you want to permanently delete "${title}" (Ref ID: ${id})? This will delete it permanently from Supabase and remove it from all public pages.`;
    deleteModal.classList.add('open');
  }

  function closeDeleteModal() {
    deleteModal.classList.remove('open');
    pendingDeleteId = null;
  }

  document.getElementById('confirmDeleteBtn')?.addEventListener('click', async () => {
    if (!pendingDeleteId) return;
    const idToDelete = pendingDeleteId;

    const delBtn = document.getElementById('confirmDeleteBtn');
    const origText = delBtn.innerHTML;
    delBtn.disabled = true;
    delBtn.innerHTML = 'Deleting...';

    try {
      await PropertyStorage.delete(idToDelete);
      closeDeleteModal();
      window.showToast('Listing removed from Supabase and website successfully.', 'success');
      renderTable();
    } catch (err) {
      console.error('[Stallion] Delete error:', err);
      window.showToast('Error deleting property from database: ' + (err.message || err), 'error');
    } finally {
      delBtn.disabled = false;
      delBtn.innerHTML = origText;
    }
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
     SUPABASE DATABASE SETUP & SETTINGS MODAL
     ========================================================================== */
  const sheetModal = document.getElementById('sheetConfigModal');
  const supabaseUrlInput = document.getElementById('supabaseUrlInput');
  const supabaseAnonKeyInput = document.getElementById('supabaseAnonKeyInput');
  const sheetStatusEl = document.getElementById('sheetConfigStatus');
  const liveSyncDot = document.getElementById('liveSyncStatusDot');
  const liveSyncText = document.getElementById('liveSyncStatusText');
  const configBtnText = document.getElementById('configSheetBtnText');
  const disconnectBtn = document.getElementById('disconnectSheetBtn');

  function updateDatabaseBannerStatus() {
    const isConfigured = PropertyStorage.isConfigured();
    if (isConfigured) {
      if (liveSyncDot) liveSyncDot.style.background = 'var(--accent-green)';
      if (liveSyncText) {
        liveSyncText.innerHTML = '<strong>Supabase Database:</strong> <span style="color: var(--accent-green);">&#10003; Connected &amp; Live</span>';
      }
      if (configBtnText) configBtnText.textContent = 'Database Settings';
      if (disconnectBtn) disconnectBtn.style.display = 'inline-block';
    } else {
      if (liveSyncDot) liveSyncDot.style.background = '#f59e0b';
      if (liveSyncText) {
        liveSyncText.innerHTML = '<strong>Supabase Database:</strong> <span style="color: #f59e0b;">Ready to Connect</span>';
      }
      if (configBtnText) configBtnText.textContent = 'Connect Database';
      if (disconnectBtn) disconnectBtn.style.display = 'none';
    }
  }

  function openSheetConfigModal() {
    if (!sheetModal) return;
    const { url, anonKey } = PropertyStorage.getSupabaseConfig();
    if (supabaseUrlInput) supabaseUrlInput.value = url;
    if (supabaseAnonKeyInput) supabaseAnonKeyInput.value = anonKey;

    if (sheetStatusEl) {
      sheetStatusEl.style.display = 'none';
      sheetStatusEl.textContent = '';
    }
    if (disconnectBtn) {
      disconnectBtn.style.display = PropertyStorage.isConfigured() ? 'inline-block' : 'none';
    }
    sheetModal.classList.add('open');
    if (supabaseUrlInput) setTimeout(() => supabaseUrlInput.focus(), 150);
  }

  function closeSheetConfigModal() {
    if (sheetModal) sheetModal.classList.remove('open');
  }

  function showSheetStatus(msg, statusType) {
    if (!sheetStatusEl) return;
    sheetStatusEl.style.display = 'block';
    sheetStatusEl.textContent = msg;
    if (statusType === true) {
      sheetStatusEl.style.background = 'rgba(16, 185, 129, 0.15)';
      sheetStatusEl.style.border = '1px solid var(--accent-green)';
      sheetStatusEl.style.color = 'var(--accent-green)';
    } else if (statusType === 'info') {
      sheetStatusEl.style.background = 'rgba(212, 175, 55, 0.15)';
      sheetStatusEl.style.border = '1px solid var(--gold-border)';
      sheetStatusEl.style.color = 'var(--gold-light)';
    } else {
      sheetStatusEl.style.background = 'rgba(239, 68, 68, 0.15)';
      sheetStatusEl.style.border = '1px solid var(--accent-red)';
      sheetStatusEl.style.color = 'var(--accent-red)';
    }
  }

  async function handleTestConnection() {
    const url = (supabaseUrlInput?.value || '').trim();
    const anonKey = (supabaseAnonKeyInput?.value || '').trim();

    if (!url || !anonKey) {
      showSheetStatus('Please enter both Supabase Project URL and Public Anon Key.', false);
      return;
    }

    showSheetStatus('Testing connection to Supabase...', 'info');
    const res = await PropertyStorage.testConnection(url, anonKey);
    if (res.success) {
      showSheetStatus('✓ ' + res.message, true);
    } else {
      showSheetStatus('Connection failed: ' + res.message, false);
    }
  }

  async function handleSaveSheetConfig() {
    const url = (supabaseUrlInput?.value || '').trim();
    const anonKey = (supabaseAnonKeyInput?.value || '').trim();

    if (!url || !anonKey) {
      PropertyStorage.setSupabaseConfig('', '');
      updateDatabaseBannerStatus();
      closeSheetConfigModal();
      window.showToast('Supabase configuration cleared.', 'info');
      return;
    }

    showSheetStatus('Verifying & connecting...', 'info');
    const res = await PropertyStorage.testConnection(url, anonKey);
    if (!res.success) {
      showSheetStatus('Could not verify credentials: ' + res.message, false);
      return;
    }

    await PropertyStorage.setSupabaseConfig(url, anonKey);
    updateDatabaseBannerStatus();
    showSheetStatus('✓ Connected! Supabase is now your active live database.', true);
    window.showToast('Supabase connected successfully!', 'success');
    renderTable();

    setTimeout(() => {
      closeSheetConfigModal();
    }, 1000);
  }

  function handleDisconnectSheet() {
    if (confirm('Clear Supabase configuration and disconnect?')) {
      PropertyStorage.setSupabaseConfig('', '');
      updateDatabaseBannerStatus();
      closeSheetConfigModal();
      window.showToast('Supabase disconnected.', 'info');
    }
  }

  document.getElementById('configSheetDbBtn')?.addEventListener('click', openSheetConfigModal);
  document.getElementById('closeSheetConfigModalBtn')?.addEventListener('click', closeSheetConfigModal);
  document.getElementById('testSheetConnBtn')?.addEventListener('click', handleTestConnection);
  document.getElementById('saveSheetConfigBtn')?.addEventListener('click', handleSaveSheetConfig);
  document.getElementById('disconnectSheetBtn')?.addEventListener('click', handleDisconnectSheet);

  // Single "Save Changes" Button
  document.getElementById('saveChangesBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('saveChangesBtn');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" style="animation: spin 1s linear infinite;"><path d="M12 4V2C6.48 2 2 6.48 2 12h2c0-4.41 3.59-8 8-8z"/></svg>
      Saving Changes...
    `;

    try {
      PropertyStorage.syncRepository();
      const res = await PropertyStorage.fetchLiveProperties();
      renderTable();
      window.showToast('✓ All changes saved and live on the website!', 'success');
    } catch (err) {
      window.showToast('Notice: Changes saved locally. ' + (err.message || ''), 'info');
    } finally {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  });

  // Initialize banner status
  updateDatabaseBannerStatus();

  // Share Website Link (permanent URL)
  document.getElementById('shareWebsiteLinkBtn')?.addEventListener('click', () => {
    const isLive = typeof window !== 'undefined' && window.location.hostname.includes('github.io');
    const catalogUrl = isLive 
      ? 'https://mahendraamrute9-wq.github.io/Stallion-realities-/'
      : window.location.origin + window.location.pathname.replace('admin.html', 'index.html');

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

  document.getElementById('logoutBtn')?.addEventListener('click', () => AuthManager.logout());

  document.getElementById('exportDataBtn')?.addEventListener('click', () => {
    PropertyStorage.exportDataFile();
    window.showToast('Downloaded updated properties-data.js backup!', 'success');
  });

  document.getElementById('resetDemoBtn')?.addEventListener('click', () => {
    if (confirm('Reset to original sample listings? Any custom properties added locally will be replaced by the original demo items.')) {
      PropertyStorage.resetToDefaults();
      renderTable();
      window.showToast('Restored default demo listings.', 'success');
    }
  });

  // Search & Filters live reactivity
  if (searchInput) searchInput.addEventListener('input', renderTable);
  if (statusFilter) statusFilter.addEventListener('change', renderTable);
  if (purposeFilter) purposeFilter.addEventListener('change', renderTable);

  // Close modals on escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      closeDeleteModal();
      closePasswordModal();
      closeSheetConfigModal();
    }
  });

  // Listen for storage updates
  window.addEventListener('properties-updated', () => {
    renderTable();
  });

  // Initial table render
  renderTable();
});
