export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="empty-state">
      {Icon && (
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            display: 'grid',
            placeItems: 'center',
            margin: '0 auto 14px',
          }}
        >
          <Icon size={24} />
        </div>
      )}
      <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>{title}</h3>
      <p style={{ margin: '0 auto 18px', maxWidth: 420, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
        {description}
      </p>
      {action}
    </div>
  );
}
