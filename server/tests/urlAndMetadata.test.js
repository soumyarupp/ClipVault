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
  assert.equal(other.hostname, 'example.com');
  assert.equal(other.suggestedTitle, 'Talk');
});

test('parses Dailymotion, Loom, Streamable, TED, and direct video file URLs safely', () => {
  const dm = parseAndNormalizeVideoUrl('https://www.dailymotion.com/video/x8abc12');
  assert.equal(dm.platform, 'dailymotion');
  assert.equal(dm.videoId, 'x8abc12');
  assert.equal(dm.metadataSupported, true);

  const loom = parseAndNormalizeVideoUrl('https://www.loom.com/share/1234567890abcdef1234567890abcdef');
  assert.equal(loom.platform, 'loom');
  assert.equal(loom.videoId, '1234567890abcdef1234567890abcdef');

  const streamable = parseAndNormalizeVideoUrl('https://streamable.com/ab12cd');
  assert.equal(streamable.platform, 'streamable');
  assert.equal(streamable.videoId, 'ab12cd');

  const ted = parseAndNormalizeVideoUrl('https://www.ted.com/talks/sir_ken_robinson_do_schools_kill_creativity');
  assert.equal(ted.platform, 'ted');
  assert.equal(ted.videoId, 'sir_ken_robinson_do_schools_kill_creativity');

  const direct = parseAndNormalizeVideoUrl('https://cdn.example.org/clips/intro-to-node.mp4?token=1');
  assert.equal(direct.platform, 'direct');
  assert.equal(direct.metadataSupported, true);
  assert.equal(direct.suggestedTitle, 'Intro To Node');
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

    // 4. Other public website -> queries allowlisted aggregators (noembed/microlink), never arbitrary host directly
    globalThis.fetch = async (url) => {
      const target = String(url);
      if (target.startsWith('https://noembed.com/embed')) {
        return new Response(JSON.stringify({ error: 'no match' }), { status: 200 });
      }
      assert.ok(target.startsWith('https://api.microlink.io/'));
      return new Response(
        JSON.stringify({
          status: 'success',
          data: {
            title: 'External Video Talk',
            publisher: 'Archive',
            image: { url: 'https://cdn.example.org/thumb.jpg' },
            logo: { url: 'https://cdn.example.org/logo.png' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const ogMeta = await extractVideoMetadata(
      fakeUserId,
      'https://archive.org/details/sample-video'
    );
    assert.equal(ogMeta.platform, 'other');
    assert.equal(ogMeta.metadataSource, 'opengraph');
    assert.equal(ogMeta.title, 'External Video Talk');
    assert.equal(ogMeta.thumbnailUrl, 'https://cdn.example.org/thumb.jpg');
  } finally {
    Video.findOne = origFindOne;
    globalThis.fetch = origFetch;
    env.youtubeApiKey = origKey;
  }
});
