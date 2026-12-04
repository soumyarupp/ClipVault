import { useCallback, useEffect, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Film, Heart, Plus, RotateCcw, Search } from 'lucide-react';
import { collectionsApi, videosApi } from '../api/client.js';
import { VideoCard } from '../components/VideoCard.jsx';
import { EditVideoModal } from '../components/EditVideoModal.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { VideoGridSkeleton } from '../components/Skeletons.jsx';
import { EmptyState } from '../components/EmptyState.jsx';

export function AllVideosPage() {
  const { openAddModal, refreshTick } = useOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchInput, setSearchInput] = useState(searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get('search') || '');
  const [collectionId, setCollectionId] = useState(searchParams.get('collectionId') || '');
  const [watchStatus, setWatchStatus] = useState(searchParams.get('watchStatus') || '');
  const [selectedTags, setSelectedTags] = useState(() => {
    const raw = searchParams.get('tags');
    return raw ? raw.split(',').map((t) => t.trim()).filter(Boolean) : [];
  });
  const [favoriteOnly, setFavoriteOnly] = useState(searchParams.get('favorite') === 'true');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [page, setPage] = useState(Number(searchParams.get('page')) || 1);

  const [collections, setCollections] = useState([]);
  const [videos, setVideos] = useState([]);
  const [availableTags, setAvailableTags] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editingVideo, setEditingVideo] = useState(null);
  const [deletingVideo, setDeletingVideo] = useState(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

  // Sync URL params -> state when user navigates from Dashboard/Collections links
  useEffect(() => {
    setCollectionId(searchParams.get('collectionId') || '');
    setWatchStatus(searchParams.get('watchStatus') || '');
    const rawTags = searchParams.get('tags');
    setSelectedTags(rawTags ? rawTags.split(',').map((t) => t.trim()).filter(Boolean) : []);
  }, [searchParams]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    collectionsApi
      .list()
      .then((res) => setCollections(res.data.collections || []))
      .catch(() => {});
  }, [refreshTick]);

  const fetchVideos = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await videosApi.list({
        search: debouncedSearch,
        collectionId,
        watchStatus,
        tags: selectedTags,
        favorite: favoriteOnly ? 'true' : '',
        sort,
        page,
        limit: 12,
      });
      setVideos(res.data.items || []);
      setAvailableTags(res.data.availableTags || []);
      setPagination(res.meta?.pagination || { page: 1, totalPages: 1, totalItems: 0 });
    } catch (err) {
      setError(err.message || 'Failed to load videos.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, collectionId, watchStatus, selectedTags, favoriteOnly, sort, page]);

  useEffect(() => {
    fetchVideos();
  }, [fetchVideos, refreshTick]);

  const hasActiveFilters = Boolean(
    searchInput || collectionId || watchStatus || selectedTags.length > 0 || favoriteOnly || sort !== 'newest'
  );

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCollectionId('');
    setWatchStatus('');
    setSelectedTags([]);
    setFavoriteOnly(false);
    setSort('newest');
    setPage(1);
    setSearchParams({});
  };

  const toggleTag = (tag) => {
    setPage(1);
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleToggleFavorite = async (video) => {
    try {
      await videosApi.update(video._id, { isFavorite: !video.isFavorite });
      fetchVideos();
    } catch {
      // ignore
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingVideo) return;
    setDeletingLoading(true);
    try {
      await videosApi.remove(deletingVideo._id);
      setDeletingVideo(null);
      fetchVideos();
    } finally {
      setDeletingLoading(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">All Videos</h1>
          <p className="page-subtitle">
            {pagination.totalItems} {pagination.totalItems === 1 ? 'video' : 'videos'} in your library
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAddModal}>
          <Plus size={18} />
          Add Video
        </button>
      </div>

      {/* Discovery Filter Bar */}
      <div className="filters-bar">
        <div className="filters-row">
          <div style={{ position: 'relative' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-subtle)',
              }}
            />
            <input
              type="text"
              className="input"
              style={{ paddingLeft: 36 }}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by title, tags, or creator..."
            />
          </div>

          <select
            className="select"
            value={collectionId}
            onChange={(e) => {
              setCollectionId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by collection"
          >
            <option value="">All Collections</option>
            {collections.map((col) => (
              <option key={col._id} value={col._id}>
                {col.name} ({col.videoCount})
              </option>
            ))}
          </select>

          <select
            className="select"
            value={watchStatus}
            onChange={(e) => {
              setWatchStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by watch status"
          >
            <option value="">All Watch Statuses</option>
            <option value="Not Started">Not Started</option>
            <option value="Currently Watching">Currently Watching</option>
            <option value="Completed">Completed</option>
          </select>

          <select
            className="select"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            aria-label="Sort videos"
          >
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="title">Sort: Title (A–Z)</option>
            <option value="recentlyUpdated">Sort: Recently Updated</option>
          </select>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`btn ${favoriteOnly ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setFavoriteOnly((f) => !f);
                setPage(1);
              }}
              title="Filter favorites"
            >
              <Heart size={15} fill={favoriteOnly ? 'currentColor' : 'none'} />
              Favorites
            </button>

            {hasActiveFilters && (
              <button type="button" className="btn btn-ghost" onClick={clearFilters}>
                <RotateCcw size={15} />
                Clear
              </button>
            )}
          </div>
        </div>

        {availableTags.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              Tags:
            </span>
            {availableTags.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  className={`tag-chip ${active ? 'active' : ''}`}
                  onClick={() => toggleTag(tag)}
                >
                  #{tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 18 }}>
          {error}
        </div>
      )}

      {loading ? (
        <VideoGridSkeleton count={6} />
      ) : videos.length === 0 ? (
        <EmptyState
          icon={Film}
          title={hasActiveFilters ? 'No matching videos found' : 'No saved videos yet'}
          description={
            hasActiveFilters
              ? 'Try adjusting or clearing your search and filter criteria.'
              : 'Paste a video URL to save your first video into ClipVault.'
          }
          action={
            hasActiveFilters ? (
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                <RotateCcw size={16} />
                Clear Filters
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={openAddModal}>
                <Plus size={16} />
                Add Video
              </button>
            )
          }
        />
      ) : (
        <>
          <div className="video-grid">
            {videos.map((video) => (
              <VideoCard
                key={video._id}
                video={video}
                onToggleFavorite={handleToggleFavorite}
                onEdit={setEditingVideo}
                onDelete={setDeletingVideo}
                onTagClick={toggleTag}
              />
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <div className="pagination">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!pagination.hasPrevPage}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
                Previous
              </button>
              <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!pagination.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}

      <EditVideoModal
        video={editingVideo}
        onClose={() => setEditingVideo(null)}
        onUpdated={fetchVideos}
      />

      <ConfirmDialog
        open={Boolean(deletingVideo)}
        title="Delete Video"
        message={`Delete "${deletingVideo?.title}" permanently? Its personal notes will also be removed.`}
        loading={deletingLoading}
        onCancel={() => setDeletingVideo(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
