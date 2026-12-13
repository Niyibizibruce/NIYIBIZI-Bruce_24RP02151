import React, { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function RegisterPage({ onSwitchToLogin }) {
  const { registerStudent } = useAuth();
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState({
    full_name: '',
    registration_number: '',
    email: '',
    department_id: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch('/departments')
      .then((res) => {
        setDepartments(res.departments || []);
        if (res.departments?.length) {
          setForm((prev) => ({ ...prev, department_id: String(res.departments[0].id) }));
        }
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await registerStudent({
        ...form,
        department_id: Number(form.department_id),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.3rem' }}>Student Self-Registration</h1>
        <p style={{ margin: '0 0 1.25rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          Register with your official college format (<code>2xRP</code> followed by 4+ digits, e.g. <code>24RP0101</code> or <code>24RP012345</code>).
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="reg-name">Full Name</label>
            <input
              id="reg-name"
              className="input"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="reg-number">Registration Number (2xRP + 4 or more digits)</label>
            <input
              id="reg-number"
              className="input"
              placeholder="24RP0101"
              value={form.registration_number}
              onChange={(e) => setForm({ ...form, registration_number: e.target.value.toUpperCase() })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="reg-dept">Department</label>
            <select
              id="reg-dept"
              className="select"
              value={form.department_id}
              onChange={(e) => setForm({ ...form, department_id: e.target.value })}
              required
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="reg-email">Institutional Email</label>
            <input
              id="reg-email"
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="reg-password">Password (min 6 characters)</label>
            <input
              id="reg-password"
              className="input"
              type="password"
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
            <UserPlus size={17} />
            <span>{busy ? 'Creating Account...' : 'Create Student Account'}</span>
          </button>
        </form>

        <div style={{ marginTop: '1rem', textAlign: 'center', fontSize: '0.9rem' }}>
          Already registered?{' '}
          <button
            type="button"
            onClick={onSwitchToLogin}
            style={{ background: 'none', border: 'none', color: 'var(--primary-action)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
}
