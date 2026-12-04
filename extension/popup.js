const DEFAULT_BASE_URL = 'http://localhost:5173';

const el = {
  settingsBtn: document.getElementById('toggle-settings-btn'),
  settingsBox: document.getElementById('settings-box'),
  serverUrlInput: document.getElementById('server-url-input'),
  saveServerBtn: document.getElementById('save-server-btn'),
  banner: document.getElementById('status-banner'),
  loginForm: document.getElementById('login-form'),
  loginEmail: document.getElementById('login-email'),
  loginPassword: document.getElementById('login-password'),
  saveForm: document.getElementById('save-form'),
  previewImg: document.getElementById('preview-img'),
  previewEmpty: document.getElementById('preview-empty'),
  videoUrl: document.getElementById('video-url'),
  videoTitle: document.getElementById('video-title'),
  videoThumb: document.getElementById('video-thumb'),
  videoCollection: document.getElementById('video-collection'),
  videoTags: document.getElementById('video-tags'),
  saveBtn: document.getElementById('save-btn'),
};

let baseUrl = DEFAULT_BASE_URL;
let pageMetadata = null;

function showBanner(message, type = 'error') {
  el.banner.textContent = message;
  el.banner.className = `alert ${type === 'success' ? 'alert-success' : 'alert-error'}`;
}

function clearBanner() {
  el.banner.className = 'alert hidden';
  el.banner.textContent = '';
}

function updatePreviewImage(src) {
  if (src) {
    el.previewImg.src = src;
    el.previewImg.classList.remove('hidden');
    el.previewEmpty.classList.add('hidden');
  } else {
    el.previewImg.src = '';
    el.previewImg.classList.add('hidden');
    el.previewEmpty.classList.remove('hidden');
  }
}

async function apiFetch(path, options = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    ...options,
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(payload?.error?.message || `Request failed (${response.status})`);
    err.status = response.status;
    throw err;
  }
  return payload;
}

/**
 * Runs inside the active browser tab the user is already viewing
 * to extract OpenGraph / video poster / document title metadata safely.
 */
function scrapeActiveTabMetadata() {
  const getMeta = (selector) =>
    document.querySelector(selector)?.getAttribute('content')?.trim() || '';

  const url = window.location.href;
  const title =
    getMeta('meta[property="og:title"]') ||
    getMeta('meta[name="twitter:title"]') ||
    document.title ||
    '';

  let thumbnailUrl =
    getMeta('meta[property="og:image"]') ||
    getMeta('meta[property="og:image:secure_url"]') ||
    getMeta('meta[name="twitter:image"]') ||
    getMeta('meta[name="twitter:image:src"]') ||
    '';

  const videoEl = document.querySelector('video');
  if (!thumbnailUrl && videoEl) {
    if (videoEl.poster) {
      thumbnailUrl = videoEl.poster;
    } else if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 480 / videoEl.videoWidth);
        canvas.width = Math.round(videoEl.videoWidth * scale);
        canvas.height = Math.round(videoEl.videoHeight * scale);
        canvas.getContext('2d').drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        thumbnailUrl = canvas.toDataURL('image/jpeg', 0.8);
      } catch {
        // Cross-origin video frames cannot be exported via canvas
      }
    }
  }

  if (thumbnailUrl && !thumbnailUrl.startsWith('data:')) {
    try {
      thumbnailUrl = new URL(thumbnailUrl, url).toString();
    } catch {
      thumbnailUrl = '';
    }
  }

  const creator =
    getMeta('meta[name="author"]') ||
    getMeta('meta[property="og:site_name"]') ||
    '';

  return { url, title, thumbnailUrl, creator };
}

async function getActiveTabInfo() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
    throw new Error('Open an http:// or https:// video webpage to save it.');
  }

  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: scrapeActiveTabMetadata,
  });
  return results?.[0]?.result || { url: tab.url, title: tab.title || '', thumbnailUrl: '', creator: '' };
}

async function loadSaveView() {
  clearBanner();
  el.loginForm.classList.add('hidden');
  el.saveForm.classList.remove('hidden');

  try {
    const [tabMeta, colsRes] = await Promise.all([
      getActiveTabInfo(),
      apiFetch('/collections'),
    ]);

    pageMetadata = tabMeta;
    el.videoUrl.value = tabMeta.url;
    el.videoTitle.value = tabMeta.title || '';
    el.videoThumb.value = tabMeta.thumbnailUrl || '';
    updatePreviewImage(tabMeta.thumbnailUrl || '');

    const cols = colsRes.data.collections || [];
    el.videoCollection.innerHTML = '';
    for (const col of cols) {
      const opt = document.createElement('option');
      opt.value = col._id;
      opt.textContent = `${col.name} (${col.videoCount})`;
      if (col.isDefault) opt.selected = true;
      el.videoCollection.appendChild(opt);
    }

    // Also enrich via backend metadata endpoint (handles YouTube/Vimeo/etc. + duplicate check)
    try {
      const serverMetaRes = await apiFetch('/videos/metadata', {
        method: 'POST',
        body: { url: tabMeta.url },
      });
      const sm = serverMetaRes.data.metadata;
      pageMetadata.serverMeta = sm;
      if (sm.title) el.videoTitle.value = sm.title;
      if (sm.thumbnailUrl) {
        el.videoThumb.value = sm.thumbnailUrl;
        updatePreviewImage(sm.thumbnailUrl);
      }
      if (sm.duplicate?.exists) {
        showBanner(`Already saved: "${sm.duplicate.title}"`);
        el.saveBtn.disabled = true;
      }
    } catch {
      // Keep browser-scraped metadata if server metadata lookup fails
    }
  } catch (err) {
    showBanner(err.message || 'Could not inspect this tab.');
    el.saveForm.classList.add('hidden');
  }
}

async function init() {
  const stored = await chrome.storage.local.get(['clipvaultBaseUrl']);
  baseUrl = (stored.clipvaultBaseUrl || DEFAULT_BASE_URL).replace(/\/$/, '');
  el.serverUrlInput.value = baseUrl;

  try {
    await apiFetch('/auth/me');
    await loadSaveView();
  } catch (err) {
    if (err.status === 401) {
      el.saveForm.classList.add('hidden');
      el.loginForm.classList.remove('hidden');
    } else {
      showBanner(`Cannot reach ClipVault at ${baseUrl}. Check Server URL or start the app.`);
    }
  }
}

el.settingsBtn.addEventListener('click', () => {
  el.settingsBox.classList.toggle('hidden');
});

el.saveServerBtn.addEventListener('click', async () => {
  const next = el.serverUrlInput.value.trim().replace(/\/$/, '');
  if (!next) return;
  baseUrl = next;
  await chrome.storage.local.set({ clipvaultBaseUrl: baseUrl });
  el.settingsBox.classList.add('hidden');
  init();
});

el.videoThumb.addEventListener('input', () => {
  updatePreviewImage(el.videoThumb.value.trim());
});

el.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanner();
  try {
    await apiFetch('/auth/login', {
      method: 'POST',
      body: {
        email: el.loginEmail.value.trim(),
        password: el.loginPassword.value,
      },
    });
    await loadSaveView();
  } catch (err) {
    showBanner(err.message || 'Login failed.');
  }
});

el.saveForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanner();
  el.saveBtn.disabled = true;
  el.saveBtn.textContent = 'Saving...';

  const tags = el.videoTags.value
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  try {
    await apiFetch('/videos', {
      method: 'POST',
      body: {
        url: el.videoUrl.value.trim(),
        title: el.videoTitle.value.trim(),
        thumbnailUrl: el.videoThumb.value.trim(),
        creator: pageMetadata?.serverMeta?.creator || pageMetadata?.creator || '',
        duration: pageMetadata?.serverMeta?.duration ?? null,
        platform: pageMetadata?.serverMeta?.platform,
        collectionId: el.videoCollection.value || undefined,
        tags,
      },
    });
    showBanner('Saved to ClipVault!', 'success');
    el.saveBtn.textContent = 'Saved!';
  } catch (err) {
    showBanner(err.message || 'Failed to save video.');
    el.saveBtn.disabled = false;
    el.saveBtn.textContent = 'Save to ClipVault';
  }
});

init();
