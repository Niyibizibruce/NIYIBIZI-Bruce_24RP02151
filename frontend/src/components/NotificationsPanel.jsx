import React from 'react';

export function NotificationsPanel({ notifications, onMarkRead }) {
  return (
    <div className="card">
      <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>Notifications</h1>
      {notifications.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)' }}>No notifications yet.</p>
      ) : (
        notifications.map((n) => (
          <div
            key={n.id}
            style={{
              padding: '0.85rem',
              border: '1px solid var(--border-color)',
              borderRadius: 8,
              marginBottom: '0.6rem',
              background: n.is_read ? '#fff' : '#F3F6F3',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: '1rem',
            }}
          >
            <div>
              <div style={{ fontWeight: 600 }}>{n.title}</div>
              <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{n.message}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                {n.created_at}
              </div>
            </div>
            {!n.is_read && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onMarkRead(n.id)}
              >
                Mark read
              </button>
            )}
          </div>
        ))
      )}
    </div>
  );
}
