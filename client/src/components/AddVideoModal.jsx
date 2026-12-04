import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Globe, ImagePlus, Info, Loader2, Sparkles, X } from 'lucide-react';
import { collectionsApi, videosApi } from '../api/client.js';
import { formatDuration, getEmbedUrl, getHostname, getPlatformLabel } from '../utils/format.js';
import { compressImageFileToDataUrl, extractImageFileFromPaste } from '../utils/thumbnail.js';
import { TagInput } from './TagInput.jsx';

export function AddVideoModal({ open, onClose, onSaved }) {
  const [url, setUrl] = useState('');
  const [metadata, setMetadata] = useState(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [metaError, setMetaError] = useState('');

  const [title, setTitle] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [directDuration, setDirectDuration] = useState(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [collectionId, setCollectionId] = useState('');
  const [tags, setTags] = useState([]);
  const [collections, setCollections] = useState([]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');

  useEffect(() => {
    if (!open) return;
    setUrl('');
    setMetadata(null);
    setMetaError('');
    setTitle('');
    setThumbnailUrl('');
    setDirectDuration(null);
    setThumbFailed(false);
    setTags([]);
    setSaveError('');
    setSaveSuccess('');

    collectionsApi
      .list()
      .then((res) => {
        const list = res.data.collections || [];
        setCollections(list);
        const def = list.find((c) => c.isDefault) || list[0];
        if (def) setCollectionId(def._id);
      })
      .catch(() => {});
  }, [open]);

  // Debounced metadata lookup when URL looks complete
  useEffect(() => {
    if (!open) return;
    const trimmed = url.trim();
    if (!trimmed || !/^https?:\/\/.+/i.test(trimmed)) {
      setMetadata(null);
      setMetaError('');
      return;
    }

    const timer = setTimeout(() => {
      lookupMetadata(trimmed);
    }, 450);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, open]);

  const lookupMetadata = async (targetUrl = url.trim()) => {
    if (!targetUrl) return;
    setFetchingMeta(true);
    setMetaError('');
    setSaveError('');
    setDirectDuration(null);
    setThumbFailed(false);
    try {
      const res = await videosApi.fetchMetadata(targetUrl);
      const meta = res.data.metadata;
      setMetadata(meta);
      if (meta.title) {
        setTitle(meta.title);
      } else if (meta.suggestedTitle) {
        setTitle(meta.suggestedTitle);
      }
      setThumbnailUrl(meta.thumbnailUrl || '');
    } catch (err) {
      setMetadata(null);
      setMetaError(err.message || 'Could not inspect this URL.');
    } finally {
      setFetchingMeta(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaveError('');
    setSaveSuccess('');

    if (!url.trim()) {
      setSaveError('Please paste a video URL.');
      return;
    }
    if (!title.trim()) {
      setSaveError('Please enter a title for the video.');
      return;
    }

    setSaving(true);
    try {
      const res = await videosApi.create({
        url: url.trim(),
        title: title.trim(),
        thumbnailUrl: thumbnailUrl.trim(),
        creator: metadata?.creator || '',
        duration: metadata?.duration ?? directDuration ?? null,
        platform: metadata?.platform,
        collectionId: collectionId || undefined,
        tags,
      });

      setSaveSuccess('Video saved to your library!');
      onSaved?.(res.data.video);
      setTimeout(() => {
        onClose();
      }, 450);
    } catch (err) {
      setSaveError(err.message || 'Failed to save video.');
    } finally {
      setSaving(false);
    }
  };

  const handleImageSelected = async (file) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setThumbnailUrl(dataUrl);
      setThumbFailed(false);
    } catch (err) {
      setSaveError(err.message || 'Could not process image.');
    }
  };

  const handleModalPaste = (e) => {
    const file = extractImageFileFromPaste(e);
    if (file) {
      e.preventDefault();
      handleImageSelected(file);
    }
  };

  if (!open) return null;

  const isDuplicate = metadata?.duplicate?.exists;
  const previewDuration = metadata?.duration ?? directDuration;
  const embedPreviewUrl = metadata ? getEmbedUrl(metadata) : null;
  const displayHost = metadata?.hostname || getHostname(url);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} onPaste={handleModalPaste}>
        <div className="modal-header">
          <h2 className="modal-title">Add Video to Library</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="add-video-url">
              Video URL
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="add-video-url"
                type="url"
                className="input"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Paste YouTube, Vimeo, Dailymotion, Loom, .mp4, or any video URL..."
                autoFocus
                required
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => lookupMetadata()}
                disabled={fetchingMeta || !url.trim()}
              >
                {fetchingMeta ? <Loader2 size={16} /> : <Sparkles size={16} />}
                Preview
              </button>
            </div>
          </div>

          {fetchingMeta && (
            <div className="card" style={{ marginBottom: 14, display: 'flex', gap: 12, padding: 12 }}>
              <div className="skeleton" style={{ width: 128, height: 72, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div className="skeleton" style={{ height: 16, width: '80%', marginBottom: 8 }} />
                <div className="skeleton" style={{ height: 14, width: '45%' }} />
              </div>
            </div>
          )}

          {metaError && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{metaError}</span>
            </div>
          )}

          {isDuplicate && (
            <div className="alert alert-warning" style={{ marginBottom: 14 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Already in your library:</strong> "{metadata.duplicate.title}".{' '}
                <Link
                  to={`/videos/${metadata.duplicate.existingVideoId}`}
                  onClick={onClose}
                  style={{ textDecoration: 'underline', fontWeight: 600 }}
                >
                  Open saved video
                </Link>
              </div>
            </div>
          )}

          {metadata && !fetchingMeta && (
            <div className="card" style={{ marginBottom: 14, padding: 12 }}>
              {/* Live visual preview */}
              {metadata.platform === 'direct' ? (
                <video
                  src={metadata.originalUrl}
                  controls
                  muted
                  preload="metadata"
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) {
                      setDirectDuration(Math.round(dur));
                    }
                  }}
                  style={{
                    width: '100%',
                    maxHeight: 210,
                    borderRadius: 10,
                    background: '#000',
                    marginBottom: 10,
                  }}
                />
              ) : !thumbnailUrl && embedPreviewUrl ? (
                <div
                  style={{
                    aspectRatio: '16 / 9',
                    width: '100%',
                    borderRadius: 10,
                    overflow: 'hidden',
                    marginBottom: 10,
                    background: '#000',
                  }}
                >
                  <iframe
                    src={embedPreviewUrl}
                    title="Video preview"
                    style={{ width: '100%', height: '100%', border: 0 }}
                    allowFullScreen
                  />
                </div>
              ) : null}

              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                {thumbnailUrl && !thumbFailed ? (
                  <img
                    src={thumbnailUrl}
                    alt="Preview thumbnail"
                    onError={() => setThumbFailed(true)}
                    style={{
                      width: 128,
                      height: 72,
                      objectFit: 'cover',
                      borderRadius: 8,
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <div
                    className="thumb-placeholder"
                    style={{
                      width: 128,
                      height: 72,
                      borderRadius: 8,
                      flexShrink: 0,
                      padding: 8,
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                    }}
                  >
                    {metadata.logoUrl ? (
                      <img
                        src={metadata.logoUrl}
                        alt={displayHost}
                        style={{ width: 24, height: 24, borderRadius: 4, objectFit: 'contain' }}
                      />
                    ) : (
                      <Globe size={20} />
                    )}
                    <span
                      style={{
                        fontSize: '0.7rem',
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {displayHost || getPlatformLabel(metadata.platform)}
                    </span>
                  </div>
                )}

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                    <span className="badge badge-accent">{getPlatformLabel(metadata.platform)}</span>
                    {displayHost && metadata.platform === 'other' && (
                      <span className="badge">{displayHost}</span>
                    )}
                    {previewDuration !== null && (
                      <span className="badge">{formatDuration(previewDuration)}</span>
                    )}
                  </div>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: '0.9rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {title || metadata.title || 'Enter title below'}
                  </div>
                  {metadata.creator && (
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      {metadata.creator}
                    </div>
                  )}
                </div>
              </div>

              {metadata.notice && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 6,
                    marginTop: 10,
                    fontSize: '0.8rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{metadata.notice}</span>
                </div>
              )}
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="add-video-title">
              Title
            </label>
            <input
              id="add-video-title"
              type="text"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Video title"
              required
            />
          </div>

          {metadata && (!metadata.thumbnailUrl || metadata.platform === 'other' || metadata.platform === 'direct') && (
            <div className="form-group">
              <label className="form-label" htmlFor="add-video-thumb">
                Thumbnail Image URL or Paste Screenshot (Cmd+V)
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="add-video-thumb"
                  type="text"
                  className="input"
                  readOnly={thumbnailUrl.startsWith('data:image/')}
                  value={thumbnailUrl.startsWith('data:image/') ? '[Pasted image attached]' : thumbnailUrl}
                  onChange={(e) => {
                    setThumbnailUrl(e.target.value);
                    setThumbFailed(false);
                  }}
                  placeholder="https://... or paste screenshot (Cmd+V)"
                />
                {thumbnailUrl.startsWith('data:image/') && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setThumbnailUrl('')}
                  >
                    Clear
                  </button>
                )}
                <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                  <ImagePlus size={16} />
                  Upload
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => handleImageSelected(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="add-video-collection">
              Collection
            </label>
            <select
              id="add-video-collection"
              className="select"
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
            >
              {collections.map((col) => (
                <option key={col._id} value={col._id}>
                  {col.name} ({col.videoCount})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Tags</label>
            <TagInput tags={tags} onChange={setTags} />
          </div>

          {saveError && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>{saveError}</span>
            </div>
          )}

          {saveSuccess && (
            <div className="alert alert-success" style={{ marginBottom: 14 }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
              <span>{saveSuccess}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || Boolean(isDuplicate)}
            >
              {saving ? 'Saving...' : 'Save Video'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
