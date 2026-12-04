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
 * Returns null if empty; throws or returns NaN if invalid.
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

export function getPlatformLabel(platform) {
  if (platform === 'youtube') return 'YouTube';
  if (platform === 'vimeo') return 'Vimeo';
  return 'Web';
}
