export function VideoGridSkeleton({ count = 6 }) {
  return (
    <div className="video-grid">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="video-card">
          <div className="skeleton" style={{ aspectRatio: '16 / 9', borderRadius: 0 }} />
          <div className="video-card-body">
            <div className="skeleton" style={{ height: 18, width: '85%' }} />
            <div className="skeleton" style={{ height: 14, width: '55%' }} />
            <div style={{ display: 'flex', gap: 6 }}>
              <div className="skeleton" style={{ height: 22, width: 64 }} />
              <div className="skeleton" style={{ height: 22, width: 54 }} />
            </div>
            <div className="skeleton" style={{ height: 6, width: '100%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StatsSkeleton() {
  return (
    <div className="stats-grid">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="stat-card">
          <div className="skeleton" style={{ width: 44, height: 44, borderRadius: 12 }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ height: 24, width: 48, marginBottom: 6 }} />
            <div className="skeleton" style={{ height: 14, width: 110 }} />
          </div>
        </div>
      ))}
    </div>
  );
}
