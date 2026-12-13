import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, FolderKanban, Bell } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { Layout } from '../components/Layout.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { NotificationsPanel } from '../components/NotificationsPanel.jsx';

export function LecturerDashboard() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [projects, setProjects] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [noteByStage, setNoteByStage] = useState({});
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  async function loadAll() {
    const [projRes, notifRes] = await Promise.all([
      apiFetch('/lecturer/projects'),
      apiFetch('/notifications'),
    ]);
    const list = projRes.projects || [];
    setProjects(list);
    setNotifications(notifRes.notifications || []);
    if (list.length > 0 && !selectedId) {
      setSelectedId(list[0].id);
    }
  }

  useEffect(() => {
    loadAll().catch((err) => setFeedback({ type: 'error', text: err.message }));
  }, []);

  const selectedProject = projects.find((p) => p.id === selectedId) || projects[0] || null;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function handleToggleTick(projectId, stage, nextCompleted) {
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch(`/lecturer/projects/${projectId}/ticks/${stage.stage_id}`, {
        method: 'POST',
        body: {
          is_completed: nextCompleted,
          note: noteByStage[stage.stage_id] ?? stage.note ?? '',
        },
      });
      setFeedback({
        type: 'success',
        text: res.auto_forwarded
          ? 'All required stages are complete! Project has been automatically forwarded to the HOD and student editing is locked.'
          : `Updated stage "${stage.title}".`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function markNotificationRead(id) {
    await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }

  const awaitingReview = projects.filter((p) =>
    ['In Progress', 'Under Lecturer Review'].includes(p.status)
  ).length;
  const forwarded = projects.filter((p) =>
    ['Pending HOD Approval', 'Approved'].includes(p.status)
  ).length;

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
              <h1 className="page-title">Lecturer Supervision Dashboard</h1>
              <p className="page-subtitle">
                Supervise assigned student projects and verify predefined completion stages before HOD forwarding.
              </p>
            </div>
          </div>

          <div className="stats-grid">
            <StatCard label="Assigned Projects" value={projects.length} icon={FolderKanban} />
            <StatCard label="In Supervision" value={awaitingReview} icon={ClipboardCheck} />
            <StatCard label="Forwarded / Approved" value={forwarded} icon={CheckCircle2} />
            <StatCard label="Unread Notifications" value={unreadCount} icon={Bell} />
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Assigned FYP Projects</h2>
            {renderProjectTable()}
          </div>
        </>
      )}

      {(activeTab === 'assigned' || activeTab === 'supervision' || activeTab === 'progress') && (
        <div className="card">
          <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>Assigned Projects & Progress</h1>
          {renderProjectTable()}
        </div>
      )}

      {activeTab === 'checklist' && (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">Lecturer Completion Checklist</h1>
              <p className="page-subtitle">
                A project forwards to the HOD only after all required stages are ticked.
              </p>
            </div>
          </div>

          {projects.length === 0 ? (
            <div className="card">No projects assigned to you yet.</div>
          ) : (
            <>
              <div className="card">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="lect-proj-select">Select Supervised Project</label>
                  <select
                    id="lect-proj-select"
                    className="select"
                    value={selectedProject?.id || ''}
                    onChange={(e) => setSelectedId(Number(e.target.value))}
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} — {p.student_name} ({p.student_registration_number}) [{p.status}]
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedProject && (
                <div className="card">
                  <div className="page-header" style={{ marginBottom: '1rem' }}>
                    <div>
                      <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{selectedProject.title}</h2>
                      <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                        Student: {selectedProject.student_name} ({selectedProject.student_registration_number}) •{' '}
                        {selectedProject.category}
                      </div>
                    </div>
                    <StatusBadge status={selectedProject.status} />
                  </div>

                  <p style={{ fontSize: '0.92rem' }}>
                    <strong>Abstract:</strong> {selectedProject.abstract}
                  </p>
                  <p style={{ fontSize: '0.92rem' }}>
                    <strong>Methodology:</strong> {selectedProject.methodology}
                  </p>

                  {!['In Progress', 'Under Lecturer Review'].includes(selectedProject.status) && (
                    <div className="alert alert-info">
                      Stage ticks are read-only while status is <strong>{selectedProject.status}</strong>.
                      If the HOD reopens a rejected project, all ticks reset for re-verification.
                    </div>
                  )}

                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Stage</th>
                          <th>Criteria</th>
                          <th>Verification Note</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedProject.stages.map((st) => {
                          const canTick = ['In Progress', 'Under Lecturer Review'].includes(selectedProject.status);
                          return (
                            <tr key={st.stage_id}>
                              <td><strong>{st.stage_order}. {st.title}</strong></td>
                              <td>{st.description}</td>
                              <td>
                                <input
                                  className="input"
                                  placeholder="Optional supervisory note"
                                  disabled={!canTick}
                                  value={noteByStage[st.stage_id] ?? st.note ?? ''}
                                  onChange={(e) =>
                                    setNoteByStage({ ...noteByStage, [st.stage_id]: e.target.value })
                                  }
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className={`btn btn-sm ${st.is_completed ? 'btn-secondary' : 'btn-primary'}`}
                                  disabled={!canTick}
                                  onClick={() => handleToggleTick(selectedProject.id, st, !st.is_completed)}
                                >
                                  {st.is_completed ? 'Verified ✓ (Undo)' : 'Mark Completed'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {activeTab === 'notifications' && (
        <NotificationsPanel notifications={notifications} onMarkRead={markNotificationRead} />
      )}
    </Layout>
  );

  function renderProjectTable() {
    if (projects.length === 0) {
      return <p style={{ color: 'var(--text-secondary)' }}>No projects assigned yet.</p>;
    }
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Project Title</th>
              <th>Student</th>
              <th>Status</th>
              <th>Ticks Verified</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => {
              const done = p.stages.filter((s) => s.is_completed).length;
              return (
                <tr key={p.id}>
                  <td><strong>{p.title}</strong></td>
                  <td>
                    {p.student_name}
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {p.student_registration_number}
                    </div>
                  </td>
                  <td><StatusBadge status={p.status} /></td>
                  <td>{done} / {p.stages.length}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setSelectedId(p.id);
                        setActiveTab('checklist');
                      }}
                    >
                      Verify Stages
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
}
