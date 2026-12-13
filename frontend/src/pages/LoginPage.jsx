import React, { useState } from 'react';
import { Lock, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const SAMPLE_ACCOUNTS = [
  { label: 'Student (24RP0101)', email: 'student1@rpmusanze.ac.rw', pass: 'Student123!' },
  { label: 'Lecturer (ICT)', email: 'lecturer.ict@rpmusanze.ac.rw', pass: 'Lecturer123!' },
  { label: 'HOD (ICT)', email: 'hod.ict@rpmusanze.ac.rw', pass: 'Hod123!' },
  { label: 'Administrator', email: 'admin@rpmusanze.ac.rw', pass: 'Admin123!' },
];

// Set VITE_HIDE_DEMO_ACCOUNTS=true when building for a real deployment to hide the demo buttons.
const SHOW_DEMO_ACCOUNTS = import.meta.env.VITE_HIDE_DEMO_ACCOUNTS !== 'true';

export function LoginPage({ onSwitchToRegister }) {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(identifier, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <div className="brand-mark" style={{ color: '#fff' }}>RP</div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.3rem' }}>FYP Management System</h1>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              RP Musanze College • Sign in to continue
            </div>
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="login-identifier">Email or Student Registration Number (e.g., 24RP0101)</label>
            <input
              id="login-identifier"
              className="input"
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="name@rpmusanze.ac.rw or 24RP0101"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '0.5rem' }} disabled={busy}>
            <LogIn size={17} />
            <span>{busy ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>

        <div style={{ marginTop: '1.15rem', textAlign: 'center', fontSize: '0.9rem' }}>
          New student?{' '}
          <button
            type="button"
            onClick={onSwitchToRegister}
            style={{ background: 'none', border: 'none', color: 'var(--primary-action)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
          >
            Self-register an account
          </button>
        </div>

        {SHOW_DEMO_ACCOUNTS && (
          <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.55rem' }}>
              <Lock size={13} />
              <span>Illustrative Demo Accounts (Sample Data Only)</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {SAMPLE_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setIdentifier(acc.email);
                    setPassword(acc.pass);
                  }}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
