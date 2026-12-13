import React, { useState } from 'react';
import {
  LayoutDashboard,
  User,
  FileText,
  CheckSquare,
  MessageSquare,
  Bell,
  FolderKanban,
  ClipboardCheck,
  ShieldAlert,
  Search,
  Gavel,
  BarChart3,
  Users,
  Building2,
  Settings,
  ScrollText,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const NAV_BY_ROLE = {
  STUDENT: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'profile', label: 'My Profile', icon: User },
    { id: 'proposal', label: 'My FYP Proposal', icon: FileText },
    { id: 'progress', label: 'Project Progress', icon: CheckSquare },
    { id: 'feedback', label: 'Feedback', icon: MessageSquare },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ],
  LECTURER: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'assigned', label: 'Assigned Projects', icon: FolderKanban },
    { id: 'supervision', label: 'Supervision', icon: Users },
    { id: 'checklist', label: 'Completion Checklist', icon: ClipboardCheck },
    { id: 'progress', label: 'Student Progress', icon: BarChart3 },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ],
  HOD: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'projects', label: 'Department Projects', icon: FolderKanban },
    { id: 'reviews', label: 'Project Reviews', icon: ClipboardCheck },
    { id: 'duplicates', label: 'Duplicate Detection', icon: ShieldAlert },
    { id: 'search', label: 'Student/Project Search', icon: Search },
    { id: 'decisions', label: 'Decisions', icon: Gavel },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ],
  ADMIN: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'accounts', label: 'User Accounts', icon: Users },
    { id: 'students', label: 'Students', icon: User },
    { id: 'lecturers', label: 'Lecturers', icon: ClipboardCheck },
    { id: 'hods', label: 'HOD Accounts', icon: Gavel },
    { id: 'departments', label: 'Departments', icon: Building2 },
    { id: 'settings', label: 'System Settings', icon: Settings },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText },
  ],
};

export function Layout({ activeTab, onSelectTab, unreadCount = 0, children }) {
  const { user, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems = NAV_BY_ROLE[user?.role] || [];

  const handleSelect = (id) => {
    onSelectTab(id);
    setDrawerOpen(false);
  };

  return (
    <div className="app-shell">
      {drawerOpen && <div className="sidebar-backdrop" onClick={() => setDrawerOpen(false)} />}

      <aside className={`sidebar ${drawerOpen ? 'open' : ''}`} aria-label="Primary Navigation">
        <div className="sidebar-brand">
          <div className="brand-mark">RP</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: '0.95rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              RP Musanze FYP
            </div>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.72)' }}>
              {user?.role} Portal
            </div>
          </div>
          {drawerOpen && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'transparent', color: '#fff', padding: 4 }}
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? 'active' : ''}`}
                onClick={() => handleSelect(item.id)}
              >
                <Icon size={17} aria-hidden="true" />
                <span style={{ flex: 1 }}>{item.label}</span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span
                    style={{
                      background: '#86EFAC',
                      color: '#123B2B',
                      borderRadius: 999,
                      padding: '0.05rem 0.45rem',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                    }}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.15rem' }}>{user?.full_name}</div>
          <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.72)', marginBottom: '0.7rem' }}>
            {user?.department_code ? `${user.department_code} • ` : ''}
            {user?.registration_number || user?.email}
          </div>
          <button
            type="button"
            className="nav-item"
            style={{ background: 'rgba(255,255,255,0.08)' }}
            onClick={logout}
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="mobile-topbar">
          <div style={{ fontWeight: 700 }}>RP Musanze FYP</div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'var(--primary-action)', color: '#fff' }}
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu size={18} />
            <span>Menu</span>
          </button>
        </header>

        <main className="workspace-content">{children}</main>
      </div>
    </div>
  );
}
