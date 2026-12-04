import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { AlertCircle, Check, Edit2, Folder, Plus, Trash2, X } from 'lucide-react';
import { collectionsApi } from '../api/client.js';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { EmptyState } from '../components/EmptyState.jsx';

export function CollectionsPage() {
  const { refreshTick } = useOutletContext();

  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingCol, setDeletingCol] = useState(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

  const loadCollections = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await collectionsApi.list();
      setCollections(res.data.collections || []);
    } catch (err) {
      setError(err.message || 'Failed to load collections.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCollections();
  }, [loadCollections, refreshTick]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError('');
    try {
      await collectionsApi.create({ name: newName.trim(), description: newDesc.trim() });
      setNewName('');
      setNewDesc('');
      loadCollections();
    } catch (err) {
      setError(err.message || 'Could not create collection.');
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (col) => {
    setEditingId(col._id);
    setEditName(col.name);
    setEditDesc(col.description || '');
    setError('');
  };

  const handleSaveEdit = async (col) => {
    if (!editName.trim()) return;
    setSavingEdit(true);
    setError('');
    try {
      const payload = col.isDefault
        ? { description: editDesc.trim() }
        : { name: editName.trim(), description: editDesc.trim() };
      await collectionsApi.update(col._id, payload);
      setEditingId(null);
      loadCollections();
    } catch (err) {
      setError(err.message || 'Could not update collection.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCol) return;
    setDeletingLoading(true);
    setError('');
    try {
      await collectionsApi.remove(deletingCol._id);
      setDeletingCol(null);
      loadCollections();
    } catch (err) {
      setError(err.message || 'Could not delete collection.');
    } finally {
      setDeletingLoading(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Collections</h1>
          <p className="page-subtitle">Organize your saved videos into topic folders</p>
        </div>
      </div>

      {/* Create Collection Card */}
      <form className="card" style={{ marginBottom: 24 }} onSubmit={handleCreate}>
        <h2 className="section-title" style={{ marginBottom: 14 }}>
          Create New Collection
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 12,
            alignItems: 'end',
          }}
        >
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="new-col-name">
              Collection Name
            </label>
            <input
              id="new-col-name"
              type="text"
              className="input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. System Design, React Talks"
              required
            />
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="new-col-desc">
              Description (optional)
            </label>
            <input
              id="new-col-desc"
              type="text"
              className="input"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description..."
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={creating || !newName.trim()}>
            <Plus size={18} />
            {creating ? 'Creating...' : 'Create Collection'}
          </button>
        </div>
      </form>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 18 }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="video-grid">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="card">
              <div className="skeleton" style={{ height: 22, width: '55%', marginBottom: 10 }} />
              <div className="skeleton" style={{ height: 14, width: '80%' }} />
            </div>
          ))}
        </div>
      ) : collections.length === 0 ? (
        <EmptyState
          icon={Folder}
          title="No collections found"
          description="Create your first collection above."
        />
      ) : (
        <div className="video-grid">
          {collections.map((col) => {
            const isEditing = editingId === col._id;
            return (
              <div key={col._id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {isEditing ? (
                  <>
                    <div className="form-group" style={{ marginBottom: 6 }}>
                      <label className="form-label">Name</label>
                      <input
                        type="text"
                        className="input"
                        value={editName}
                        disabled={col.isDefault}
                        onChange={(e) => setEditName(e.target.value)}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 6 }}>
                      <label className="form-label">Description</label>
                      <input
                        type="text"
                        className="input"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setEditingId(null)}
                        disabled={savingEdit}
                      >
                        <X size={14} />
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveEdit(col)}
                        disabled={savingEdit}
                      >
                        <Check size={14} />
                        Save
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <Folder size={20} color="var(--accent)" style={{ flexShrink: 0 }} />
                        <h3
                          style={{
                            margin: 0,
                            fontSize: '1.05rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {col.name}
                        </h3>
                      </div>
                      <span className="badge badge-accent">
                        {col.videoCount} {col.videoCount === 1 ? 'video' : 'videos'}
                      </span>
                    </div>

                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem', minHeight: 20 }}>
                      {col.description || (col.isDefault ? 'Default collection for uncategorized videos.' : 'No description')}
                    </p>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginTop: 'auto',
                        paddingTop: 10,
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <Link to={`/videos?collectionId=${col._id}`} className="btn btn-secondary btn-sm">
                        Open Videos
                      </Link>

                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => startEdit(col)}
                          title="Edit collection"
                          aria-label={`Edit ${col.name}`}
                        >
                          <Edit2 size={16} />
                        </button>
                        {!col.isDefault && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => setDeletingCol(col)}
                            title="Delete collection"
                            aria-label={`Delete ${col.name}`}
                            style={{ color: 'var(--danger)' }}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingCol)}
        title="Delete Collection"
        message={`Delete "${deletingCol?.name}"? Any videos inside (${deletingCol?.videoCount || 0}) will be safely moved to "Uncategorized".`}
        loading={deletingLoading}
        onCancel={() => setDeletingCol(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
