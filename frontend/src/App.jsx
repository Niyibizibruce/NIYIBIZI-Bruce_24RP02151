import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { StudentDashboard } from './pages/StudentDashboard.jsx';
import { LecturerDashboard } from './pages/LecturerDashboard.jsx';
import { HodDashboard } from './pages/HodDashboard.jsx';
import { AdminDashboard } from './pages/AdminDashboard.jsx';

function AppRouter() {
  const { user, loading } = useAuth();
  const [authView, setAuthView] = useState('login');

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-secondary)' }}>
        Loading RP Musanze FYP Management System...
      </div>
    );
  }

  if (!user) {
    return authView === 'register' ? (
      <RegisterPage onSwitchToLogin={() => setAuthView('login')} />
    ) : (
      <LoginPage onSwitchToRegister={() => setAuthView('register')} />
    );
  }

  switch (user.role) {
    case 'STUDENT':
      return <StudentDashboard />;
    case 'LECTURER':
      return <LecturerDashboard />;
    case 'HOD':
      return <HodDashboard />;
    case 'ADMIN':
      return <AdminDashboard />;
    default:
      return <LoginPage onSwitchToRegister={() => setAuthView('register')} />;
  }
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
