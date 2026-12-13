import React, { useEffect, useState } from 'react';
import { Building2, ScrollText, Settings, UserPlus, Users } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { Layout } from '../components/Layout.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { ConfirmModal } from '../components/ConfirmModal.jsx';

export function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [settings, setSettings] = useState({});
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const [newUser, setNewUser] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'LECTURER',
    department_id: '',
  });
  const [newDept, setNewDept] = useState({ code: '', name: '', description: '' });

  const [regModal, setRegModal] = useState({ open: false, user: null });
  const [newRegNo, setNewRegNo] = useState('');
  const [regReason, setRegReason] = useState('');

  async function loadAll() {
    const [uRes, dRes, aRes, sRes] = await Promise.all([
      apiFetch('/admin/users'),
      apiFetch('/admin/departments'),
      apiFetch('/admin/audit-logs?limit=80'),
      apiFetch('/admin/settings'),
    ]);
    setUsers(uRes.users || []);
    const depts = dRes.departments || [];
    setDepartments(depts);
    if (depts.length && !newUser.department_id) {
      setNewUser((prev) => ({ ...prev, department_id: String(depts[0].id) }));
    }
    setAuditLogs(aRes.logs || []);
    setSettings(Object.fromEntries((sRes.settings || []).map((s) => [s.setting_key, s.setting_value])));
  }

  useEffect(() => {
    loadAll().catch((err) => setFeedback({ type: 'error', text: err.message }));
  }, []);

  async function handleCreateUser(e) {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        body: {
          ...newUser,
          department_id: newUser.role === 'ADMIN' ? null : Number(newUser.department_id),
        },
      });
      setFeedback({ type: 'success', text: `Created ${newUser.role} account for ${newUser.full_name}.` });
      setNewUser({ ...newUser, full_name: '', email: '', password: '' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function toggleUserStatus(u) {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/admin/users/${u.id}/status`, {
        method: 'PATCH',
        body: { is_active: !u.is_active },
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function submitRegCorrection() {
    if (!regModal.user) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/admin/users/${regModal.user.id}/registration-number`, {
        method: 'PATCH',
        body: { registration_number: newRegNo, reason: regReason },
      });
      setFeedback({ type: 'success', text: `Updated registration number for ${regModal.user.full_name}.` });
      setRegModal({ open: false, user: null });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleCreateDept(e) {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/admin/departments', { method: 'POST', body: newDept });
      setNewDept({ code: '', name: '', description: '' });
      setFeedback({ type: 'success', text: 'Department created.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/admin/settings', { method: 'PUT', body: { settings } });
      setFeedback({ type: 'success', text: 'System settings saved.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  const roleFilterMap = {
    students: 'STUDENT',
    lecturers: 'LECTURER',
    hods: 'HOD',
  };
  const filteredUsers = roleFilterMap[activeTab]
    ? users.filter((u) => u.role === roleFilterMap[activeTab])
    : users;

  return (
    <Layout activeTab={activeTab} onSelectTab={setActiveTab}>
      {feedback.text && (
        <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {feedback.text}
        </div>
      )}

      {activeTab === 'dashboard' && (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">System Administration Dashboard</h1>
              <p className="page-subtitle">
                Manage Lecturer and HOD accounts, institutional departments, settings, and audit logs.
              </p>
            </div>
          </div>

          <div className="stats-grid">
            <StatCard label="Total Accounts" value={users.length} icon={Users} />
            <StatCard label="Students (Self-Registered)" value={users.filter((u) => u.role === 'STUDENT').length} />
            <StatCard label="Lecturers & HODs" value={users.filter((u) => ['LECTURER', 'HOD'].includes(u.role)).length} />
            <StatCard label="Departments" value={departments.length} icon={Building2} />
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Recent Audit Events</h2>
            {renderAuditTable(auditLogs.slice(0, 10))}
          </div>
        </>
      )}

      {['accounts', 'students', 'lecturers', 'hods'].includes(activeTab) && (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">
                {activeTab === 'students'
                  ? 'Student Accounts'
                  : activeTab === 'lecturers'
                  ? 'Lecturer Accounts'
                  : activeTab === 'hods'
                  ? 'Head of Department (HOD) Accounts'
                  : 'User Account Management'}
              </h1>
              <p className="page-subtitle">
                Administrators create Lecturer and HOD accounts (FR-02). Students self-register via the login portal.
              </p>
            </div>
          </div>

          {activeTab !== 'students' && (
            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>Create Lecturer or HOD Account</h2>
              <form onSubmit={handleCreateUser}>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="adm-name">Full Name</label>
                    <input
                      id="adm-name"
                      className="input"
                      value={newUser.full_name}
                      onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="adm-email">Email</label>
                    <input
                      id="adm-email"
                      className="input"
                      type="email"
                      value={newUser.email}
                      onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="adm-role">Role</label>
                    <select
                      id="adm-role"
                      className="select"
                      value={newUser.role}
                      onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                    >
                      <option value="LECTURER">Lecturer</option>
                      <option value="HOD">Head of Department (HOD)</option>
                      <option value="ADMIN">Administrator</option>
                    </select>
                  </div>
                  {newUser.role !== 'ADMIN' && (
                    <div className="field">
                      <label htmlFor="adm-dept">Department</label>
                      <select
                        id="adm-dept"
                        className="select"
                        value={newUser.department_id}
                        onChange={(e) => setNewUser({ ...newUser, department_id: e.target.value })}
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="adm-pass">Initial Password</label>
                    <input
                      id="adm-pass"
                      className="input"
                      type="password"
                      minLength={6}
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">
                  <UserPlus size={16} />
                  <span>Create Account</span>
                </button>
              </form>
            </div>
          )}

          <div className="card">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Reg No / Dept</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td><strong>{u.full_name}</strong></td>
                      <td>{u.email}</td>
                      <td>{u.role}</td>
                      <td>
                        {u.registration_number ? <code>{u.registration_number}</code> : '—'}
                        {u.department_code ? ` • ${u.department_code}` : ''}
                      </td>
                      <td>
                        <span className={`badge ${u.is_active ? 'badge-approved' : 'badge-revision'}`}>
                          {u.is_active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleUserStatus(u)}>
                            {u.is_active ? 'Disable' : 'Activate'}
                          </button>
                          {u.role === 'STUDENT' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setNewRegNo(u.registration_number || '');
                                setRegReason('');
                                setRegModal({ open: true, user: u });
                              }}
                            >
                              Correct Reg No
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeTab === 'departments' && (
        <>
          <div className="card">
            <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>Departments (RP Musanze College)</h1>
            <form onSubmit={handleCreateDept} className="form-grid" style={{ alignItems: 'end', marginBottom: '1rem' }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="dept-code">Code</label>
                <input id="dept-code" className="input" value={newDept.code} onChange={(e) => setNewDept({ ...newDept, code: e.target.value })} required />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="dept-name">Department Name</label>
                <input id="dept-name" className="input" value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} required />
              </div>
              <button type="submit" className="btn btn-primary">Add Department</button>
            </form>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th>HODs</th>
                    <th>Lecturers</th>
                    <th>Projects</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((d) => (
                    <tr key={d.id}>
                      <td><strong>{d.code}</strong></td>
                      <td>{d.name}</td>
                      <td>{d.hod_count}</td>
                      <td>{d.lecturer_count}</td>
                      <td>{d.project_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeTab === 'settings' && (
        <div className="card">
          <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>System Settings</h1>
          <form onSubmit={handleSaveSettings}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="set-reg">Registration Number Regex</label>
                <input
                  id="set-reg"
                  className="input"
                  value={settings.reg_number_regex || ''}
                  onChange={(e) => setSettings({ ...settings, reg_number_regex: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="set-high">High Similarity Threshold (0–1)</label>
                <input
                  id="set-high"
                  className="input"
                  value={settings.high_similarity_threshold || ''}
                  onChange={(e) => setSettings({ ...settings, high_similarity_threshold: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="set-mod">Moderate Similarity Threshold (0–1)</label>
                <input
                  id="set-mod"
                  className="input"
                  value={settings.moderate_similarity_threshold || ''}
                  onChange={(e) => setSettings({ ...settings, moderate_similarity_threshold: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="set-year">Active Academic Year</label>
                <input
                  id="set-year"
                  className="input"
                  value={settings.academic_year || ''}
                  onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary">
              <Settings size={16} />
              <span>Save System Settings</span>
            </button>
          </form>
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="card">
          <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>
            <ScrollText size={20} style={{ verticalAlign: 'middle', marginRight: 8 }} />
            Audit Logs
          </h1>
          {renderAuditTable(auditLogs)}
        </div>
      )}

      <ConfirmModal
        open={regModal.open}
        title="Controlled Registration Number Correction (Section 14.1)"
        description={`Updating registration number for ${regModal.user?.full_name}. All changes are permanently audited.`}
        confirmLabel="Update Registration Number"
        onCancel={() => setRegModal({ open: false, user: null })}
        onConfirm={submitRegCorrection}
      >
        <div className="field">
          <label htmlFor="corr-reg">New Registration Number (2xRP + 4+ digits)</label>
          <input
            id="corr-reg"
            className="input"
            value={newRegNo}
            onChange={(e) => setNewRegNo(e.target.value.toUpperCase())}
          />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="corr-reason">Audit Reason (required)</label>
          <input
            id="corr-reason"
            className="input"
            value={regReason}
            onChange={(e) => setRegReason(e.target.value)}
            placeholder="Reason for registrar/admin correction..."
          />
        </div>
      </ConfirmModal>
    </Layout>
  );

  function renderAuditTable(rows) {
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Time (UTC)</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Summary</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id}>
                <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem' }}>{l.created_at}</td>
                <td>{l.actor_name || 'System'} ({l.actor_role})</td>
                <td><code>{l.action}</code></td>
                <td>{l.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
}
