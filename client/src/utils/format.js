export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) {
    return null;
  }
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses timestamps like "90", "1:30", or "1:02:03" into seconds.
 * Returns null if empty; returns NaN if invalid.
 */
export function parseTimestampInput(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }

  const parts = trimmed.split(':').map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) {
    return Number.NaN;
  }

  const nums = parts.map(Number);
  if (parts.length === 2) {
    const [mins, secs] = nums;
    if (secs >= 60) return Number.NaN;
    return mins * 60 + secs;
  }

  const [hrs, mins, secs] = nums;
  if (mins >= 60 || secs >= 60) return Number.NaN;
  return hrs * 3600 + mins * 60 + secs;
}

export function formatDate(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

const PLATFORM_LABELS = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  dailymotion: 'Dailymotion',
  loom: 'Loom',
  streamable: 'Streamable',
  ted: 'TED',
  direct: 'Video File',
  other: 'Web',
};

export function getPlatformLabel(platform) {
  return PLATFORM_LABELS[platform] || 'Web';
}

export function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function getEmbedUrl(video) {
  if (!video?.videoId) return null;
  switch (video.platform) {
    case 'vimeo':
      return `https://player.vimeo.com/video/${encodeURIComponent(video.videoId)}`;
    case 'dailymotion':
      return `https://www.dailymotion.com/embed/video/${encodeURIComponent(video.videoId)}`;
    case 'loom':
      return `https://www.loom.com/embed/${encodeURIComponent(video.videoId)}`;
    case 'streamable':
      return `https://streamable.com/e/${encodeURIComponent(video.videoId)}`;
    case 'ted':
      return `https://embed.ted.com/talks/${encodeURIComponent(video.videoId)}`;
    default:
      return null;
  }
}
