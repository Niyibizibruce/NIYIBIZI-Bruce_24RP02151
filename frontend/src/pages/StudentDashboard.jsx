import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileText, Lock, Send, Clock, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Layout } from '../components/Layout.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { NotificationsPanel } from '../components/NotificationsPanel.jsx';

export function StudentDashboard() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [projects, setProjects] = useState([]);
  const [categories, setCategories] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'Software & Web Systems',
    academic_year: '2026-2027',
    abstract: '',
    problem_statement: '',
    objectives: '',
    methodology: '',
    keywords: '',
  });

  async function loadAll() {
    const [projRes, metaRes, notifRes] = await Promise.all([
      apiFetch('/projects/mine'),
      apiFetch('/projects/meta'),
      apiFetch('/notifications'),
    ]);
    const list = projRes.projects || [];
    setProjects(list);
    setCategories(metaRes.categories || []);
    setNotifications(notifRes.notifications || []);
    if (list.length > 0 && !selectedId) {
      populateForm(list[0]);
    }
  }

  useEffect(() => {
    loadAll().catch((err) => setFeedback({ type: 'error', text: err.message }));
  }, []);

  function populateForm(project) {
    setSelectedId(project.id);
    setForm({
      title: project.title,
      category: project.category,
      academic_year: project.academic_year,
      abstract: project.abstract,
      problem_statement: project.problem_statement,
      objectives: project.objectives,
      methodology: project.methodology,
      keywords: project.keywords || '',
    });
  }

  function startNewProposal() {
    setSelectedId(null);
    setForm({
      title: '',
      category: categories[0] || 'Software & Web Systems',
      academic_year: '2026-2027',
      abstract: '',
      problem_statement: '',
      objectives: '',
      methodology: '',
      keywords: '',
    });
    setActiveTab('proposal');
  }

  const activeProject = projects.find((p) => p.id === selectedId) || projects[0] || null;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function saveProposal(submitImmediately) {
    setFeedback({ type: '', text: '' });
    setBusy(true);
    try {
      if (selectedId) {
        await apiFetch(`/projects/${selectedId}`, { method: 'PUT', body: form });
        if (submitImmediately) {
          await apiFetch(`/projects/${selectedId}/submit`, { method: 'POST' });
        }
        setFeedback({
          type: 'success',
          text: submitImmediately ? 'Proposal updated and submitted for review.' : 'Proposal changes saved.',
        });
      } else {
        const res = await apiFetch('/projects', {
          method: 'POST',
          body: { ...form, submit_immediately: submitImmediately },
        });
        setSelectedId(res.project.id);
        setFeedback({
          type: 'success',
          text: submitImmediately ? 'Proposal submitted successfully.' : 'Proposal saved as Draft.',
        });
      }
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function markNotificationRead(id) {
    await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }

  const completedStages = activeProject ? activeProject.stages.filter((s) => s.is_completed).length : 0;
  const totalStages = activeProject ? activeProject.stages.length : 5;

  return (
    <Layout activeTab={activeTab} onSelectTab={setActiveTab} unreadCount={unreadCount}>
      {feedback.text && (
        <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {feedback.text}
        </div>
      )}

      {activeTab === 'dashboard' && (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">Student Dashboard</h1>
              <p className="page-subtitle">
                Track your Final Year Project proposal, lecturer verification stages, and HOD review status.
              </p>
            </div>
            <button type="button" className="btn btn-primary" onClick={startNewProposal}>
              <FileText size={16} />
              <span>New FYP Proposal</span>
            </button>
          </div>

          <div className="stats-grid">
            <StatCard label="My Proposals" value={projects.length} icon={FileText} />
            <StatCard
              label="Current Status"
              value={activeProject ? activeProject.status : 'None'}
              icon={Clock}
            />
            <StatCard
              label="Lecturer Stages Verified"
              value={activeProject ? `${completedStages} / ${totalStages}` : '0 / 5'}
              icon={CheckCircle2}
            />
            <StatCard label="Unread Notifications" value={unreadCount} icon={AlertTriangle} />
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>My Submitted & Draft Projects</h2>
            {projects.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)' }}>
                You have not created an FYP proposal yet. Click <strong>New FYP Proposal</strong> to begin.
              </p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Category</th>
                      <th>Supervisor</th>
                      <th>Status</th>
                      <th>Editing</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.title}</strong>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            v{p.submission_version} • {p.academic_year}
                          </div>
                        </td>
                        <td>{p.category}</td>
                        <td>{p.lecturer_name || 'Awaiting assignment'}</td>
                        <td><StatusBadge status={p.status} /></td>
                        <td>{p.is_student_editable ? 'Open for editing' : 'Locked'}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              populateForm(p);
                              setActiveTab('proposal');
                            }}
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {activeTab === 'profile' && (
        <div className="card">
          <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>My Profile</h1>
          <div className="form-grid">
            <div><strong>Full Name:</strong><div>{user.full_name}</div></div>
            <div><strong>Registration Number:</strong><div>{user.registration_number}</div></div>
            <div><strong>Email:</strong><div>{user.email}</div></div>
            <div><strong>Department:</strong><div>{user.department_code} — {user.department_name}</div></div>
          </div>
        </div>
      )}

      {activeTab === 'proposal' && (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">My FYP Proposal</h1>
              <p className="page-subtitle">
                Complete your proposal details. Editing locks automatically once forwarded to the HOD.
              </p>
            </div>
            {activeProject && <StatusBadge status={activeProject.status} />}
          </div>

          {activeProject && selectedId && !activeProject.is_student_editable && (
            <div className="alert alert-warning">
              <Lock size={18} />
              <div>
                <strong>Editing Locked:</strong> This project is currently <strong>{activeProject.status}</strong>.
                {activeProject.status === 'Revision Required'
                  ? ' Rejected projects remain locked until the Head of Department reopens them.'
                  : ' Proposals cannot be modified while awaiting or after HOD approval.'}
              </div>
            </div>
          )}

          <div className="card">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="prop-title">Project Title</label>
                <input
                  id="prop-title"
                  className="input"
                  value={form.title}
                  disabled={selectedId && activeProject && !activeProject.is_student_editable}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="prop-cat">Category</label>
                <select
                  id="prop-cat"
                  className="select"
                  value={form.category}
                  disabled={selectedId && activeProject && !activeProject.is_student_editable}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="prop-year">Academic Year</label>
                <input
                  id="prop-year"
                  className="input"
                  value={form.academic_year}
                  disabled={selectedId && activeProject && !activeProject.is_student_editable}
                  onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="prop-keywords">Keywords (comma-separated)</label>
                <input
                  id="prop-keywords"
                  className="input"
                  value={form.keywords}
                  disabled={selectedId && activeProject && !activeProject.is_student_editable}
                  onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="prop-abstract">Abstract</label>
              <textarea
                id="prop-abstract"
                className="textarea"
                value={form.abstract}
                disabled={selectedId && activeProject && !activeProject.is_student_editable}
                onChange={(e) => setForm({ ...form, abstract: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="prop-problem">Problem Statement</label>
              <textarea
                id="prop-problem"
                className="textarea"
                value={form.problem_statement}
                disabled={selectedId && activeProject && !activeProject.is_student_editable}
                onChange={(e) => setForm({ ...form, problem_statement: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="prop-objectives">Objectives</label>
              <textarea
                id="prop-objectives"
                className="textarea"
                value={form.objectives}
                disabled={selectedId && activeProject && !activeProject.is_student_editable}
                onChange={(e) => setForm({ ...form, objectives: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="prop-methodology">Methodology</label>
              <textarea
                id="prop-methodology"
                className="textarea"
                value={form.methodology}
                disabled={selectedId && activeProject && !activeProject.is_student_editable}
                onChange={(e) => setForm({ ...form, methodology: e.target.value })}
              />
            </div>

            {(!selectedId || activeProject?.is_student_editable) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => saveProposal(false)}
                >
                  Save Changes
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => saveProposal(true)}
                >
                  <Send size={16} />
                  <span>{selectedId ? 'Save & Submit / Resubmit Proposal' : 'Submit Proposal'}</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {activeTab === 'progress' && (
        <div className="card">
          <div className="page-header">
            <div>
              <h1 className="page-title">Project Progress</h1>
              <p className="page-subtitle">
                Predefined completion stages are verified exclusively by your assigned lecturer.
              </p>
            </div>
            {activeProject && <StatusBadge status={activeProject.status} />}
          </div>
          {!activeProject ? (
            <p style={{ color: 'var(--text-secondary)' }}>No active proposal found.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Stage</th>
                    <th>Description</th>
                    <th>Verification Status</th>
                    <th>Lecturer Note</th>
                  </tr>
                </thead>
                <tbody>
                  {activeProject.stages.map((st) => (
                    <tr key={st.stage_id}>
                      <td><strong>{st.stage_order}. {st.title}</strong></td>
                      <td>{st.description}</td>
                      <td>
                        <span className={`badge ${st.is_completed ? 'badge-approved' : 'badge-draft'}`}>
                          {st.is_completed ? 'Verified' : 'Pending'}
                        </span>
                      </td>
                      <td>{st.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'feedback' && (
        <div className="card">
          <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>Review Feedback</h1>
          {!activeProject ? (
            <p style={{ color: 'var(--text-secondary)' }}>No proposal submitted yet.</p>
          ) : (
            <>
              <p><strong>Project:</strong> {activeProject.title}</p>
              <p><strong>Current Status:</strong> <StatusBadge status={activeProject.status} /></p>
              <div className={`alert ${activeProject.status === 'Revision Required' ? 'alert-error' : 'alert-info'}`}>
                <div>
                  <strong>Latest HOD Decision Note:</strong>{' '}
                  {activeProject.latest_hod_reason || 'No HOD decision note recorded yet.'}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'notifications' && (
        <NotificationsPanel notifications={notifications} onMarkRead={markNotificationRead} />
      )}
    </Layout>
  );
}
