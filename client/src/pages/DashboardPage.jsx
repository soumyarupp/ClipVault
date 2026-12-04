import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Film,
  Folder,
  PlayCircle,
  Plus,
} from 'lucide-react';
import { collectionsApi, videosApi } from '../api/client.js';
import { VideoCard } from '../components/VideoCard.jsx';
import { EditVideoModal } from '../components/EditVideoModal.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { StatsSkeleton, VideoGridSkeleton } from '../components/Skeletons.jsx';
import { EmptyState } from '../components/EmptyState.jsx';

export function DashboardPage() {
  const { openAddModal, refreshTick } = useOutletContext();
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editingVideo, setEditingVideo] = useState(null);
  const [deletingVideo, setDeletingVideo] = useState(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, colsRes] = await Promise.all([videosApi.stats(), collectionsApi.list()]);
      setStats(statsRes.data);
      setCollections(colsRes.data.collections || []);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshTick]);

  const handleToggleFavorite = async (video) => {
    try {
      await videosApi.update(video._id, { isFavorite: !video.isFavorite });
      loadDashboard();
    } catch {
      // Ignore transient error
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingVideo) return;
    setDeletingLoading(true);
    try {
      await videosApi.remove(deletingVideo._id);
      setDeletingVideo(null);
      loadDashboard();
    } finally {
      setDeletingLoading(false);
    }
  };

  const summary = stats?.summary || {
    totalVideos: 0,
    completedVideos: 0,
    currentlyWatchingVideos: 0,
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Your personal video library overview and quick access</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAddModal}>
          <Plus size={18} />
          Add Video
        </button>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 20 }}>
          {error}
        </div>
      )}

      {loading ? (
        <>
          <StatsSkeleton />
          <VideoGridSkeleton count={3} />
        </>
      ) : (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                <Film size={22} />
              </div>
              <div>
                <div className="stat-value">{summary.totalVideos}</div>
                <div className="stat-label">Total Saved Videos</div>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-icon" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
                <PlayCircle size={22} />
              </div>
              <div>
                <div className="stat-value">{summary.currentlyWatchingVideos}</div>
                <div className="stat-label">Currently Watching</div>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
                <CheckCircle2 size={22} />
              </div>
              <div>
                <div className="stat-value">{summary.completedVideos}</div>
                <div className="stat-label">Completed Videos</div>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-icon" style={{ background: 'var(--bg-hover)', color: 'var(--text)' }}>
                <Folder size={22} />
              </div>
              <div>
                <div className="stat-value">{collections.length}</div>
                <div className="stat-label">Collections</div>
              </div>
            </div>
          </div>

          {/* Quick Access to Collections */}
          <section style={{ marginBottom: 30 }}>
            <div className="section-header">
              <h2 className="section-title">Collections</h2>
              <Link to="/collections" className="btn btn-ghost btn-sm">
                Manage Collections
              </Link>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {collections.map((col) => (
                <Link
                  key={col._id}
                  to={`/videos?collectionId=${col._id}`}
                  className="card"
                  style={{
                    padding: '10px 14px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 10,
                    borderRadius: 12,
                  }}
                >
                  <Folder size={16} color="var(--accent)" />
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{col.name}</span>
                  <span className="badge">{col.videoCount}</span>
                </Link>
              ))}
            </div>
          </section>

          {/* Recently Watched */}
          <section style={{ marginBottom: 30 }}>
            <div className="section-header">
              <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={18} color="var(--warning)" />
                Recently Watched
              </h2>
              <Link to="/videos?watchStatus=Currently+Watching" className="btn btn-ghost btn-sm">
                View Watching
              </Link>
            </div>

            {stats?.recentlyWatched?.length > 0 ? (
              <div className="video-grid">
                {stats.recentlyWatched.map((video) => (
                  <VideoCard
                    key={video._id}
                    video={video}
                    onToggleFavorite={handleToggleFavorite}
                    onEdit={setEditingVideo}
                    onDelete={setDeletingVideo}
                    onTagClick={(tag) => navigate(`/videos?tags=${encodeURIComponent(tag)}`)}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={PlayCircle}
                title="No watch activity yet"
                description="Open a saved video and update your progress or watch it in the embedded player to see it here."
              />
            )}
          </section>

          {/* Recently Added */}
          <section>
            <div className="section-header">
              <h2 className="section-title">Recently Added</h2>
              <Link to="/videos" className="btn btn-ghost btn-sm">
                View All Videos
              </Link>
            </div>

            {stats?.recentlyAdded?.length > 0 ? (
              <div className="video-grid">
                {stats.recentlyAdded.map((video) => (
                  <VideoCard
                    key={video._id}
                    video={video}
                    onToggleFavorite={handleToggleFavorite}
                    onEdit={setEditingVideo}
                    onDelete={setDeletingVideo}
                    onTagClick={(tag) => navigate(`/videos?tags=${encodeURIComponent(tag)}`)}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Film}
                title="Your library is empty"
                description="Save your first YouTube, Vimeo, or web video to start building your personal library."
                action={
                  <button type="button" className="btn btn-primary" onClick={openAddModal}>
                    <Plus size={18} />
                    Add Your First Video
                  </button>
                }
              />
            )}
          </section>
        </>
      )}

      <EditVideoModal
        video={editingVideo}
        onClose={() => setEditingVideo(null)}
        onUpdated={loadDashboard}
      />

      <ConfirmDialog
        open={Boolean(deletingVideo)}
        title="Delete Video"
        message={`Are you sure you want to remove "${deletingVideo?.title}" from your library? This will also delete its personal notes.`}
        loading={deletingLoading}
        onCancel={() => setDeletingVideo(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
