import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, Film, Folder, Globe, Heart, Trash2 } from 'lucide-react';
import { formatDuration, getHostname, getPlatformLabel } from '../utils/format.js';

function getStatusBadgeClass(status) {
  if (status === 'Completed') return 'badge badge-success';
  if (status === 'Currently Watching') return 'badge badge-warning';
  return 'badge';
}

export function VideoCard({
  video,
  onToggleFavorite,
  onEdit,
  onDelete,
  onTagClick,
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);
  const durationLabel = formatDuration(video.duration);
  const collectionName = video.collectionId?.name || 'Uncategorized';
  const hostname = getHostname(video.originalUrl);
  const faviconUrl = hostname
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`
    : '';

  return (
    <article className="video-card">
      <div className="thumb-wrapper">
        <Link to={`/videos/${video._id}`} style={{ display: 'block', width: '100%', height: '100%' }}>
          {video.thumbnailUrl && !imgFailed ? (
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              className="thumb-img"
              loading="lazy"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div
              className="thumb-placeholder"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: 12,
                textAlign: 'center',
              }}
            >
              {faviconUrl && !faviconFailed ? (
                <img
                  src={faviconUrl}
                  alt={hostname}
                  onError={() => setFaviconFailed(true)}
                  style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'contain' }}
                />
              ) : video.platform === 'other' ? (
                <Globe size={32} />
              ) : (
                <Film size={32} />
              )}
              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                {hostname || getPlatformLabel(video.platform)}
              </span>
            </div>
          )}
        </Link>

        <span className="platform-badge">{getPlatformLabel(video.platform)}</span>

        <button
          type="button"
          className={`fav-overlay-btn ${video.isFavorite ? 'active' : ''}`}
          onClick={() => onToggleFavorite?.(video)}
          aria-label={video.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          title={video.isFavorite ? 'Unfavorite' : 'Favorite'}
        >
          <Heart size={16} fill={video.isFavorite ? 'currentColor' : 'none'} />
        </button>

        {durationLabel && <span className="duration-badge">{durationLabel}</span>}
      </div>

      <div className="video-card-body">
        <Link to={`/videos/${video._id}`} className="video-card-title" title={video.title}>
          {video.title}
        </Link>

        <div className="video-meta-row">
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {video.creator || getPlatformLabel(video.platform)}
          </span>
          <span className="badge badge-accent" style={{ flexShrink: 0 }}>
            <Folder size={12} />
            {collectionName}
          </span>
        </div>

        {video.tags?.length > 0 && (
          <div className="tags-row">
            {video.tags.slice(0, 4).map((tag) => (
              <button
                key={tag}
                type="button"
                className="tag-chip"
                onClick={() => onTagClick?.(tag)}
              >
                #{tag}
              </button>
            ))}
            {video.tags.length > 4 && (
              <span className="tag-chip" style={{ cursor: 'default' }}>
                +{video.tags.length - 4}
              </span>
            )}
          </div>
        )}

        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 6,
            }}
          >
            <span className={getStatusBadgeClass(video.watchStatus)}>{video.watchStatus}</span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              {video.progress ?? 0}%
            </span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${video.progress ?? 0}%` }} />
          </div>
        </div>

        <div className="video-card-footer">
          <Link to={`/videos/${video._id}`} className="btn btn-secondary btn-sm">
            Watch & Notes
          </Link>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => onEdit?.(video)}
              aria-label="Edit video"
              title="Edit video"
            >
              <Edit2 size={16} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => onDelete?.(video)}
              aria-label="Delete video"
              title="Delete video"
              style={{ color: 'var(--danger)' }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
