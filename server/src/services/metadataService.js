import { env } from '../config/env.js';
import { Video } from '../models/Video.js';
import { parseAndNormalizeVideoUrl } from './urlService.js';

const FETCH_TIMEOUT_MS = 5000;

/**
 * Parses ISO 8601 duration strings (e.g. PT1H2M10S) into total seconds.
 */
export function parseIsoDurationToSeconds(isoDuration) {
  if (typeof isoDuration !== 'string') return null;
  const match = isoDuration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

function selectBestYouTubeThumbnail(thumbnails = {}, videoId) {
  return (
    thumbnails.maxres?.url ||
    thumbnails.standard?.url ||
    thumbnails.high?.url ||
    thumbnails.medium?.url ||
    thumbnails.default?.url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  );
}

async function fetchYouTubeFromDataApi(videoId, apiKey) {
  const endpoint = new URL('https://www.googleapis.com/youtube/v3/videos');
  endpoint.searchParams.set('part', 'snippet,contentDetails');
  endpoint.searchParams.set('id', videoId);
  endpoint.searchParams.set('key', apiKey);

  const response = await fetch(endpoint.toString(), {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    let reason = '';
    try {
      const errBody = await response.json();
      reason = errBody?.error?.errors?.[0]?.reason || errBody?.error?.message || '';
    } catch {
      reason = response.statusText;
    }

    const error = new Error(`YouTube Data API error (${response.status}): ${reason}`);
    error.status = response.status;
    error.reason = reason;
    throw error;
  }

  const data = await response.json();
  const item = data?.items?.[0];
  if (!item) {
    return { notFound: true };
  }

  return {
    notFound: false,
    title: item.snippet?.title || '',
    creator: item.snippet?.channelTitle || '',
    thumbnailUrl: selectBestYouTubeThumbnail(item.snippet?.thumbnails, videoId),
    duration: parseIsoDurationToSeconds(item.contentDetails?.duration),
  };
}

/**
 * Fetches JSON metadata from a strictly allowlisted official oEmbed endpoint.
 */
async function fetchAllowlistedOEmbed(endpointUrl) {
  const response = await fetch(endpointUrl, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  });

  if (response.status === 404 || response.status === 401 || response.status === 403) {
    return { unavailable: true, status: response.status };
  }

  if (!response.ok) {
    throw new Error(`oEmbed request failed with status ${response.status}`);
  }

  const data = await response.json();
  return {
    unavailable: false,
    title: data.title || '',
    creator: data.author_name || '',
    thumbnailUrl: data.thumbnail_url || '',
    duration: typeof data.duration === 'number' ? data.duration : null,
  };
}

const OEMBED_BUILDERS = {
  vimeo: (videoId) => {
    const endpoint = new URL('https://vimeo.com/api/oembed.json');
    endpoint.searchParams.set('url', `https://vimeo.com/${videoId}`);
    return endpoint.toString();
  },
  dailymotion: (videoId) => {
    const endpoint = new URL('https://www.dailymotion.com/services/oembed');
    endpoint.searchParams.set('url', `https://www.dailymotion.com/video/${videoId}`);
    endpoint.searchParams.set('format', 'json');
    return endpoint.toString();
  },
  loom: (videoId) => {
    const endpoint = new URL('https://www.loom.com/v1/oembed');
    endpoint.searchParams.set('url', `https://www.loom.com/share/${videoId}`);
    return endpoint.toString();
  },
  streamable: (videoId) => {
    const endpoint = new URL('https://api.streamable.com/oembed.json');
    endpoint.searchParams.set('url', `https://streamable.com/${videoId}`);
    return endpoint.toString();
  },
  ted: (videoId) => {
    const endpoint = new URL('https://www.ted.com/services/v1/oembed.json');
    endpoint.searchParams.set('url', `https://www.ted.com/talks/${videoId}`);
    return endpoint.toString();
  },
};

async function fetchNoembedPreview(targetUrl) {
  const endpoint = new URL('https://noembed.com/embed');
  endpoint.searchParams.set('url', targetUrl);

  const response = await fetch(endpoint.toString(), {
    signal: AbortSignal.timeout(3500),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) return null;

  const data = await response.json();
  if (!data || data.error) return null;

  return {
    title: typeof data.title === 'string' ? data.title.trim() : '',
    creator: typeof data.author_name === 'string' ? data.author_name.trim() : '',
    thumbnailUrl: typeof data.thumbnail_url === 'string' ? data.thumbnail_url.trim() : '',
  };
}

async function fetchMicrolinkPreview(targetUrl) {
  const endpoint = new URL('https://api.microlink.io/');
  endpoint.searchParams.set('url', targetUrl);

  const response = await fetch(endpoint.toString(), {
    signal: AbortSignal.timeout(4500),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) return null;

  const body = await response.json();
  if (body?.status !== 'success' || !body?.data) return null;

  const d = body.data;
  return {
    title: typeof d.title === 'string' ? d.title.trim() : '',
    creator:
      (typeof d.author === 'string' && d.author.trim()) ||
      (typeof d.publisher === 'string' && d.publisher.trim()) ||
      '',
    thumbnailUrl: typeof d.image?.url === 'string' ? d.image.url.trim() : '',
    logoUrl: typeof d.logo?.url === 'string' ? d.logo.url.trim() : '',
  };
}

/**
 * Validates the URL, detects platform, checks for user duplicates, and fetches
 * metadata from trusted platform endpoints (never arbitrary user URLs).
 */
export async function extractVideoMetadata(userId, rawUrl) {
  const parsed = parseAndNormalizeVideoUrl(rawUrl);

  const existingVideo = await Video.findOne({
    userId,
    normalizedUrl: parsed.normalizedUrl,
  })
    .select('_id title collectionId')
    .lean();

  const baseResult = {
    originalUrl: parsed.originalUrl,
    normalizedUrl: parsed.normalizedUrl,
    platform: parsed.platform,
    videoId: parsed.videoId,
    hostname: parsed.hostname,
    suggestedTitle: parsed.suggestedTitle,
    metadataSupported: parsed.metadataSupported,
    metadataSource: 'manual',
    title: '',
    creator: '',
    thumbnailUrl: '',
    duration: null,
    notice: null,
    duplicate: existingVideo
      ? {
          exists: true,
          existingVideoId: String(existingVideo._id),
          title: existingVideo.title,
        }
      : { exists: false },
  };

  if (parsed.platform === 'youtube') {
    if (env.youtubeApiKey) {
      try {
        const apiData = await fetchYouTubeFromDataApi(parsed.videoId, env.youtubeApiKey);
        if (apiData.notFound) {
          return {
            ...baseResult,
            metadataSource: 'unavailable',
            notice:
              'Video appears to be private, deleted, or unavailable on YouTube. You can still enter a title manually.',
          };
        }
        return {
          ...baseResult,
          metadataSource: 'youtube_api',
          title: apiData.title,
          creator: apiData.creator,
          thumbnailUrl: apiData.thumbnailUrl,
          duration: apiData.duration,
        };
      } catch (err) {
        const isQuotaOrKeyIssue =
          err.status === 403 ||
          err.status === 400 ||
          String(err.reason).toLowerCase().includes('quota');
        baseResult.notice = isQuotaOrKeyIssue
          ? 'YouTube Data API quota or key issue detected; fell back to YouTube oEmbed (duration unavailable).'
          : 'YouTube Data API request failed; fell back to YouTube oEmbed.';
      }
    }

    try {
      const ytOembed = new URL('https://www.youtube.com/oembed');
      ytOembed.searchParams.set('url', `https://www.youtube.com/watch?v=${parsed.videoId}`);
      ytOembed.searchParams.set('format', 'json');
      const oembedData = await fetchAllowlistedOEmbed(ytOembed.toString());

      if (oembedData.unavailable) {
        return {
          ...baseResult,
          metadataSource: 'unavailable',
          thumbnailUrl: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
          notice:
            'This YouTube video may be private, deleted, or embed-disabled. You can enter the title manually.',
        };
      }
      return {
        ...baseResult,
        metadataSource: 'oembed',
        title: oembedData.title,
        creator: oembedData.creator,
        thumbnailUrl:
          oembedData.thumbnailUrl || `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
        duration: null,
        notice:
          baseResult.notice ||
          (env.youtubeApiKey
            ? null
            : 'Fetched via YouTube oEmbed (configure YOUTUBE_API_KEY for duration metadata).'),
      };
    } catch {
      return {
        ...baseResult,
        metadataSource: 'fallback',
        thumbnailUrl: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
        notice:
          'Could not reach YouTube metadata service. You can still edit the title and save this video.',
      };
    }
  }

  if (parsed.platform in OEMBED_BUILDERS) {
    try {
      const endpointUrl = OEMBED_BUILDERS[parsed.platform](parsed.videoId);
      const oembedData = await fetchAllowlistedOEmbed(endpointUrl);
      if (oembedData.unavailable) {
        return {
          ...baseResult,
          metadataSource: 'unavailable',
          notice: `This ${parsed.platform} video is private or unavailable. You can still enter details manually.`,
        };
      }
      return {
        ...baseResult,
        metadataSource: 'oembed',
        title: oembedData.title,
        creator: oembedData.creator,
        thumbnailUrl: oembedData.thumbnailUrl,
        duration: oembedData.duration,
      };
    } catch {
      return {
        ...baseResult,
        metadataSource: 'fallback',
        notice: `Could not reach ${parsed.platform} oEmbed. You can still enter the video title manually.`,
      };
    }
  }

  if (parsed.platform === 'direct') {
    return {
      ...baseResult,
      metadataSource: 'direct_video',
      title: parsed.suggestedTitle,
      notice:
        'Direct video file detected. Browser player preview is shown below; you can edit the title or add a custom thumbnail.',
    };
  }

  // For other public websites, query allowlisted metadata aggregators (never the arbitrary host directly)
  let noembedData = null;
  try {
    noembedData = await fetchNoembedPreview(parsed.normalizedUrl);
  } catch {
    noembedData = null;
  }

  if (noembedData?.thumbnailUrl && noembedData?.title) {
    return {
      ...baseResult,
      metadataSource: 'noembed',
      title: noembedData.title,
      creator: noembedData.creator,
      thumbnailUrl: noembedData.thumbnailUrl,
      notice: `Preview loaded via oEmbed for ${parsed.hostname}.`,
    };
  }

  let ogData = null;
  try {
    ogData = await fetchMicrolinkPreview(parsed.normalizedUrl);
  } catch {
    ogData = null;
  }

  if (ogData && (ogData.thumbnailUrl || ogData.title)) {
    return {
      ...baseResult,
      metadataSource: 'opengraph',
      title: ogData.title || noembedData?.title || parsed.suggestedTitle,
      creator: ogData.creator || noembedData?.creator || '',
      thumbnailUrl: ogData.thumbnailUrl || noembedData?.thumbnailUrl || '',
      logoUrl: ogData.logoUrl || '',
      notice: ogData.thumbnailUrl
        ? `Preview extracted for ${parsed.hostname}. You can edit the title before saving.`
        : `Title extracted for ${parsed.hostname}; this site did not expose a thumbnail image.`,
    };
  }

  return {
    ...baseResult,
    metadataSupported: false,
    metadataSource: 'manual',
    title: noembedData?.title || parsed.suggestedTitle,
    creator: noembedData?.creator || '',
    thumbnailUrl: noembedData?.thumbnailUrl || '',
    notice: `This site (${parsed.hostname}) did not provide public preview metadata. Review the title or add an optional thumbnail URL below.`,
  };
}
