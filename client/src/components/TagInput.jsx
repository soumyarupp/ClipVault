import { useState } from 'react';
import { Plus, X } from 'lucide-react';

export function TagInput({ tags, onChange, placeholder = 'Add a tag and press Enter...' }) {
  const [input, setInput] = useState('');
  const [hint, setHint] = useState('');

  const addTag = (raw) => {
    const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!cleaned) return;
    if (cleaned.length > 40) {
      setHint('Tags must be 40 characters or fewer.');
      return;
    }
    if (tags.includes(cleaned)) {
      setHint(`Tag "${cleaned}" is already added.`);
      setInput('');
      return;
    }
    if (tags.length >= 25) {
      setHint('Maximum 25 tags allowed per video.');
      return;
    }
    setHint('');
    onChange([...tags, cleaned]);
    setInput('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(input);
    } else if (e.key === 'Backspace' && !input && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  };

  const removeTag = (tagToRemove) => {
    setHint('');
    onChange(tags.filter((t) => t !== tagToRemove));
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          type="text"
          className="input"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (hint) setHint('');
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => addTag(input)}
          disabled={!input.trim()}
        >
          <Plus size={16} />
          Add
        </button>
      </div>

      {hint && (
        <div style={{ color: 'var(--warning)', fontSize: '0.8rem', marginTop: 4 }}>{hint}</div>
      )}

      {tags.length > 0 && (
        <div className="tags-row" style={{ marginTop: 8 }}>
          {tags.map((tag) => (
            <span key={tag} className="tag-chip" style={{ cursor: 'default' }}>
              #{tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                aria-label={`Remove ${tag}`}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  color: 'var(--text-muted)',
                }}
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
