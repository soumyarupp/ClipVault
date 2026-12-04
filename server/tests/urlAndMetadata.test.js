import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { parseAndNormalizeVideoUrl } from '../src/services/urlService.js';
import { extractVideoMetadata, parseIsoDurationToSeconds } from '../src/services/metadataService.js';
import { Video } from '../src/models/Video.js';
import { env } from '../src/config/env.js';

test('parses and normalizes YouTube URL variants consistently', () => {
  const variants = [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
    'https://youtu.be/dQw4w9WgXcQ?si=sharetoken',
    'https://m.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ',
  ];

  for (const url of variants) {
    const parsed = parseAndNormalizeVideoUrl(url);
    assert.equal(parsed.platform, 'youtube');
    assert.equal(parsed.videoId, 'dQw4w9WgXcQ');
    assert.equal(parsed.normalizedUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(parsed.metadataSupported, true);
  }
});

test('parses Vimeo URLs and strips tracking params on generic URLs', () => {
  const vimeo = parseAndNormalizeVideoUrl('https://player.vimeo.com/video/12345678?h=abc');
  assert.equal(vimeo.platform, 'vimeo');
  assert.equal(vimeo.videoId, '12345678');
  assert.equal(vimeo.normalizedUrl, 'https://vimeo.com/12345678');

  const other = parseAndNormalizeVideoUrl(
    'https://Example.com/videos/talk/?utm_source=x&id=99&fbclid=123#top'
  );
  assert.equal(other.platform, 'other');
  assert.equal(other.metadataSupported, false);
  assert.equal(other.normalizedUrl, 'https://example.com/videos/talk?id=99');
});

test('blocks SSRF targets, private IPs, and unsafe protocols', () => {
  const unsafeUrls = [
    'http://localhost:5000/secret',
    'http://127.0.0.1/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://192.168.1.10/video.mp4',
    'http://10.0.0.5/video.mp4',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://example.com:8080/video',
    'https://user:pass@example.com/video',
    'https://www.youtube.com/@somechannel',
  ];

  for (const url of unsafeUrls) {
    assert.throws(() => parseAndNormalizeVideoUrl(url), (err) => err.statusCode === 400);
  }
});

test('parses ISO 8601 durations accurately', () => {
  assert.equal(parseIsoDurationToSeconds('PT45S'), 45);
  assert.equal(parseIsoDurationToSeconds('PT12M5S'), 725);
  assert.equal(parseIsoDurationToSeconds('PT1H2M3S'), 3723);
  assert.equal(parseIsoDurationToSeconds('invalid'), null);
});

test('extractVideoMetadata falls back gracefully to oEmbed when YOUTUBE_API_KEY is missing or quota fails', async () => {
  const origFindOne = Video.findOne;
  const origFetch = globalThis.fetch;
  const origKey = env.youtubeApiKey;
  const fakeUserId = new mongoose.Types.ObjectId();

  Video.findOne = () => ({
    select: () => ({ lean: async () => null }),
  });

  try {
    // 1. Missing API key -> oEmbed fallback
    env.youtubeApiKey = '';
    globalThis.fetch = async (url) => {
      assert.ok(String(url).startsWith('https://www.youtube.com/oembed'));
      return new Response(
        JSON.stringify({
          title: 'oEmbed Video Title',
          author_name: 'Channel Name',
          thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const oembedMeta = await extractVideoMetadata(
      fakeUserId,
      'https://youtu.be/dQw4w9WgXcQ'
    );
    assert.equal(oembedMeta.metadataSource, 'oembed');
    assert.equal(oembedMeta.title, 'oEmbed Video Title');
    assert.equal(oembedMeta.creator, 'Channel Name');
    assert.equal(oembedMeta.duration, null);

    // 2. API key configured, quota exceeded (403) -> falls back to oEmbed
    env.youtubeApiKey = 'fake-test-key';
    let callCount = 0;
    globalThis.fetch = async (url) => {
      callCount += 1;
      if (String(url).startsWith('https://www.googleapis.com/youtube/v3/videos')) {
        return new Response(
          JSON.stringify({ error: { errors: [{ reason: 'quotaExceeded' }] } }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          title: 'Fallback After Quota',
          author_name: 'Creator',
          thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const quotaFallbackMeta = await extractVideoMetadata(
      fakeUserId,
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    assert.equal(callCount, 2);
    assert.equal(quotaFallbackMeta.metadataSource, 'oembed');
    assert.equal(quotaFallbackMeta.title, 'Fallback After Quota');
    assert.match(quotaFallbackMeta.notice, /quota/i);

    // 3. API key succeeds -> full metadata including duration
    globalThis.fetch = async (url) => {
      assert.ok(String(url).startsWith('https://www.googleapis.com/youtube/v3/videos'));
      return new Response(
        JSON.stringify({
          items: [
            {
              snippet: {
                title: 'Full API Title',
                channelTitle: 'Official Channel',
                thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } },
              },
              contentDetails: { duration: 'PT5M30S' },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const apiMeta = await extractVideoMetadata(
      fakeUserId,
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    assert.equal(apiMeta.metadataSource, 'youtube_api');
    assert.equal(apiMeta.title, 'Full API Title');
    assert.equal(apiMeta.duration, 330);
  } finally {
    Video.findOne = origFindOne;
    globalThis.fetch = origFetch;
    env.youtubeApiKey = origKey;
  }
});
