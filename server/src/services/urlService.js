import net from 'net';
import { AppError } from '../middleware/errorHandler.js';

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
]);

const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'si',
  'feature',
  'ab_channel',
]);

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const VIMEO_ID_REGEX = /^\d{4,12}$/;

function isPrivateOrBlockedIp(hostname) {
  const ipVersion = net.isIP(hostname);
  if (!ipVersion) return false;

  const lower = hostname.toLowerCase();
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  // IPv6 loopback, link-local, unique local, IPv4-mapped
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80:') ||
    lower.startsWith('::ffff:')
  );
}

function assertSafePublicHostname(urlObj) {
  const host = urlObj.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    !host.includes('.')
  ) {
    throw new AppError('URL must use a valid public domain name', 400, 'INVALID_VIDEO_URL');
  }

  if (isPrivateOrBlockedIp(host)) {
    throw new AppError('Private or local network URLs are not allowed', 400, 'BLOCKED_VIDEO_URL');
  }

  if (urlObj.username || urlObj.password) {
    throw new AppError('URLs containing embedded credentials are not allowed', 400, 'INVALID_VIDEO_URL');
  }

  if (urlObj.port && urlObj.port !== '80' && urlObj.port !== '443') {
    throw new AppError('Non-standard URL ports are not allowed', 400, 'INVALID_VIDEO_URL');
  }
}

function extractYouTubeId(urlObj) {
  const host = urlObj.hostname.toLowerCase();
  const segments = urlObj.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    const candidate = segments[0] || '';
    return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
  }

  const vParam = urlObj.searchParams.get('v');
  if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
    return vParam;
  }

  if (segments.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(segments[0])) {
    const candidate = segments[1];
    return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
  }

  return null;
}

function extractVimeoId(urlObj) {
  const host = urlObj.hostname.toLowerCase();
  const segments = urlObj.pathname.split('/').filter(Boolean);

  if (host === 'player.vimeo.com' && segments[0] === 'video' && VIMEO_ID_REGEX.test(segments[1] || '')) {
    return segments[1];
  }

  if (segments.length >= 1 && VIMEO_ID_REGEX.test(segments[segments.length - 1])) {
    return segments[segments.length - 1];
  }

  return null;
}

function normalizeGenericUrl(urlObj) {
  const normalized = new URL(urlObj.toString());
  normalized.protocol = normalized.protocol.toLowerCase();
  normalized.hostname = normalized.hostname.toLowerCase();
  normalized.hash = '';

  const filteredParams = [];
  for (const [key, value] of normalized.searchParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith('utm_') || TRACKING_PARAMS.has(lowerKey)) {
      continue;
    }
    filteredParams.push([key, value]);
  }
  filteredParams.sort(([a], [b]) => a.localeCompare(b));
  normalized.search = '';
  for (const [key, value] of filteredParams) {
    normalized.searchParams.append(key, value);
  }

  if (normalized.pathname.length > 1 && normalized.pathname.endsWith('/')) {
    normalized.pathname = normalized.pathname.slice(0, -1);
  }

  return normalized.toString();
}

/**
 * Validates, parses, detects platform, and normalizes a user-supplied video URL.
 */
export function parseAndNormalizeVideoUrl(rawInput) {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    throw new AppError('Please enter a video URL', 400, 'INVALID_VIDEO_URL');
  }

  const trimmed = rawInput.trim();
  let urlObj;
  try {
    urlObj = new URL(trimmed);
  } catch {
    throw new AppError('Invalid URL format. Please include https:// or http://', 400, 'INVALID_VIDEO_URL');
  }

  if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') {
    throw new AppError('Only http and https URLs are supported', 400, 'INVALID_VIDEO_URL');
  }

  assertSafePublicHostname(urlObj);

  const host = urlObj.hostname.toLowerCase();

  if (YOUTUBE_HOSTS.has(host)) {
    const videoId = extractYouTubeId(urlObj);
    if (!videoId) {
      throw new AppError(
        'Could not find a valid YouTube video ID in this URL (playlists or channel pages are not single videos).',
        400,
        'INVALID_YOUTUBE_URL'
      );
    }
    return {
      originalUrl: trimmed,
      normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
      platform: 'youtube',
      videoId,
      metadataSupported: true,
    };
  }

  if (VIMEO_HOSTS.has(host)) {
    const videoId = extractVimeoId(urlObj);
    if (!videoId) {
      throw new AppError(
        'Could not find a valid Vimeo video ID in this URL.',
        400,
        'INVALID_VIMEO_URL'
      );
    }
    return {
      originalUrl: trimmed,
      normalizedUrl: `https://vimeo.com/${videoId}`,
      platform: 'vimeo',
      videoId,
      metadataSupported: true,
    };
  }

  return {
    originalUrl: trimmed,
    normalizedUrl: normalizeGenericUrl(urlObj),
    platform: 'other',
    videoId: null,
    metadataSupported: false,
  };
}
