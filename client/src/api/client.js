const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api';

export class ApiError extends Error {
  constructor(message, status, code, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const { body, headers, ...rest } = options;
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...rest,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const errObj = payload?.error || {};
    throw new ApiError(
      errObj.message || `Request failed (${response.status})`,
      response.status,
      errObj.code || 'REQUEST_FAILED',
      errObj.details
    );
  }

  return payload;
}

export const authApi = {
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  updateMe: (data) => request('/auth/me', { method: 'PATCH', body: data }),
};

export const collectionsApi = {
  list: () => request('/collections'),
  create: (data) => request('/collections', { method: 'POST', body: data }),
  update: (id, data) => request(`/collections/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/collections/${id}`, { method: 'DELETE' }),
};

export const videosApi = {
  stats: () => request('/videos/stats'),
  fetchMetadata: (url) => request('/videos/metadata', { method: 'POST', body: { url } }),
  list: (params = {}) => {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === '') continue;
      if (Array.isArray(value)) {
        if (value.length > 0) qs.set(key, value.join(','));
      } else {
        qs.set(key, String(value));
      }
    }
    const queryStr = qs.toString();
    return request(`/videos${queryStr ? `?${queryStr}` : ''}`);
  },
  getById: (id) => request(`/videos/${id}`),
  create: (data) => request('/videos', { method: 'POST', body: data }),
  update: (id, data) => request(`/videos/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/videos/${id}`, { method: 'DELETE' }),
};

export const notesApi = {
  create: (videoId, data) => request(`/videos/${videoId}/notes`, { method: 'POST', body: data }),
  update: (videoId, noteId, data) =>
    request(`/videos/${videoId}/notes/${noteId}`, { method: 'PATCH', body: data }),
  remove: (videoId, noteId) =>
    request(`/videos/${videoId}/notes/${noteId}`, { method: 'DELETE' }),
};
