import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Edit2,
  ExternalLink,
  Film,
  Globe,
  Heart,
  Info,
  MessageSquarePlus,
  Trash2,
  X,
} from 'lucide-react';
import { collectionsApi, notesApi, videosApi } from '../api/client.js';
import {
  formatDate,
  formatDuration,
  getEmbedUrl,
  getHostname,
  getPlatformLabel,
  parseTimestampInput,
} from '../utils/format.js';
import { TagInput } from '../components/TagInput.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

let ytApiPromise = null;
function loadYouTubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.body.appendChild(script);
  });

  return ytApiPromise;
}

export function VideoDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [video, setVideo] = useState(null);
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Editable video fields
  const [title, setTitle] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [tags, setTags] = useState([]);
  const [watchStatus, setWatchStatus] = useState('Not Started');
  const [progress, setProgress] = useState(0);
  const [savingMeta, setSavingMeta] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  // Notes state
  const [noteContent, setNoteContent] = useState('');
  const [noteTimestamp, setNoteTimestamp] = useState('');
  const [noteError, setNoteError] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editNoteContent, setEditNoteContent] = useState('');
  const [editNoteTimestamp, setEditNoteTimestamp] = useState('');
  const [deletingNote, setDeletingNote] = useState(null);
  const [deletingVideoOpen, setDeletingVideoOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [playerNotice, setPlayerNotice] = useState('');

  const playerMountRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const htmlVideoRef = useRef(null);
  const positionSyncRef = useRef(null);
  const liveTickerRef = useRef(null);
  const videoRef = useRef(null);
  const lastSyncedPosRef = useRef(0);

  useEffect(() => {
    videoRef.current = video;
  }, [video]);

  const loadVideo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [vidRes, colsRes] = await Promise.all([videosApi.getById(id), collectionsApi.list()]);
      const v = vidRes.data.video;
      setVideo(v);
      setTitle(v.title || '');
      setCollectionId(v.collectionId?._id || v.collectionId || '');
      setTags(v.tags || []);
      setWatchStatus(v.watchStatus || 'Not Started');
      setProgress(v.progress ?? 0);
      setCollections(colsRes.data.collections || []);
    } catch (err) {
      setError(err.message || 'Could not load video.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadVideo();
  }, [loadVideo]);

  const applyLocalPlaybackPreview = useCallback((currentSec, totalSec) => {
    const pos = Math.max(0, Math.floor(currentSec || 0));
    const dur = totalSec && totalSec > 0 ? Math.round(totalSec) : videoRef.current?.duration;
    setVideo((prev) =>
      prev
        ? {
            ...prev,
            lastPositionSeconds: pos,
            ...(dur && !prev.duration ? { duration: dur } : {}),
          }
        : prev
    );
    if (dur && dur > 0) {
      const pct = Math.min(100, Math.round((pos / dur) * 100));
      setProgress(pct);
      if (pct >= 100) setWatchStatus('Completed');
      else if (pos > 0) setWatchStatus((prev) => (prev === 'Not Started' ? 'Currently Watching' : prev));
    } else if (pos > 0) {
      setWatchStatus((prev) => (prev === 'Not Started' ? 'Currently Watching' : prev));
    }
  }, []);

  const syncPositionToServer = useCallback(
    async (seconds, durationSeconds = null, markCompleted = false) => {
      const currentVideo = videoRef.current;
      if (!currentVideo?._id) return;
      const flooredPos = Math.max(0, Math.floor(seconds || 0));
      if (!markCompleted && flooredPos === lastSyncedPosRef.current && currentVideo.duration) {
        return;
      }

      try {
        const payload = {
          lastPositionSeconds: flooredPos,
          ...(durationSeconds && durationSeconds > 0 && !currentVideo.duration
            ? { duration: Math.round(durationSeconds) }
            : {}),
          ...(markCompleted ? { watchStatus: 'Completed', progress: 100 } : {}),
        };
        lastSyncedPosRef.current = flooredPos;
        const res = await videosApi.update(currentVideo._id, payload);
        const updated = res.data.video;
        setVideo((prev) => (prev ? { ...updated, notes: prev.notes } : updated));
        setWatchStatus(updated.watchStatus);
        setProgress(updated.progress);
      } catch {
        // Ignore background sync failures
      }
    },
    []
  );

  // Initialize embedded YouTube IFrame Player when applicable
  useEffect(() => {
    if (!video || video.platform !== 'youtube' || !video.videoId) return undefined;

    let cancelled = false;
    const startAt = Math.floor(video.lastPositionSeconds || 0);
    lastSyncedPosRef.current = startAt;

    const stopTimers = () => {
      if (positionSyncRef.current) {
        clearInterval(positionSyncRef.current);
        positionSyncRef.current = null;
      }
      if (liveTickerRef.current) {
        clearInterval(liveTickerRef.current);
        liveTickerRef.current = null;
      }
    };

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !playerMountRef.current) return;

      if (ytPlayerRef.current) {
        ytPlayerRef.current.destroy();
      }

      ytPlayerRef.current = new YT.Player(playerMountRef.current, {
        videoId: video.videoId,
        playerVars: {
          start: startAt > 0 ? startAt : undefined,
          rel: 0,
          modestbranding: 1,
        },
        events: {
          onReady: (event) => {
            const dur = event.target?.getDuration?.();
            if (typeof dur === 'number' && dur > 0 && !videoRef.current?.duration) {
              applyLocalPlaybackPreview(startAt, dur);
            }
          },
          onStateChange: (event) => {
            stopTimers();
            const dur = ytPlayerRef.current?.getDuration?.() || videoRef.current?.duration || 0;
            const current = ytPlayerRef.current?.getCurrentTime?.() || 0;

            if (event.data === YT.PlayerState.PLAYING) {
              applyLocalPlaybackPreview(current, dur);
              syncPositionToServer(current, dur);
              liveTickerRef.current = setInterval(() => {
                const pos = ytPlayerRef.current?.getCurrentTime?.();
                const total = ytPlayerRef.current?.getDuration?.() || videoRef.current?.duration;
                if (typeof pos === 'number') {
                  applyLocalPlaybackPreview(pos, total);
                }
              }, 1000);
              positionSyncRef.current = setInterval(() => {
                const pos = ytPlayerRef.current?.getCurrentTime?.();
                const total = ytPlayerRef.current?.getDuration?.() || videoRef.current?.duration;
                if (typeof pos === 'number' && pos >= 0) {
                  syncPositionToServer(pos, total);
                }
              }, 5000);
            } else if (event.data === YT.PlayerState.PAUSED) {
              applyLocalPlaybackPreview(current, dur);
              syncPositionToServer(current, dur);
            } else if (event.data === YT.PlayerState.ENDED) {
              applyLocalPlaybackPreview(dur, dur);
              syncPositionToServer(dur, dur, true);
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
      stopTimers();
      const pos = ytPlayerRef.current?.getCurrentTime?.();
      const dur = ytPlayerRef.current?.getDuration?.();
      if (typeof pos === 'number' && pos > 0) {
        syncPositionToServer(pos, dur);
      }
      if (ytPlayerRef.current?.destroy) {
        ytPlayerRef.current.destroy();
        ytPlayerRef.current = null;
      }
    };
    // Only re-initialize if video._id or video.videoId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?._id, video?.platform, video?.videoId]);

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSavingMeta(true);
    setSaveMessage('');
    setError('');
    try {
      const res = await videosApi.update(video._id, {
        title: title.trim(),
        collectionId,
        tags,
        watchStatus,
        progress: Number(progress),
      });
      setVideo(res.data.video);
      setWatchStatus(res.data.video.watchStatus);
      setProgress(res.data.video.progress);
      setSaveMessage('Changes saved.');
      setTimeout(() => setSaveMessage(''), 2500);
    } catch (err) {
      setError(err.message || 'Failed to save changes.');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleMarkCompleted = async () => {
    setSavingMeta(true);
    try {
      const res = await videosApi.update(video._id, {
        watchStatus: 'Completed',
        progress: 100,
      });
      setVideo(res.data.video);
      setWatchStatus('Completed');
      setProgress(100);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleToggleFavorite = async () => {
    const res = await videosApi.update(video._id, { isFavorite: !video.isFavorite });
    setVideo(res.data.video);
  };

  const handleCaptureCurrentTime = () => {
    const current =
      video?.platform === 'youtube'
        ? ytPlayerRef.current?.getCurrentTime?.()
        : htmlVideoRef.current?.currentTime;
    if (typeof current === 'number') {
      setNoteTimestamp(formatDuration(Math.floor(current)) || '0:00');
    }
  };

  const handleSeekToTimestamp = (seconds) => {
    if (seconds === null || seconds === undefined) return;
    if (video?.platform === 'youtube' && ytPlayerRef.current?.seekTo) {
      ytPlayerRef.current.seekTo(seconds, true);
      ytPlayerRef.current.playVideo?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setPlayerNotice('');
    } else if (video?.platform === 'direct' && htmlVideoRef.current) {
      htmlVideoRef.current.currentTime = seconds;
      htmlVideoRef.current.play?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setPlayerNotice('');
    } else {
      setPlayerNotice(
        `Timestamp ${formatDuration(seconds)} noted. Direct player seeking is supported on YouTube and direct video files.`
      );
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    setNoteError('');
    if (!noteContent.trim()) {
      setNoteError('Please enter note text.');
      return;
    }

    const parsedTs = parseTimestampInput(noteTimestamp);
    if (Number.isNaN(parsedTs)) {
      setNoteError('Invalid timestamp format. Use mm:ss, hh:mm:ss, or seconds (e.g. 2:30).');
      return;
    }

    setAddingNote(true);
    try {
      const res = await notesApi.create(video._id, {
        content: noteContent.trim(),
        timestampSeconds: parsedTs,
      });
      setVideo((prev) => ({
        ...prev,
        notes: [...(prev.notes || []), res.data.note],
      }));
      setNoteContent('');
      setNoteTimestamp('');
    } catch (err) {
      setNoteError(err.message || 'Could not add note.');
    } finally {
      setAddingNote(false);
    }
  };

  const handleSaveNoteEdit = async (noteId) => {
    setNoteError('');
    if (!editNoteContent.trim()) return;
    const parsedTs = parseTimestampInput(editNoteTimestamp);
    if (Number.isNaN(parsedTs)) {
      setNoteError('Invalid timestamp format.');
      return;
    }

    const res = await notesApi.update(video._id, noteId, {
      content: editNoteContent.trim(),
      timestampSeconds: parsedTs,
    });

    setVideo((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n._id === noteId ? res.data.note : n)),
    }));
    setEditingNoteId(null);
  };

  const handleConfirmDeleteNote = async () => {
    if (!deletingNote) return;
    setActionLoading(true);
    try {
      await notesApi.remove(video._id, deletingNote._id);
      setVideo((prev) => ({
        ...prev,
        notes: prev.notes.filter((n) => n._id !== deletingNote._id),
      }));
      setDeletingNote(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmDeleteVideo = async () => {
    setActionLoading(true);
    try {
      await videosApi.remove(video._id);
      navigate('/videos');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div>
        <div className="skeleton" style={{ height: 32, width: 220, marginBottom: 20 }} />
        <div className="skeleton" style={{ aspectRatio: '16 / 9', maxWidth: 800 }} />
      </div>
    );
  }

  if (error && !video) {
    return (
      <div className="card">
        <div className="alert alert-error" style={{ marginBottom: 16 }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
        <Link to="/videos" className="btn btn-secondary">
          <ArrowLeft size={16} />
          Back to All Videos
        </Link>
      </div>
    );
  }

  const sortedNotes = [...(video.notes || [])].sort((a, b) => {
    if (a.timestampSeconds !== null && b.timestampSeconds !== null) {
      return a.timestampSeconds - b.timestampSeconds;
    }
    if (a.timestampSeconds !== null) return -1;
    if (b.timestampSeconds !== null) return 1;
    return new Date(a.createdAt) - new Date(b.createdAt);
  });

  return (
    <div>
      <div className="page-header" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Link to="/videos" className="btn btn-secondary btn-sm">
            <ArrowLeft size={16} />
            Back
          </Link>
          <div>
            <h1 className="page-title" style={{ fontSize: '1.35rem' }}>
              {video.title}
            </h1>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              <span>{getPlatformLabel(video.platform)}</span>
              {video.creator && <span>• {video.creator}</span>}
              {video.duration !== null && <span>• {formatDuration(video.duration)}</span>}
              <span>• Saved {formatDate(video.createdAt)}</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={handleToggleFavorite}>
            <Heart size={16} fill={video.isFavorite ? '#f43f5e' : 'none'} color={video.isFavorite ? '#f43f5e' : 'currentColor'} />
            {video.isFavorite ? 'Favorited' : 'Favorite'}
          </button>
          <a
            href={video.originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
          >
            <ExternalLink size={16} />
            Open Source
          </a>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setDeletingVideoOpen(true)}
          >
            <Trash2 size={16} />
            Delete
          </button>
        </div>
      </div>

      <div className="details-layout">
        {/* Left column: Player + Notes */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {video.platform === 'youtube' && video.videoId ? (
            <div className="player-container">
              <div ref={playerMountRef} />
            </div>
          ) : video.platform === 'direct' ? (
            <div className="player-container">
              <video
                ref={htmlVideoRef}
                src={video.originalUrl}
                controls
                poster={video.thumbnailUrl || undefined}
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  if (video.lastPositionSeconds > 0 && el.currentTime === 0) {
                    el.currentTime = video.lastPositionSeconds;
                  }
                  if (Number.isFinite(el.duration) && el.duration > 0 && !video.duration) {
                    applyLocalPlaybackPreview(el.currentTime, el.duration);
                  }
                }}
                onTimeUpdate={(e) => {
                  const el = e.currentTarget;
                  applyLocalPlaybackPreview(el.currentTime, el.duration);
                  if (Math.abs(el.currentTime - lastSyncedPosRef.current) >= 5) {
                    syncPositionToServer(el.currentTime, el.duration);
                  }
                }}
                onSeeked={(e) => {
                  const el = e.currentTarget;
                  applyLocalPlaybackPreview(el.currentTime, el.duration);
                  syncPositionToServer(el.currentTime, el.duration);
                }}
                onPause={(e) => {
                  const el = e.currentTarget;
                  if (el.currentTime > 0) {
                    applyLocalPlaybackPreview(el.currentTime, el.duration);
                    syncPositionToServer(el.currentTime, el.duration);
                  }
                }}
                onEnded={(e) => {
                  const dur = e.currentTarget.duration || 0;
                  applyLocalPlaybackPreview(dur, dur);
                  syncPositionToServer(dur, dur, true);
                }}
                style={{ width: '100%', height: '100%' }}
              />
            </div>
          ) : getEmbedUrl(video) ? (
            <div>
              <div className="player-container">
                <iframe
                  src={getEmbedUrl(video)}
                  title={video.title}
                  allow="autoplay; fullscreen; picture-in-picture"
                  allowFullScreen
                  style={{ width: '100%', height: '100%', border: 0 }}
                />
              </div>
              <div className="alert alert-info" style={{ marginTop: 12 }}>
                <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Embedded {getPlatformLabel(video.platform)} player loaded. Automatic playback
                  position tracking is not exposed by this external player; update your progress
                  manually on the right.
                </span>
              </div>
            </div>
          ) : (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="thumb-wrapper">
                {video.thumbnailUrl ? (
                  <img src={video.thumbnailUrl} alt={video.title} className="thumb-img" />
                ) : (
                  <div
                    className="thumb-placeholder"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <Globe size={44} />
                    <span style={{ fontSize: '0.95rem', fontWeight: 600 }}>
                      {getHostname(video.originalUrl) || getPlatformLabel(video.platform)}
                    </span>
                  </div>
                )}
              </div>
              <div style={{ padding: 16 }}>
                <div className="alert alert-info" style={{ marginBottom: 12 }}>
                  <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Automatic playback position tracking is not available on external websites. Open
                    the video in a new tab and update your watch progress manually.
                  </span>
                </div>
                <a
                  href={video.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                >
                  <ExternalLink size={16} />
                  Watch on {getHostname(video.originalUrl) || getPlatformLabel(video.platform)}
                </a>
              </div>
            </div>
          )}

          {playerNotice && (
            <div className="alert alert-info">
              <Info size={18} style={{ flexShrink: 0 }} />
              <span>{playerNotice}</span>
            </div>
          )}

          {/* Notes Section */}
          <div className="card">
            <h2 className="section-title" style={{ marginBottom: 14 }}>
              Personal Notes ({sortedNotes.length})
            </h2>

            <form onSubmit={handleAddNote} style={{ marginBottom: 18 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="note-content">
                  Add a note
                </label>
                <textarea
                  id="note-content"
                  className="textarea"
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Write key takeaways, insights, or study notes..."
                />
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ width: 170 }}>
                  <input
                    type="text"
                    className="input"
                    value={noteTimestamp}
                    onChange={(e) => setNoteTimestamp(e.target.value)}
                    placeholder="Timestamp (e.g. 2:45)"
                  />
                </div>
                {(video.platform === 'youtube' || video.platform === 'direct') && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCaptureCurrentTime}
                  >
                    <Clock size={14} />
                    Use player time
                  </button>
                )}
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={addingNote}
                  style={{ marginLeft: 'auto' }}
                >
                  <MessageSquarePlus size={16} />
                  {addingNote ? 'Adding...' : 'Add Note'}
                </button>
              </div>

              {noteError && (
                <div className="alert alert-error" style={{ marginTop: 10 }}>
                  <AlertCircle size={16} />
                  <span>{noteError}</span>
                </div>
              )}
            </form>

            {sortedNotes.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.9rem' }}>
                No notes yet. Add your first timestamped note above.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {sortedNotes.map((note) => {
                  const isEditing = editingNoteId === note._id;
                  return (
                    <div
                      key={note._id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      {isEditing ? (
                        <div>
                          <textarea
                            className="textarea"
                            value={editNoteContent}
                            onChange={(e) => setEditNoteContent(e.target.value)}
                            style={{ marginBottom: 8 }}
                          />
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <input
                              type="text"
                              className="input"
                              style={{ width: 150 }}
                              value={editNoteTimestamp}
                              onChange={(e) => setEditNoteTimestamp(e.target.value)}
                              placeholder="mm:ss"
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setEditingNoteId(null)}
                            >
                              <X size={14} />
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleSaveNoteEdit(note._id)}
                            >
                              <Check size={14} />
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: 6,
                              gap: 8,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {note.timestampSeconds !== null && (
                                <button
                                  type="button"
                                  className="badge badge-accent"
                                  style={{ border: 'none', cursor: 'pointer' }}
                                  onClick={() => handleSeekToTimestamp(note.timestampSeconds)}
                                  title="Jump to timestamp"
                                >
                                  <Clock size={12} />
                                  {formatDuration(note.timestampSeconds)}
                                </button>
                              )}
                              <span style={{ fontSize: '0.78rem', color: 'var(--text-subtle)' }}>
                                {formatDate(note.createdAt)}
                              </span>
                            </div>

                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                onClick={() => {
                                  setEditingNoteId(note._id);
                                  setEditNoteContent(note.content);
                                  setEditNoteTimestamp(
                                    note.timestampSeconds !== null
                                      ? formatDuration(note.timestampSeconds) || ''
                                      : ''
                                  );
                                }}
                                aria-label="Edit note"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                onClick={() => setDeletingNote(note)}
                                aria-label="Delete note"
                                style={{ color: 'var(--danger)' }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                          <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '0.92rem' }}>
                            {note.content}
                          </p>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Watch Progress + Organization */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h2 className="section-title">Watch Progress</h2>
              {watchStatus !== 'Completed' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleMarkCompleted}
                  disabled={savingMeta}
                >
                  <CheckCircle2 size={15} color="var(--success)" />
                  Mark Completed
                </button>
              )}
            </div>

            <div className="progress-track" style={{ height: 10, marginBottom: 10 }}>
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.84rem',
                color: 'var(--text-muted)',
                marginBottom: 14,
              }}
            >
              <span>Status: {watchStatus}</span>
              <span>
                {progress}%
                {video.lastPositionSeconds > 0
                  ? ` (Last pos: ${formatDuration(video.lastPositionSeconds)})`
                  : ''}
              </span>
            </div>

            <form onSubmit={handleSaveDetails}>
              <div className="form-group">
                <label className="form-label" htmlFor="detail-status">
                  Watch Status
                </label>
                <select
                  id="detail-status"
                  className="select"
                  value={watchStatus}
                  onChange={(e) => {
                    const next = e.target.value;
                    setWatchStatus(next);
                    if (next === 'Completed') setProgress(100);
                    if (next === 'Not Started') setProgress(0);
                  }}
                >
                  <option value="Not Started">Not Started</option>
                  <option value="Currently Watching">Currently Watching</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="detail-progress">
                  Manual Progress ({progress}%)
                </label>
                <input
                  id="detail-progress"
                  type="range"
                  min={0}
                  max={100}
                  value={progress}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setProgress(val);
                    if (val === 100) setWatchStatus('Completed');
                    else if (val > 0 && watchStatus === 'Not Started') {
                      setWatchStatus('Currently Watching');
                    }
                  }}
                />
              </div>

              <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '16px 0' }} />

              <h2 className="section-title" style={{ marginBottom: 12 }}>
                Details & Organization
              </h2>

              <div className="form-group">
                <label className="form-label" htmlFor="detail-title">
                  Title
                </label>
                <input
                  id="detail-title"
                  type="text"
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="detail-collection">
                  Collection
                </label>
                <select
                  id="detail-collection"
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

              <div className="form-group">
                <label className="form-label">Tags</label>
                <TagInput tags={tags} onChange={setTags} />
              </div>

              {error && (
                <div className="alert alert-error" style={{ marginBottom: 12 }}>
                  <AlertCircle size={16} />
                  <span>{error}</span>
                </div>
              )}

              {saveMessage && (
                <div className="alert alert-success" style={{ marginBottom: 12 }}>
                  <CheckCircle2 size={16} />
                  <span>{saveMessage}</span>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={savingMeta}
              >
                {savingMeta ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deletingNote)}
        title="Delete Note"
        message="Are you sure you want to delete this personal note?"
        loading={actionLoading}
        onCancel={() => setDeletingNote(null)}
        onConfirm={handleConfirmDeleteNote}
      />

      <ConfirmDialog
        open={deletingVideoOpen}
        title="Delete Video"
        message={`Remove "${video.title}" and all of its notes permanently?`}
        loading={actionLoading}
        onCancel={() => setDeletingVideoOpen(false)}
        onConfirm={handleConfirmDeleteVideo}
      />
    </div>
  );
}
