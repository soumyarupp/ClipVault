import { useEffect, useState } from 'react';
import { AlertCircle, ImagePlus, Sparkles, X } from 'lucide-react';
import { collectionsApi, videosApi } from '../api/client.js';
import { compressImageFileToDataUrl, extractImageFileFromPaste } from '../utils/thumbnail.js';
import { TagInput } from './TagInput.jsx';

const STATUSES = ['Not Started', 'Currently Watching', 'Completed'];

export function EditVideoModal({ video, onClose, onUpdated }) {
  const [title, setTitle] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [tags, setTags] = useState([]);
  const [watchStatus, setWatchStatus] = useState('Not Started');
  const [progress, setProgress] = useState(0);
  const [collections, setCollections] = useState([]);
  const [saving, setSaving] = useState(false);
  const [refreshingMeta, setRefreshingMeta] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!video) return;
    setTitle(video.title || '');
    setThumbnailUrl(video.thumbnailUrl || '');
    setCollectionId(video.collectionId?._id || video.collectionId || '');
    setTags(video.tags || []);
    setWatchStatus(video.watchStatus || 'Not Started');
    setProgress(video.progress ?? 0);
    setError('');

    collectionsApi
      .list()
      .then((res) => setCollections(res.data.collections || []))
      .catch(() => {});
  }, [video]);

  if (!video) return null;

  const handleStatusChange = (nextStatus) => {
    setWatchStatus(nextStatus);
    if (nextStatus === 'Completed') setProgress(100);
    if (nextStatus === 'Not Started') setProgress(0);
  };

  const handleRefreshPreview = async () => {
    if (!video?.originalUrl) return;
    setRefreshingMeta(true);
    setError('');
    try {
      const res = await videosApi.fetchMetadata(video.originalUrl);
      const meta = res.data.metadata;
      if (meta.thumbnailUrl) setThumbnailUrl(meta.thumbnailUrl);
      if (meta.title && (!title.trim() || title.trim().length < 3)) {
        setTitle(meta.title);
      }
      if (!meta.thumbnailUrl) {
        setError(meta.notice || 'No public preview image was returned by this site.');
      }
    } catch (err) {
      setError(err.message || 'Could not fetch preview.');
    } finally {
      setRefreshingMeta(false);
    }
  };

  const handleImageSelected = async (file) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setThumbnailUrl(dataUrl);
    } catch (err) {
      setError(err.message || 'Could not process image.');
    }
  };

  const handleModalPaste = (e) => {
    const file = extractImageFileFromPaste(e);
    if (file) {
      e.preventDefault();
      handleImageSelected(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title cannot be empty.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const res = await videosApi.update(video._id, {
        title: title.trim(),
        thumbnailUrl: thumbnailUrl.trim(),
        collectionId,
        tags,
        watchStatus,
        progress: Number(progress),
      });
      onUpdated?.(res.data.video);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update video.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} onPaste={handleModalPaste}>
        <div className="modal-header">
          <h2 className="modal-title">Edit Video</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="edit-video-title">
              Title
            </label>
            <input
              id="edit-video-title"
              type="text"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="edit-video-thumb">
              Thumbnail Image URL or Paste Screenshot (Cmd+V)
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="edit-video-thumb"
                type="text"
                className="input"
                readOnly={thumbnailUrl.startsWith('data:image/')}
                value={thumbnailUrl.startsWith('data:image/') ? '[Pasted image attached]' : thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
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
                <ImagePlus size={15} />
                Upload
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={(e) => handleImageSelected(e.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleRefreshPreview}
                disabled={refreshingMeta}
                title="Try fetching preview thumbnail from URL"
              >
                <Sparkles size={15} />
                {refreshingMeta ? 'Fetching...' : 'Auto Fetch'}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="edit-video-collection">
              Collection
            </label>
            <select
              id="edit-video-collection"
              className="select"
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
            >
              {collections.map((col) => (
                <option key={col._id} value={col._id}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label className="form-label" htmlFor="edit-video-status">
                Watch Status
              </label>
              <select
                id="edit-video-status"
                className="select"
                value={watchStatus}
                onChange={(e) => handleStatusChange(e.target.value)}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="edit-video-progress">
                Progress ({progress}%)
              </label>
              <input
                id="edit-video-progress"
                type="range"
                min={0}
                max={100}
                value={progress}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setProgress(val);
                  if (val === 100) setWatchStatus('Completed');
                  else if (val > 0 && watchStatus === 'Not Started') setWatchStatus('Currently Watching');
                }}
                style={{ marginTop: 10 }}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Tags</label>
            <TagInput tags={tags} onChange={setTags} />
          </div>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
