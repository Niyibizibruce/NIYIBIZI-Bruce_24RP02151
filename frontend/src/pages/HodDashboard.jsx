import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderKanban,
  Gavel,
  RefreshCw,
  Search,
  ShieldAlert,
  Clock,
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Layout } from '../components/Layout.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ConfirmModal } from '../components/ConfirmModal.jsx';
import { NotificationsPanel } from '../components/NotificationsPanel.jsx';

export function HodDashboard() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [projects, setProjects] = useState([]);
  const [lecturers, setLecturers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [duplicateRuns, setDuplicateRuns] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [selectedRunDetail, setSelectedRunDetail] = useState(null);
  const [filters, setFilters] = useState({ q: '', status: '', category: '' });
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const [modal, setModal] = useState({ open: false, type: '', project: null });
  const [modalReason, setModalReason] = useState('');
  const [modalBusy, setModalBusy] = useState(false);

  const [dupDecision, setDupDecision] = useState('NOT_DUPLICATE');
  const [dupNotes, setDupNotes] = useState('');

  async function loadProjects(activeFilters = filters) {
    const params = new URLSearchParams();
    if (activeFilters.q) params.set('q', activeFilters.q);
    if (activeFilters.status) params.set('status', activeFilters.status);
    if (activeFilters.category) params.set('category', activeFilters.category);
    const res = await apiFetch(`/hod/projects?${params.toString()}`);
    setProjects(res.projects || []);
  }

  async function loadAll() {
    const [projRes, lectRes, metaRes, dupRes, notifRes] = await Promise.all([
      apiFetch('/hod/projects'),
      apiFetch('/hod/lecturers'),
      apiFetch('/projects/meta'),
      apiFetch('/hod/duplicate-checks'),
      apiFetch('/notifications'),
    ]);
    setProjects(projRes.projects || []);
    setLecturers(lectRes.lecturers || []);
    setCategories(metaRes.categories || []);
    setDuplicateRuns(dupRes.runs || []);
    setNotifications(notifRes.notifications || []);
  }

  async function markNotificationRead(id) {
    await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }

  useEffect(() => {
    loadAll().catch((err) => setFeedback({ type: 'error', text: err.message }));
  }, []);

  async function openProjectReview(projectId) {
    const detail = await apiFetch(`/hod/projects/${projectId}`);
    setSelectedProject(detail);
    setActiveTab('reviews');
  }

  async function openDuplicateRun(runId) {
    const detail = await apiFetch(`/hod/duplicate-checks/${runId}`);
    setSelectedRunDetail(detail);
    setDupDecision(detail.run.hod_decision === 'PENDING' ? 'NOT_DUPLICATE' : detail.run.hod_decision);
    setDupNotes(detail.run.hod_decision_notes || '');
    setActiveTab('duplicates');
  }

  async function handleAssignLecturer(projectId, lecturerId) {
    if (!lecturerId) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/hod/projects/${projectId}/assign-lecturer`, {
        method: 'POST',
        body: { lecturer_id: Number(lecturerId) },
      });
      setFeedback({ type: 'success', text: 'Lecturer assigned to project.' });
      await loadAll();
      if (selectedProject?.project?.id === projectId) {
        await openProjectReview(projectId);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function executeModalAction() {
    if (!modal.project) return;
    setModalBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      if (modal.type === 'APPROVE') {
        await apiFetch(`/hod/projects/${modal.project.id}/decision`, {
          method: 'POST',
          body: { decision: 'APPROVED', reason: modalReason },
        });
        setFeedback({ type: 'success', text: `Approved "${modal.project.title}".` });
      } else if (modal.type === 'REJECT') {
        await apiFetch(`/hod/projects/${modal.project.id}/decision`, {
          method: 'POST',
          body: { decision: 'REJECTED', reason: modalReason },
        });
        setFeedback({
          type: 'success',
          text: `Returned "${modal.project.title}" for revision. Student editing remains locked until reopened.`,
        });
      } else if (modal.type === 'REOPEN') {
        await apiFetch(`/hod/projects/${modal.project.id}/reopen`, {
          method: 'POST',
          body: { note: modalReason },
        });
        setFeedback({
          type: 'success',
          text: `Reopened "${modal.project.title}". Student editing restored and lecturer verification ticks reset.`,
        });
      }
      setModal({ open: false, type: '', project: null });
      setModalReason('');
      await loadAll();
      if (selectedProject?.project?.id === modal.project.id) {
        await openProjectReview(modal.project.id);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setModalBusy(false);
    }
  }

  async function submitDuplicateDecision(e) {
    e.preventDefault();
    if (!selectedRunDetail) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/hod/duplicate-checks/${selectedRunDetail.run.id}/decision`, {
        method: 'POST',
        body: { hod_decision: dupDecision, notes: dupNotes },
      });
      setFeedback({ type: 'success', text: `Recorded duplicate verdict: ${dupDecision}.` });
      await loadAll();
      await openDuplicateRun(selectedRunDetail.run.id);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  const pendingHodCount = projects.filter((p) => p.status === 'Pending HOD Approval').length;
  const approvedCount = projects.filter((p) => p.status === 'Approved').length;
  const flaggedDupCount = duplicateRuns.filter(
    (r) => (r.risk_level === 'HIGH' || r.risk_level === 'MODERATE') && r.hod_decision === 'PENDING'
  ).length;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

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
              <h1 className="page-title">HOD Department Dashboard ({user?.department_code})</h1>
              <p className="page-subtitle">
                Manage {user?.department_name} projects, inspect institution-wide duplicate findings, and make final decisions.
              </p>
            </div>
          </div>

          <div className="stats-grid">
            <StatCard label="Department Projects" value={projects.length} icon={FolderKanban} />
            <StatCard label="Pending HOD Approval" value={pendingHodCount} icon={Clock} />
            <StatCard label="Approved Projects" value={approvedCount} icon={CheckCircle2} />
            <StatCard
              label="Private Duplicate Alerts"
              value={flaggedDupCount}
              icon={ShieldAlert}
              hint="Visible to HOD only"
            />
          </div>

          <div className="card">
            <div className="page-header" style={{ marginBottom: '0.75rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Private AI Duplicate-Detection Summary (HOD Only)</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab('duplicates')}>
                Open Duplicate Panel
              </button>
            </div>
            {duplicateRuns.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)' }}>No submissions screened yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Submitted Proposal</th>
                      <th>Student</th>
                      <th>Top Similarity</th>
                      <th>Risk Level</th>
                      <th>HOD Verdict</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {duplicateRuns.slice(0, 5).map((r) => (
                      <tr key={r.id}>
                        <td><strong>{r.project_title}</strong></td>
                        <td>{r.student_name} ({r.student_registration_number})</td>
                        <td>{(r.max_similarity * 100).toFixed(1)}%</td>
                        <td>
                          <span className={`badge ${r.risk_level === 'HIGH' ? 'badge-revision' : r.risk_level === 'MODERATE' ? 'badge-pending' : 'badge-approved'}`}>
                            {r.risk_level}
                          </span>
                        </td>
                        <td>{r.hod_decision}</td>
                        <td>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => openDuplicateRun(r.id)}>
                            Inspect Matches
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

      {(activeTab === 'projects' || activeTab === 'search' || activeTab === 'decisions') && (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">
                {activeTab === 'decisions' ? 'HOD Final Decisions & Reopening' : 'Department Projects & Search'}
              </h1>
              <p className="page-subtitle">
                Filter department proposals, assign supervisors, and approve, return, or reopen rejected projects.
              </p>
            </div>
          </div>

          <div className="card">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="hod-search-q">Search Title, Keywords, Student or Reg No</label>
                <input
                  id="hod-search-q"
                  className="input"
                  placeholder="e.g. IoT, 24RP0101..."
                  value={filters.q}
                  onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="hod-filter-cat">Category</label>
                <select
                  id="hod-filter-cat"
                  className="select"
                  value={filters.category}
                  onChange={(e) => setFilters({ ...filters, category: e.target.value })}
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="hod-filter-status">Status</label>
                <select
                  id="hod-filter-status"
                  className="select"
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                >
                  <option value="">All Statuses</option>
                  {['Draft', 'In Progress', 'Under Lecturer Review', 'Pending HOD Approval', 'Revision Required', 'Approved'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => loadProjects(filters)}>
              <Search size={15} />
              <span>Apply Filters</span>
            </button>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Project & Student</th>
                    <th>Supervisor</th>
                    <th>Status</th>
                    <th>AI Flag (HOD Only)</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong>{p.title}</strong>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          {p.student_name} ({p.student_registration_number}) • {p.category}
                        </div>
                      </td>
                      <td>
                        <select
                          aria-label={`Assign lecturer for ${p.title}`}
                          className="select"
                          style={{ minWidth: 170 }}
                          value={p.lecturer_id || ''}
                          onChange={(e) => handleAssignLecturer(p.id, e.target.value)}
                        >
                          <option value="">-- Assign Lecturer --</option>
                          {lecturers.map((l) => (
                            <option key={l.id} value={l.id}>{l.full_name}</option>
                          ))}
                        </select>
                      </td>
                      <td><StatusBadge status={p.status} /></td>
                      <td>
                        {p.duplicate_summary ? (
                          <span style={{ fontSize: '0.82rem' }}>
                            <strong>{p.duplicate_summary.risk_level}</strong> ({(p.duplicate_summary.max_similarity * 100).toFixed(0)}%) •{' '}
                            {p.duplicate_summary.hod_decision}
                          </span>
                        ) : (
                          'Not screened'
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openProjectReview(p.id)}>
                            Review
                          </button>
                          {p.status === 'Pending HOD Approval' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setModalReason('');
                                  setModal({ open: true, type: 'APPROVE', project: p });
                                }}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => {
                                  setModalReason('');
                                  setModal({ open: true, type: 'REJECT', project: p });
                                }}
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {p.status === 'Revision Required' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setModalReason('');
                                setModal({ open: true, type: 'REOPEN', project: p });
                              }}
                            >
                              <RefreshCw size={13} />
                              <span>Reopen</span>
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

      {activeTab === 'reviews' && (
        <div className="card">
          <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>Project Review</h1>
          {!selectedProject ? (
            <p style={{ color: 'var(--text-secondary)' }}>
              Select a project from <strong>Department Projects</strong> to inspect full details, lecturer ticks, and decision history.
            </p>
          ) : (
            <>
              <div className="page-header">
                <div>
                  <h2 style={{ margin: 0 }}>{selectedProject.project.title}</h2>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    {selectedProject.project.student_name} ({selectedProject.project.student_registration_number}) •{' '}
                    Supervisor: {selectedProject.project.lecturer_name || 'Unassigned'}
                  </div>
                </div>
                <StatusBadge status={selectedProject.project.status} />
              </div>

              <p><strong>Abstract:</strong> {selectedProject.project.abstract}</p>
              <p><strong>Problem Statement:</strong> {selectedProject.project.problem_statement}</p>
              <p><strong>Objectives:</strong> {selectedProject.project.objectives}</p>
              <p><strong>Methodology:</strong> {selectedProject.project.methodology}</p>

              <h3>Lecturer Completion Stages</h3>
              <div className="table-wrap" style={{ marginBottom: '1rem' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Stage</th>
                      <th>Status</th>
                      <th>Lecturer Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedProject.project.stages.map((st) => (
                      <tr key={st.stage_id}>
                        <td>{st.stage_order}. {st.title}</td>
                        <td>{st.is_completed ? 'Verified ✓' : 'Incomplete'}</td>
                        <td>{st.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedProject.project.status === 'Pending HOD Approval' && (
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setModalReason('');
                      setModal({ open: true, type: 'APPROVE', project: selectedProject.project });
                    }}
                  >
                    <Gavel size={16} />
                    <span>Approve Project</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      setModalReason('');
                      setModal({ open: true, type: 'REJECT', project: selectedProject.project });
                    }}
                  >
                    Reject / Return with Reason
                  </button>
                </div>
              )}

              {selectedProject.project.status === 'Revision Required' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setModalReason('');
                    setModal({ open: true, type: 'REOPEN', project: selectedProject.project });
                  }}
                >
                  <RefreshCw size={16} />
                  <span>Reopen Rejected Project</span>
                </button>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'duplicates' && (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">Institution-Wide AI Duplicate Detection (HOD Only)</h1>
              <p className="page-subtitle">
                Similarity scores are screening signals across all college departments. The HOD makes the final decision.
              </p>
            </div>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>Screened Department Submissions</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Proposal</th>
                    <th>Student</th>
                    <th>Model</th>
                    <th>Max Score</th>
                    <th>Risk</th>
                    <th>HOD Verdict</th>
                    <th>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {duplicateRuns.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.project_title}</strong> (v{r.submission_version})</td>
                      <td>{r.student_name} ({r.student_registration_number})</td>
                      <td><code>{r.model_name}</code></td>
                      <td>{(r.max_similarity * 100).toFixed(1)}%</td>
                      <td>{r.risk_level}</td>
                      <td><strong>{r.hod_decision}</strong></td>
                      <td>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openDuplicateRun(r.id)}>
                          View Candidates
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {selectedRunDetail && (
            <div className="card">
              <h2 style={{ marginTop: 0 }}>
                Candidate Matches for "{selectedRunDetail.run.project_title}"
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                Engine: <code>{selectedRunDetail.run.model_name}</code> ({selectedRunDetail.run.model_version}) •{' '}
                Submitted by {selectedRunDetail.run.student_name} ({selectedRunDetail.run.student_registration_number})
              </p>

              {selectedRunDetail.matches.length === 0 ? (
                <div className="alert alert-success">No institutional matches met the screening threshold (25%+).</div>
              ) : (
                <div className="table-wrap" style={{ marginBottom: '1rem' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Existing Institution Project</th>
                        <th>Department</th>
                        <th>Year</th>
                        <th>Similarity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedRunDetail.matches.map((m) => (
                        <tr key={m.id}>
                          <td>#{m.rank_order}</td>
                          <td>
                            <strong>{m.matched_title}</strong>
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                              {m.matched_abstract}
                            </div>
                          </td>
                          <td>{m.matched_department_code} — {m.matched_department_name}</td>
                          <td>{m.matched_academic_year}</td>
                          <td><strong>{(m.similarity_score * 100).toFixed(1)}%</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <form onSubmit={submitDuplicateDecision} style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Record Final HOD Duplicate Decision (FR-22)</h3>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="hod-dup-verdict">Institutional Verdict</label>
                    <select
                      id="hod-dup-verdict"
                      className="select"
                      value={dupDecision}
                      onChange={(e) => setDupDecision(e.target.value)}
                    >
                      <option value="NOT_DUPLICATE">Not Duplicate (Clear)</option>
                      <option value="FURTHER_REVIEW">Further Review Required</option>
                      <option value="DUPLICATE">Confirmed Duplicate</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="hod-dup-notes">HOD Decision Notes</label>
                    <input
                      id="hod-dup-notes"
                      className="input"
                      value={dupNotes}
                      onChange={(e) => setDupNotes(e.target.value)}
                      placeholder="Rationale for institutional audit trail..."
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">Save Duplicate Verdict</button>
              </form>
            </div>
          )}
        </>
      )}

      {activeTab === 'reports' && (
        <div className="card">
          <h1 className="page-title" style={{ marginBottom: '0.75rem' }}>Department Reports ({user?.department_code})</h1>
          <div className="stats-grid">
            <StatCard label="Total Projects" value={projects.length} />
            <StatCard label="Approved" value={approvedCount} />
            <StatCard label="Revision Required" value={projects.filter((p) => p.status === 'Revision Required').length} />
            <StatCard label="AI Checks Completed" value={duplicateRuns.length} />
          </div>
        </div>
      )}

      {activeTab === 'notifications' && (
        <NotificationsPanel notifications={notifications} onMarkRead={markNotificationRead} />
      )}

      <ConfirmModal
        open={modal.open}
        title={
          modal.type === 'APPROVE'
            ? 'Confirm Project Approval'
            : modal.type === 'REJECT'
            ? 'Reject / Return Project for Revision'
            : 'Reopen Rejected Project'
        }
        description={
          modal.type === 'APPROVE'
            ? `Approve "${modal.project?.title}"? This grants final HOD approval.`
            : modal.type === 'REJECT'
            ? `Returning "${modal.project?.title}" locks student editing until you reopen it. A clear reason is required.`
            : `Reopening "${modal.project?.title}" restores student editing and resets all lecturer completion ticks for mandatory re-verification.`
        }
        confirmLabel={
          modal.type === 'APPROVE' ? 'Approve Project' : modal.type === 'REJECT' ? 'Reject with Reason' : 'Reopen Project'
        }
        confirmVariant={modal.type === 'REJECT' ? 'danger' : 'primary'}
        busy={modalBusy}
        onCancel={() => setModal({ open: false, type: '', project: null })}
        onConfirm={executeModalAction}
      >
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="hod-modal-reason">
            {modal.type === 'REJECT' ? 'Rejection Reason (required)' : 'Decision Note (optional)'}
          </label>
          <textarea
            id="hod-modal-reason"
            className="textarea"
            value={modalReason}
            onChange={(e) => setModalReason(e.target.value)}
            placeholder={modal.type === 'REJECT' ? 'Explain required changes...' : 'Optional audit note...'}
          />
        </div>
      </ConfirmModal>
    </Layout>
  );
}
