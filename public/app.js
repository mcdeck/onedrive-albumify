/* ==========================================
   OneDrive Albumify - Frontend Logic
   ========================================== */

// App State
const state = {
  user: null,
  currentFolder: { id: 'photos', name: 'Pictures' },
  breadcrumbs: [{ id: 'photos', name: 'Pictures' }],
  activeTab: 'browse-section', // browse-section, albums-section, album-details-section
  isConfigured: false
};

// UI Elements
const els = {
  loader: document.getElementById('app-loader'),
  setupScreen: document.getElementById('setup-screen'),
  loginScreen: document.getElementById('login-screen'),
  appLayout: document.getElementById('app-layout'),
  
  // Forms & Settings
  configForm: document.getElementById('config-form'),
  clientIdInput: document.getElementById('client-id'),
  clientSecretInput: document.getElementById('client-secret'),
  redirectUriInput: document.getElementById('redirect-uri'),
  toggleSecretBtn: document.getElementById('toggle-secret'),
  btnReconfigure: document.getElementById('btn-reconfigure'),
  btnSettings: document.getElementById('btn-settings'),
  
  // User info
  userName: document.getElementById('user-name'),
  userEmail: document.getElementById('user-email'),
  userAvatar: document.getElementById('user-avatar'),
  
  // Navigation
  navBrowse: document.getElementById('nav-browse'),
  navAlbums: document.getElementById('nav-albums'),
  btnRefresh: document.getElementById('btn-refresh'),
  
  // Browse Tab
  breadcrumbsList: document.getElementById('breadcrumbs-list'),
  folderActionBar: document.getElementById('folder-action-bar'),
  currentFolderTitle: document.getElementById('current-folder-title'),
  currentFolderStats: document.getElementById('current-folder-stats'),
  btnConvertAlbum: document.getElementById('btn-convert-album'),
  filesGrid: document.getElementById('files-grid'),
  browseEmptyState: document.getElementById('browse-empty-state'),
  
  // Albums Tab
  albumsGrid: document.getElementById('albums-grid'),
  albumsEmptyState: document.getElementById('albums-empty-state'),
  
  // Album Details Tab
  albumDetailsSection: document.getElementById('album-details-section'),
  btnBackToAlbums: document.getElementById('btn-back-to-albums'),
  viewAlbumTitle: document.getElementById('view-album-title'),
  viewAlbumStats: document.getElementById('view-album-stats'),
  btnOpenOneDrive: document.getElementById('btn-open-onedrive'),
  albumItemsGrid: document.getElementById('album-items-grid'),
  
  // Modal
  albumModal: document.getElementById('album-modal'),
  createAlbumForm: document.getElementById('create-album-form'),
  albumNameInput: document.getElementById('album-name'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  btnCancelModal: document.getElementById('btn-cancel-modal'),
  btnSubmitAlbum: document.getElementById('btn-submit-album'),
  btnSubmitAlbumText: document.querySelector('#btn-submit-album .btn-text'),
  btnSubmitAlbumSpinner: document.querySelector('#btn-submit-album .btn-spinner'),
  
  // Lightbox
  lightbox: document.getElementById('lightbox'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxTitle: document.getElementById('lightbox-title'),
  lightboxClose: document.getElementById('lightbox-close'),
  
  // Toast
  toastContainer: document.getElementById('toast-container')
};

// ==========================================
// Initialization & Authentication Checking
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  await checkAppState();
});

async function checkAppState() {
  showLoader(true);
  try {
    // 1. Check if application API credentials are configured
    const configRes = await fetch('/api/config/status');
    const configData = await configRes.json();
    state.isConfigured = configData.configured;
    
    if (configData.clientId) {
      els.clientIdInput.value = configData.clientId;
    }
    if (configData.redirectUri) {
      els.redirectUriInput.value = configData.redirectUri;
    }

    if (!state.isConfigured) {
      // Show setup screen
      showScreen('setup');
      showLoader(false);
      return;
    }

    // 2. Check if logged in
    const userRes = await fetch('/api/user');
    const userData = await userRes.json();
    
    if (userData.authenticated) {
      state.user = userData.user;
      setupUserProfile();
      showScreen('app');
      // Load initial folder
      await loadFolder(state.currentFolder.id);
    } else {
      showScreen('login');
    }
  } catch (err) {
    console.error('App init error:', err);
    showToast('Failed to connect to backend server. Try reloading.', 'error');
  } finally {
    showLoader(false);
  }
}

// Set up user header UI
function setupUserProfile() {
  if (!state.user) return;
  els.userName.textContent = state.user.displayName;
  els.userEmail.textContent = state.user.mail;
  
  // Create initials for avatar
  const initials = state.user.displayName
    .split(' ')
    .map(n => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();
  els.userAvatar.innerHTML = `<span>${initials}</span>`;
}

// Handle switching screens (setup, login, app)
function showScreen(screen) {
  els.setupScreen.classList.add('hidden');
  els.loginScreen.classList.add('hidden');
  els.appLayout.classList.add('hidden');
  
  if (screen === 'setup') {
    els.setupScreen.classList.remove('hidden');
  } else if (screen === 'login') {
    els.loginScreen.classList.remove('hidden');
  } else if (screen === 'app') {
    els.appLayout.classList.remove('hidden');
  }
}

function showLoader(show, text = 'Loading OneDrive Albumify...') {
  document.querySelector('.loader-text').textContent = text;
  if (show) {
    els.loader.classList.remove('hidden');
    els.loader.style.opacity = 1;
  } else {
    els.loader.style.opacity = 0;
    setTimeout(() => els.loader.classList.add('hidden'), 300);
  }
}

// ==========================================
// Tab & Section Management
// ==========================================

function switchTab(tabId) {
  state.activeTab = tabId;
  
  // Update sidebar buttons active state
  els.navBrowse.classList.toggle('active', tabId === 'browse-section');
  els.navAlbums.classList.toggle('active', tabId === 'albums-section');
  
  // Hide all sections
  document.querySelectorAll('.tab-content').forEach(section => {
    section.classList.add('hidden');
  });
  
  // Show target section
  const targetEl = document.getElementById(tabId);
  if (targetEl) {
    targetEl.classList.remove('hidden');
  }
  
  // Update header text based on active tab
  if (tabId === 'browse-section') {
    document.getElementById('section-title').textContent = 'Browse Pictures';
    document.getElementById('section-subtitle').textContent = 'Navigate through your Pictures folder to create albums.';
    els.btnRefresh.style.display = 'inline-flex';
  } else if (tabId === 'albums-section') {
    document.getElementById('section-title').textContent = 'My Albums';
    document.getElementById('section-subtitle').textContent = 'Browse photo albums created in your OneDrive.';
    els.btnRefresh.style.display = 'inline-flex';
    loadAlbums();
  } else if (tabId === 'album-details-section') {
    document.getElementById('section-title').textContent = 'Album Details';
    document.getElementById('section-subtitle').textContent = 'Viewing items inside the selected album.';
    els.btnRefresh.style.display = 'none';
  }
}

// ==========================================
// Browse Files & Folders
// ==========================================

async function loadFolder(folderId) {
  showGridSkeleton(els.filesGrid, 8);
  els.folderActionBar.classList.add('hidden');
  els.browseEmptyState.classList.add('hidden');
  
  try {
    const res = await fetch(`/api/photos/browse?folderId=${folderId}`);
    if (res.status === 401) {
      showToast('Session expired. Redirecting to connect screen...', 'error');
      setTimeout(() => window.location.reload(), 2000);
      return;
    }
    
    const data = await res.json();
    if (data.error) {
      showToast(data.error, 'error');
      els.filesGrid.innerHTML = '';
      return;
    }

    state.currentFolder = data.folder;
    updateBreadcrumbs();
    
    // Show Action Bar if inside a subfolder of Pictures (allowing album conversion)
    // We only enable album conversion for subfolders (i.e. not the main 'photos' folder itself)
    if (state.currentFolder.id !== 'photos') {
      els.folderActionBar.classList.remove('hidden');
      els.currentFolderTitle.textContent = state.currentFolder.name;
      
      const imageCount = data.items.filter(item => item.photo || item.image || (item.file && item.file.mimeType.startsWith('image/'))).length;
      els.currentFolderStats.textContent = `${imageCount} images found in this folder`;
      
      // Save current name to album name input default value
      els.albumNameInput.value = state.currentFolder.name;
    }

    renderItems(data.items);
  } catch (err) {
    console.error('Error loading folder:', err);
    showToast('Failed to fetch pictures. Try again.', 'error');
    els.filesGrid.innerHTML = '';
  }
}

function renderItems(items) {
  els.filesGrid.innerHTML = '';
  
  if (!items || items.length === 0) {
    els.browseEmptyState.classList.remove('hidden');
    return;
  }

  // Sort: Folders first, then files
  items.sort((a, b) => {
    if (a.folder && !b.folder) return -1;
    if (!a.folder && b.folder) return 1;
    return a.name.localeCompare(b.name);
  });

  items.forEach(item => {
    const card = document.createElement('div');
    card.className = 'item-card';
    
    let previewHtml = '';
    
    if (item.folder) {
      // Folder Preview
      previewHtml = `
        <div class="item-card-preview">
          <div class="item-icon-container folder-icon-color">
            <i class="fa-solid fa-folder-open"></i>
          </div>
        </div>
      `;
      card.addEventListener('click', () => {
        // Add to breadcrumbs path
        state.breadcrumbs.push({ id: item.id, name: item.name });
        loadFolder(item.id);
      });
    } else {
      // File Preview (Images)
      const isImage = item.photo || item.image || (item.file && item.file.mimeType.startsWith('image/'));
      if (isImage) {
        if (item.thumbnail) {
          previewHtml = `
            <div class="item-card-preview">
              <img src="${item.thumbnail}" alt="${item.name}" loading="lazy">
            </div>
          `;
        } else {
          previewHtml = `
            <div class="item-card-preview">
              <div class="item-icon-container text-accent">
                <i class="fa-regular fa-image"></i>
              </div>
            </div>
          `;
        }
        
        card.addEventListener('click', () => {
          // Open Lightbox
          openLightbox(item.downloadUrl || item.thumbnail || '/img/placeholder.png', item.name);
        });
      } else {
        // Non-image file
        previewHtml = `
          <div class="item-card-preview">
            <div class="item-icon-container file-icon-color">
              <i class="fa-regular fa-file"></i>
            </div>
          </div>
        `;
      }
    }

    const sizeFormatted = formatBytes(item.size);
    const metaHtml = item.folder 
      ? `<span>${item.folder.childCount} items</span>`
      : `<span>${sizeFormatted}</span>`;

    card.innerHTML = `
      ${previewHtml}
      <div class="item-card-details">
        <h3 class="item-name" title="${item.name}">${item.name}</h3>
        <div class="item-meta">
          ${metaHtml}
          <span>${item.folder ? 'Folder' : 'Photo'}</span>
        </div>
      </div>
    `;
    
    els.filesGrid.appendChild(card);
  });
}

// Breadcrumb logic
function updateBreadcrumbs() {
  els.breadcrumbsList.innerHTML = '';
  
  state.breadcrumbs.forEach((crumb, index) => {
    const li = document.createElement('li');
    const isLast = index === state.breadcrumbs.length - 1;
    
    if (isLast) {
      li.innerHTML = `<span class="breadcrumb-item active">${crumb.name}</span>`;
    } else {
      const a = document.createElement('span');
      a.className = 'breadcrumb-item';
      a.innerHTML = crumb.id === 'photos' ? `<i class="fa-solid fa-house"></i> ${crumb.name}` : crumb.name;
      a.addEventListener('click', () => {
        // Slice the breadcrumbs path back to this index
        state.breadcrumbs = state.breadcrumbs.slice(0, index + 1);
        loadFolder(crumb.id);
      });
      li.appendChild(a);
    }
    
    els.breadcrumbsList.appendChild(li);
  });
}

// ==========================================
// Album Creation (Folder to Album conversion)
// ==========================================

function openAlbumModal() {
  state.isCreatingAlbum = false;
  state.conflictAlbum = null;
  
  // Show input form and description
  els.createAlbumForm.classList.remove('hidden');
  document.getElementById('album-modal-desc').classList.remove('hidden');
  els.btnCloseModal.classList.remove('hidden');
  
  // Hide progress UI & conflict UI
  document.getElementById('album-progress-container').classList.add('hidden');
  document.getElementById('album-conflict-container').classList.add('hidden');
  document.getElementById('progress-finished-actions').classList.add('hidden');
  
  // Reset progress bar elements
  document.getElementById('progress-bar-fill').style.width = '0%';
  document.getElementById('progress-percent-label').textContent = '0%';
  document.getElementById('progress-status-label').textContent = 'Initializing...';
  document.getElementById('progress-current-item').textContent = 'Preparing files...';
  document.getElementById('progress-log-window').innerHTML = '';
  document.getElementById('log-details-accordion').removeAttribute('open'); // Collapsed by default
  
  els.albumModal.classList.remove('hidden');
  els.albumNameInput.focus();
}

function closeAlbumModal() {
  if (state.isCreatingAlbum) return;
  els.albumModal.classList.add('hidden');
}

async function handleCreateAlbum(e) {
  e.preventDefault();
  
  const albumName = els.albumNameInput.value.trim();
  if (!albumName) return;

  state.isCreatingAlbum = true;
  
  // Hide input form & modal description, show progress container
  els.createAlbumForm.classList.add('hidden');
  document.getElementById('album-modal-desc').classList.add('hidden');
  els.btnCloseModal.classList.add('hidden'); // Hide top-right 'x' close button
  document.getElementById('album-progress-container').classList.remove('hidden');
  
  // Helper to add lines to the modal's log console
  const log = (text, type = 'info') => {
    const logWindow = document.getElementById('progress-log-window');
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];
    
    const line = document.createElement('div');
    line.className = 'log-line';
    
    let statusSpan = '';
    if (type === 'success') {
      statusSpan = '<span class="log-success">SUCCESS</span>';
    } else if (type === 'error') {
      statusSpan = '<span class="log-error">FAILED</span>';
    }
    
    line.innerHTML = `
      <span class="log-time">[${timeStr}]</span>
      <span class="log-text">${text}</span>
      ${statusSpan}
    `;
    logWindow.appendChild(line);
    logWindow.scrollTop = logWindow.scrollHeight;
  };

  // Helper to update progress bar
  const updateProgress = (current, total, detail) => {
    const percent = Math.round((current / total) * 100);
    document.getElementById('progress-status-label').textContent = `Adding items (${current}/${total})...`;
    document.getElementById('progress-percent-label').textContent = `${percent}%`;
    document.getElementById('progress-bar-fill').style.width = `${percent}%`;
    document.getElementById('progress-current-item').textContent = `Processing: ${detail}`;
  };

  log(`Initializing creation for album "${albumName}"...`);
  log(`Requesting OneDrive to create bundle...`);
  
  let album = null;
  let items = [];
  
  try {
    const res = await fetch('/api/albums/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        folderId: state.currentFolder.id,
        albumName: albumName
      })
    });

    const data = await res.json();
    
    // Check if album name already exists (Conflict 409)
    if (res.status === 409 && data.code === 'albumSameNameExists') {
      console.log('Conflict: Album already exists. Redirecting user to conflict resolution pane.');
      state.isCreatingAlbum = false;
      state.conflictAlbum = data.existingAlbum;
      
      // Hide progress pane and show conflict pane
      document.getElementById('album-progress-container').classList.add('hidden');
      document.getElementById('album-conflict-container').classList.remove('hidden');
      els.btnCloseModal.classList.remove('hidden');
      
      document.getElementById('conflict-msg-text').textContent = `An album named "${albumName}" already exists on your OneDrive. Do you want to add this folder's photos to it, or choose another name?`;
      return;
    }

    if (data.error) {
      log(`Failed to create album bundle: ${data.details || data.error}`, 'error');
      showToast(data.error, 'error');
      
      state.isCreatingAlbum = false;
      els.btnCloseModal.classList.remove('hidden');
      document.getElementById('progress-finished-actions').classList.remove('hidden');
      return;
    }

    album = data.album;
    items = data.items;
    
    log(`Album bundle created successfully in OneDrive. ID: ${album.id}`, 'success');
    log(`Found ${items.length} image files to sync into the album.`);
    
    // The first item (items[0]) is added as part of the bundle creation payload
    log(`[1/${items.length}] Initial item "${items[0].name}" added to album on creation.`, 'success');
    updateProgress(1, items.length, items[0].name);
    
    // Sequentially process the remaining items
    if (items.length > 1) {
      log(`Processing remaining ${items.length - 1} items sequentially...`);
      for (let i = 1; i < items.length; i++) {
        const item = items[i];
        log(`[${i + 1}/${items.length}] Syncing "${item.name}"...`);
        updateProgress(i, items.length, item.name);
        
        try {
          const addRes = await fetch(`/api/albums/${album.id}/items`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ itemId: item.id })
          });
          
          const addData = await addRes.json();
          if (addData.error) {
            log(`[${i + 1}/${items.length}] Failed to sync "${item.name}": ${addData.details || addData.error}`, 'error');
          } else {
            log(`[${i + 1}/${items.length}] Successfully added "${item.name}".`, 'success');
          }
        } catch (addErr) {
          log(`[${i + 1}/${items.length}] Network error syncing "${item.name}": ${addErr.message}`, 'error');
        }
        
        updateProgress(i + 1, items.length, item.name);
      }
    }
    
    log(`All operations completed. Album "${album.name}" sync successful!`, 'success');
    showToast(`Album "${album.name}" created successfully with ${items.length} items!`, 'success');
    
  } catch (err) {
    console.error('Error during album conversion:', err);
    log(`Fatal conversion error: ${err.message}`, 'error');
    showToast('Failed to convert folder to album.', 'error');
  } finally {
    state.isCreatingAlbum = false;
    els.btnCloseModal.classList.remove('hidden');
    document.getElementById('progress-finished-actions').classList.remove('hidden');
  }
}

// Merge photos into an existing album bundle
async function startAlbumMerge(albumId, albumName) {
  state.isCreatingAlbum = true;
  
  const log = (text, type = 'info') => {
    const logWindow = document.getElementById('progress-log-window');
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];
    
    const line = document.createElement('div');
    line.className = 'log-line';
    
    let statusSpan = '';
    if (type === 'success') {
      statusSpan = '<span class="log-success">SUCCESS</span>';
    } else if (type === 'error') {
      statusSpan = '<span class="log-error">FAILED</span>';
    }
    
    line.innerHTML = `
      <span class="log-time">[${timeStr}]</span>
      <span class="log-text">${text}</span>
      ${statusSpan}
    `;
    logWindow.appendChild(line);
    logWindow.scrollTop = logWindow.scrollHeight;
  };

  const updateProgress = (current, total, detail) => {
    const percent = Math.round((current / total) * 100);
    document.getElementById('progress-status-label').textContent = `Adding items (${current}/${total})...`;
    document.getElementById('progress-percent-label').textContent = `${percent}%`;
    document.getElementById('progress-bar-fill').style.width = `${percent}%`;
    document.getElementById('progress-current-item').textContent = `Processing: ${detail}`;
  };

  log(`Connecting to existing album "${albumName}"...`);
  log(`Fetching list of images in current folder...`);
  
  try {
    const res = await fetch(`/api/photos/browse?folderId=${state.currentFolder.id}`);
    const data = await res.json();
    
    if (data.error) {
      log(`Failed to fetch folder items: ${data.details || data.error}`, 'error');
      showToast(data.error, 'error');
      return;
    }
    
    const imageItems = data.items.filter(item => item.photo || item.image || (item.file && item.file.mimeType.startsWith('image/')));
    
    if (imageItems.length === 0) {
      log(`No images found to add.`, 'error');
      showToast('No images found in this folder to add.', 'error');
      return;
    }
    
    log(`Found ${imageItems.length} photos to add to existing album.`);
    
    // In a merge, we add ALL items since none were added during initial payload
    for (let i = 0; i < imageItems.length; i++) {
      const item = imageItems[i];
      log(`[${i + 1}/${imageItems.length}] Syncing "${item.name}"...`);
      updateProgress(i, imageItems.length, item.name);
      
      try {
        const addRes = await fetch(`/api/albums/${albumId}/items`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ itemId: item.id })
        });
        
        const addData = await addRes.json();
        if (addData.error) {
          log(`[${i + 1}/${imageItems.length}] Failed to sync "${item.name}": ${addData.details || addData.error}`, 'error');
        } else {
          log(`[${i + 1}/${imageItems.length}] Successfully added "${item.name}".`, 'success');
        }
      } catch (addErr) {
        log(`[${i + 1}/${imageItems.length}] Network error syncing "${item.name}": ${addErr.message}`, 'error');
      }
      
      updateProgress(i + 1, imageItems.length, item.name);
    }
    
    log(`All operations completed. Merge into "${albumName}" successful!`, 'success');
    showToast(`Photos added successfully to album "${albumName}"!`, 'success');
    
  } catch (err) {
    console.error('Error merging into album:', err);
    log(`Fatal merge error: ${err.message}`, 'error');
    showToast('Failed to add photos to existing album.', 'error');
  } finally {
    state.isCreatingAlbum = false;
    els.btnCloseModal.classList.remove('hidden');
    document.getElementById('progress-finished-actions').classList.remove('hidden');
  }
}

// ==========================================
// Browse Existing Albums
// ==========================================

async function loadAlbums() {
  showGridSkeleton(els.albumsGrid, 4);
  els.albumsEmptyState.classList.add('hidden');
  
  try {
    const res = await fetch('/api/albums');
    const data = await res.json();
    
    if (data.error) {
      showToast(data.error, 'error');
      els.albumsGrid.innerHTML = '';
      return;
    }

    renderAlbums(data.albums);
  } catch (err) {
    console.error('Error fetching albums:', err);
    showToast('Failed to retrieve albums. Try again.', 'error');
    els.albumsGrid.innerHTML = '';
  }
}

function renderAlbums(albums) {
  els.albumsGrid.innerHTML = '';
  
  if (!albums || albums.length === 0) {
    els.albumsEmptyState.classList.remove('hidden');
    return;
  }

  albums.forEach(album => {
    const card = document.createElement('div');
    card.className = 'album-card';
    
    // We can display a list of image previews or a generic album logo
    card.innerHTML = `
      <div class="album-card-preview">
        <div class="album-icon-container">
          <i class="fa-solid fa-images"></i>
        </div>
      </div>
      <div class="album-card-details">
        <h3 class="album-name" title="${album.name}">${album.name}</h3>
        <div class="album-meta">
          <span>${album.childCount} photos</span>
          <span class="album-badge">Album</span>
        </div>
      </div>
    `;

    card.addEventListener('click', () => {
      viewAlbumDetails(album);
    });

    els.albumsGrid.appendChild(card);
  });
}

// ==========================================
// View Album Details
// ==========================================

async function viewAlbumDetails(album) {
  switchTab('album-details-section');
  els.viewAlbumTitle.textContent = album.name;
  els.viewAlbumStats.textContent = `${album.childCount} items`;
  els.btnOpenOneDrive.href = album.webUrl;
  
  showGridSkeleton(els.albumItemsGrid, 8);
  
  try {
    const res = await fetch(`/api/albums/${album.id}/items`);
    const data = await res.json();
    
    if (data.error) {
      showToast(data.error, 'error');
      els.albumItemsGrid.innerHTML = '';
      return;
    }
    
    renderAlbumItems(data.items);
  } catch (err) {
    console.error('Error loading album items:', err);
    showToast('Failed to load photos inside album.', 'error');
    els.albumItemsGrid.innerHTML = '';
  }
}

function renderAlbumItems(items) {
  els.albumItemsGrid.innerHTML = '';
  
  if (!items || items.length === 0) {
    els.albumItemsGrid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-muted);">
        <i class="fa-regular fa-image" style="font-size: 2.5rem; margin-bottom: 12px; opacity: 0.5;"></i>
        <p>No photos found inside this album bundle.</p>
      </div>
    `;
    return;
  }

  items.forEach(item => {
    const card = document.createElement('div');
    card.className = 'item-card';
    
    let previewHtml = '';
    if (item.thumbnail) {
      previewHtml = `<img src="${item.thumbnail}" alt="${item.name}" loading="lazy">`;
    } else {
      previewHtml = `<i class="fa-regular fa-image text-accent" style="font-size: 2.5rem;"></i>`;
    }

    card.innerHTML = `
      <div class="item-card-preview">
        ${previewHtml}
      </div>
      <div class="item-card-details">
        <h3 class="item-name" title="${item.name}">${item.name}</h3>
        <div class="item-meta">
          <span>${formatBytes(item.size)}</span>
          <span>Photo</span>
        </div>
      </div>
    `;

    card.addEventListener('click', () => {
      openLightbox(item.downloadUrl || item.thumbnail || '/img/placeholder.png', item.name);
    });

    els.albumItemsGrid.appendChild(card);
  });
}

// ==========================================
// Setup & Config Form Submission
// ==========================================

async function handleSaveConfig(e) {
  e.preventDefault();
  
  const clientId = els.clientIdInput.value.trim();
  const clientSecret = els.clientSecretInput.value.trim();
  const redirectUri = els.redirectUriInput.value.trim();
  
  if (!clientId || !clientSecret || !redirectUri) {
    showToast('Please fill out all configuration fields.', 'error');
    return;
  }

  showLoader(true, 'Saving configuration...');

  try {
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ clientId, clientSecret, redirectUri })
    });
    
    const data = await res.json();
    if (data.success) {
      showToast('App configured successfully!', 'success');
      state.isConfigured = true;
      // Show login screen
      showScreen('login');
    } else {
      const details = data.details ? `: ${data.details}` : '';
      showToast(`${data.error || 'Failed to save configuration'}${details}`, 'error');
    }
  } catch (err) {
    console.error('Config save error:', err);
    showToast('Failed to communicate with configuration service.', 'error');
  } finally {
    showLoader(false);
  }
}

// ==========================================
// Event Listeners Setups
// ==========================================

function setupEventListeners() {
  // Navigation
  els.navBrowse.addEventListener('click', () => switchTab('browse-section'));
  els.navAlbums.addEventListener('click', () => switchTab('albums-section'));
  
  els.btnRefresh.addEventListener('click', () => {
    if (state.activeTab === 'browse-section') {
      loadFolder(state.currentFolder.id);
    } else if (state.activeTab === 'albums-section') {
      loadAlbums();
    }
  });

  // Config UI interactions
  els.configForm.addEventListener('submit', handleSaveConfig);
  
  els.toggleSecretBtn.addEventListener('click', () => {
    const isPw = els.clientSecretInput.type === 'password';
    els.clientSecretInput.type = isPw ? 'text' : 'password';
    els.toggleSecretBtn.querySelector('i').className = isPw ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
  });

  els.btnReconfigure.addEventListener('click', () => showScreen('setup'));
  els.btnSettings.addEventListener('click', () => showScreen('setup'));

  // Album creation modal triggers
  els.btnConvertAlbum.addEventListener('click', openAlbumModal);
  els.btnCloseModal.addEventListener('click', closeAlbumModal);
  els.btnCancelModal.addEventListener('click', closeAlbumModal);
  els.albumModal.addEventListener('click', (e) => {
    if (e.target === els.albumModal) closeAlbumModal();
  });
  
  els.createAlbumForm.addEventListener('submit', handleCreateAlbum);
  
  // Done button inside progress view
  document.getElementById('btn-progress-done').addEventListener('click', () => {
    closeAlbumModal();
    switchTab('albums-section');
  });
  
  // Conflict resolution triggers
  document.getElementById('btn-conflict-rename').addEventListener('click', () => {
    document.getElementById('album-conflict-container').classList.add('hidden');
    els.createAlbumForm.classList.remove('hidden');
    document.getElementById('album-modal-desc').classList.remove('hidden');
    els.btnCloseModal.classList.remove('hidden');
    els.albumNameInput.focus();
  });
  
  document.getElementById('btn-conflict-merge').addEventListener('click', () => {
    if (!state.conflictAlbum) return;
    
    document.getElementById('album-conflict-container').classList.add('hidden');
    document.getElementById('album-progress-container').classList.remove('hidden');
    els.btnCloseModal.classList.add('hidden'); // Hide close button during merge loop
    
    startAlbumMerge(state.conflictAlbum.id, state.conflictAlbum.name);
  });
  
  // Album Details triggers
  els.btnBackToAlbums.addEventListener('click', () => switchTab('albums-section'));

  // Lightbox overlay close trigger
  els.lightboxClose.addEventListener('click', closeLightbox);
  els.lightbox.addEventListener('click', (e) => {
    if (e.target === els.lightbox) closeLightbox();
  });
}

// ==========================================
// Helper functions
// ==========================================

// Format byte size to readable text
function formatBytes(bytes, decimals = 2) {
  if (!bytes) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// Load skeleton grid loaders while fetching API
function showGridSkeleton(gridElement, cardCount = 8) {
  gridElement.innerHTML = '';
  for (let i = 0; i < cardCount; i++) {
    const skel = document.createElement('div');
    skel.className = 'item-card';
    skel.style.pointerEvents = 'none';
    skel.innerHTML = `
      <div class="item-card-preview" style="background: rgba(255,255,255,0.02); animation: skel-pulse 1.5s infinite ease-in-out;"></div>
      <div class="item-card-details" style="background: transparent;">
        <div style="height: 14px; width: 70%; background: rgba(255,255,255,0.04); border-radius: 4px; margin-bottom: 8px; animation: skel-pulse 1.5s infinite ease-in-out 0.2s;"></div>
        <div style="height: 10px; width: 40%; background: rgba(255,255,255,0.02); border-radius: 4px; animation: skel-pulse 1.5s infinite ease-in-out 0.4s;"></div>
      </div>
    `;
    gridElement.appendChild(skel);
  }
}

// Add animation stylesheet rule for skeleton pulse dynamically if not in css
if (!document.querySelector('#skeleton-anim-style')) {
  const style = document.createElement('style');
  style.id = 'skeleton-anim-style';
  style.innerHTML = `
    @keyframes skel-pulse {
      0%, 100% { opacity: 0.4; }
      50% { opacity: 0.9; }
    }
  `;
  document.head.appendChild(style);
}

// Toast System
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  let iconClass = 'fa-circle-info';
  if (type === 'success') iconClass = 'fa-circle-check';
  if (type === 'error') iconClass = 'fa-circle-exclamation';

  toast.innerHTML = `
    <i class="fa-solid ${iconClass}"></i>
    <span class="toast-text">${message}</span>
  `;
  
  els.toastContainer.appendChild(toast);
  
  // Animate slide out and remove
  setTimeout(() => {
    toast.style.transform = 'translateX(100px)';
    toast.style.opacity = '0';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// Lightbox overlay triggers
function openLightbox(src, title) {
  els.lightboxImg.src = src;
  els.lightboxTitle.textContent = title;
  els.lightbox.classList.remove('hidden');
}

function closeLightbox() {
  els.lightbox.classList.add('hidden');
  els.lightboxImg.src = '';
}
