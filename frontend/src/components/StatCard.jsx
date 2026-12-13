import React from 'react';

export function StatCard({ label, value, icon: Icon, hint }) {
  return (
    <div className="stat-card">
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>{hint}</div>}
      </div>
      {Icon && (
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 10,
            background: '#ECFDF3',
            color: 'var(--primary-action)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Icon size={20} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
