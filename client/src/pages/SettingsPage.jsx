import { useState } from 'react';
import { AlertCircle, CheckCircle2, LogOut, Moon, Sun, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { formatDate } from '../utils/format.js';

export function SettingsPage() {
  const { user, updateProfile, logout } = useAuth();
  const { theme, setTheme } = useTheme();

  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateProfile({ name: name.trim(), themePreference: theme });
      setSuccess('Settings updated successfully.');
    } catch (err) {
      setError(err.message || 'Could not update settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleThemeSelect = async (nextTheme) => {
    setTheme(nextTheme);
    try {
      await updateProfile({ themePreference: nextTheme });
    } catch {
      // Theme is already persisted locally
    }
  };

  return (
    <div style={{ maxWidth: 680 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">User Settings</h1>
          <p className="page-subtitle">Manage your account profile and appearance</p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <User size={20} color="var(--accent)" />
          <h2 className="section-title">Account Profile</h2>
        </div>

        <form onSubmit={handleSaveProfile}>
          <div className="form-group">
            <label className="form-label" htmlFor="settings-name">
              Display Name
            </label>
            <input
              id="settings-name"
              type="text"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="settings-email">
              Email Address
            </label>
            <input
              id="settings-email"
              type="email"
              className="input"
              value={user?.email || ''}
              disabled
            />
          </div>

          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 0 }}>
            Member since {formatDate(user?.createdAt)}
          </p>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 12 }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="alert alert-success" style={{ marginBottom: 12 }}>
              <CheckCircle2 size={16} />
              <span>{success}</span>
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h2 className="section-title" style={{ marginBottom: 12 }}>
          Appearance
        </h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => handleThemeSelect('dark')}
          >
            <Moon size={16} />
            Dark Theme
          </button>
          <button
            type="button"
            className={`btn ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => handleThemeSelect('light')}
          >
            <Sun size={16} />
            Light Theme
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title" style={{ marginBottom: 8 }}>
          Session
        </h2>
        <p style={{ margin: '0 0 14px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          Sign out of your current ClipVault session on this browser.
        </p>
        <button type="button" className="btn btn-danger" onClick={logout}>
          <LogOut size={16} />
          Sign Out
        </button>
      </div>
    </div>
  );
}
