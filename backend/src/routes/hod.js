import { errorDetails } from '../utils/errors.js';
import express from 'express';
import { PROJECT_STATUSES } from '../config.js';
import { getDb } from '../db/index.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { createNotification } from '../services/notifications.js';
import { getProjectWithDetails, resetProjectTicks } from '../services/projectHelpers.js';
import { formatProjectForRole, sanitizeUser } from '../utils/validation.js';

const router = express.Router();

router.use(authenticate, requireRole('HOD'));

router.get('/lecturers', async (req, res) => {
  const db = getDb();
  const lecturers = await db.query(
    `SELECT u.*, d.code AS department_code, d.name AS department_name
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.role = 'LECTURER' AND u.is_active = 1 AND u.department_id = ?
     ORDER BY u.full_name ASC`,
    [req.user.department_id]
  );
  res.json({ lecturers: lecturers.map((l) => sanitizeUser(l, { includeRegNumber: false })) });
});

// Search & categorise department projects (FR-08)
router.get('/projects', async (req, res) => {
  const { q = '', status = '', category = '', academic_year = '', lecturer_id = '' } = req.query;
  const db = getDb();

  const clauses = ['p.department_id = ?'];
  const params = [req.user.department_id];

  if (status) {
    clauses.push('p.status = ?');
    params.push(status);
  }
  if (category) {
    clauses.push('p.category = ?');
    params.push(category);
  }
  if (academic_year) {
    clauses.push('p.academic_year = ?');
    params.push(academic_year);
  }
  if (lecturer_id) {
    clauses.push('p.lecturer_id = ?');
    params.push(Number(lecturer_id));
  }
  if (q && String(q).trim()) {
    const term = `%${String(q).trim()}%`;
    clauses.push('(p.title LIKE ? OR p.abstract LIKE ? OR p.keywords LIKE ? OR s.full_name LIKE ? OR s.registration_number LIKE ?)');
    params.push(term, term, term, term, term);
  }

  const rows = await db.query(
    `SELECT p.id,
            (SELECT dcr.risk_level FROM duplicate_check_runs dcr WHERE dcr.project_id = p.id ORDER BY dcr.id DESC LIMIT 1) AS latest_risk_level,
            (SELECT dcr.max_similarity FROM duplicate_check_runs dcr WHERE dcr.project_id = p.id ORDER BY dcr.id DESC LIMIT 1) AS latest_max_similarity,
            (SELECT dcr.hod_decision FROM duplicate_check_runs dcr WHERE dcr.project_id = p.id ORDER BY dcr.id DESC LIMIT 1) AS latest_duplicate_decision
     FROM projects p
     JOIN users s ON s.id = p.student_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY p.updated_at DESC`,
    params
  );

  const projects = [];
  for (const r of rows) {
    const full = await getProjectWithDetails(r.id);
    if (full) {
      const formatted = formatProjectForRole(full, 'HOD', req.user.id);
      formatted.duplicate_summary = r.latest_risk_level
        ? {
            risk_level: r.latest_risk_level,
            max_similarity: r.latest_max_similarity,
            hod_decision: r.latest_duplicate_decision,
          }
        : null;
      projects.push(formatted);
    }
  }
  res.json({ projects });
});

router.get('/projects/:id', async (req, res) => {
  const projectId = Number(req.params.id);
  const project = await getProjectWithDetails(projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (project.department_id !== req.user.department_id) {
    return res.status(403).json({ error: 'You can only review projects within your department' });
  }

  const db = getDb();
  const decisions = await db.query(
    `SELECT pd.*, u.full_name AS hod_name
     FROM project_decisions pd
     JOIN users u ON u.id = pd.hod_id
     WHERE pd.project_id = ?
     ORDER BY pd.created_at DESC`,
    [projectId]
  );
  const latestRun = await db.get(
    'SELECT * FROM duplicate_check_runs WHERE project_id = ? ORDER BY id DESC LIMIT 1',
    [projectId]
  );

  res.json({
    project: formatProjectForRole(project, 'HOD', req.user.id),
    decisions,
    latest_duplicate_run: latestRun,
  });
});

router.post('/projects/:id/assign-lecturer', async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const { lecturer_id } = req.body || {};
    if (!lecturer_id) return res.status(400).json({ error: 'lecturer_id is required' });

    const db = getDb();
    const project = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    if (project.department_id !== req.user.department_id) {
      return res.status(403).json({ error: 'Project belongs to another department' });
    }

    const lecturer = await db.get(
      "SELECT * FROM users WHERE id = ? AND role = 'LECTURER' AND is_active = 1",
      [Number(lecturer_id)]
    );
    if (!lecturer) return res.status(404).json({ error: 'Active lecturer not found' });

    const nextStatus =
      project.status === PROJECT_STATUSES.IN_PROGRESS
        ? PROJECT_STATUSES.UNDER_LECTURER_REVIEW
        : project.status;

    await db.execute(
      `UPDATE projects SET lecturer_id = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [lecturer.id, nextStatus, projectId]
    );

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'HOD',
      action: 'LECTURER_ASSIGNED',
      entityType: 'projects',
      entityId: projectId,
      summary: `HOD assigned ${lecturer.full_name} to project #${projectId}`,
      metadata: { lecturer_id: lecturer.id },
    });

    await createNotification({
      userId: lecturer.id,
      title: 'New Project Assigned',
      message: `You have been assigned to supervise "${project.title}".`,
      type: 'LECTURER_ASSIGNED',
      relatedProjectId: projectId,
    });
    await createNotification({
      userId: project.student_id,
      title: 'Supervisor Assigned',
      message: `${lecturer.full_name} has been assigned to supervise your project "${project.title}".`,
      type: 'LECTURER_ASSIGNED',
      relatedProjectId: projectId,
    });

    const updated = await getProjectWithDetails(projectId);
    res.json({ project: formatProjectForRole(updated, 'HOD', req.user.id) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to assign lecturer', details: errorDetails(err) });
  }
});

// Final approval or rejection/return with reason (FR-12, FR-13)
router.post('/projects/:id/decision', async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const { decision, reason = '' } = req.body || {};
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be APPROVED or REJECTED' });
    }

    const trimmedReason = String(reason || '').trim();
    if (decision === 'REJECTED' && trimmedReason.length < 5) {
      return res.status(400).json({ error: 'A clear reason (at least 5 characters) is required when rejecting/returning a project' });
    }

    const db = getDb();
    const project = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    if (project.department_id !== req.user.department_id) {
      return res.status(403).json({ error: 'You can only decide on projects in your department' });
    }
    if (project.status !== PROJECT_STATUSES.PENDING_HOD_APPROVAL) {
      return res.status(409).json({
        error: `Project must be in "${PROJECT_STATUSES.PENDING_HOD_APPROVAL}" before HOD decision (current: "${project.status}")`,
      });
    }

    const newStatus = decision === 'APPROVED' ? PROJECT_STATUSES.APPROVED : PROJECT_STATUSES.REVISION_REQUIRED;
    await db.execute(
      `UPDATE projects
       SET status = ?, is_student_editable = 0, latest_hod_reason = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [newStatus, trimmedReason || null, projectId]
    );

    await db.execute(
      'INSERT INTO project_decisions (project_id, hod_id, decision, reason) VALUES (?, ?, ?, ?)',
      [projectId, req.user.id, decision, trimmedReason || null]
    );

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'HOD',
      action: decision === 'APPROVED' ? 'HOD_PROJECT_APPROVED' : 'HOD_PROJECT_REJECTED',
      entityType: 'projects',
      entityId: projectId,
      summary: `HOD ${decision === 'APPROVED' ? 'approved' : 'rejected/returned'} project #${projectId}`,
      metadata: { reason: trimmedReason || null, new_status: newStatus },
    });

    await createNotification({
      userId: project.student_id,
      title: decision === 'APPROVED' ? 'FYP Proposal Approved' : 'Revision Required by HOD',
      message:
        decision === 'APPROVED'
          ? `Congratulations! "${project.title}" has received final HOD approval.`
          : `"${project.title}" was returned by the HOD: ${trimmedReason}. Editing remains locked until the HOD reopens it.`,
      type: decision === 'APPROVED' ? 'PROJECT_APPROVED' : 'PROJECT_REJECTED',
      relatedProjectId: projectId,
    });

    if (project.lecturer_id) {
      await createNotification({
        userId: project.lecturer_id,
        title: `HOD Decision: ${newStatus}`,
        message: `HOD ${decision === 'APPROVED' ? 'approved' : 'returned'} supervised project "${project.title}".`,
        type: 'HOD_DECISION',
        relatedProjectId: projectId,
      });
    }

    const updated = await getProjectWithDetails(projectId);
    res.json({ project: formatProjectForRole(updated, 'HOD', req.user.id) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record HOD decision', details: errorDetails(err) });
  }
});

// Reopen rejected project (FR-14, FR-15, FR-16)
router.post('/projects/:id/reopen', async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const { note = '' } = req.body || {};
    const db = getDb();
    const project = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    if (project.department_id !== req.user.department_id) {
      return res.status(403).json({ error: 'You can only reopen projects in your department' });
    }
    if (project.status !== PROJECT_STATUSES.REVISION_REQUIRED) {
      return res.status(409).json({ error: 'Only rejected/Revision Required projects can be reopened' });
    }

    // Restore student editing, transition to In Progress, increment version, and reset lecturer ticks (FR-15, FR-16)
    await db.execute(
      `UPDATE projects
       SET status = ?, is_student_editable = 1, submission_version = submission_version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [PROJECT_STATUSES.IN_PROGRESS, projectId]
    );
    await resetProjectTicks(projectId);

    await db.execute(
      "INSERT INTO project_decisions (project_id, hod_id, decision, reason) VALUES (?, ?, 'REOPENED', ?)",
      [projectId, req.user.id, String(note || '').trim() || 'Reopened for student revision and lecturer re-verification']
    );

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'HOD',
      action: 'HOD_PROJECT_REOPENED',
      entityType: 'projects',
      entityId: projectId,
      summary: `HOD reopened project #${projectId}; student editing restored and lecturer ticks reset`,
      metadata: { note: String(note || '').trim(), next_status: PROJECT_STATUSES.IN_PROGRESS },
    });

    await createNotification({
      userId: project.student_id,
      title: 'Project Reopened for Editing',
      message: `The HOD reopened "${project.title}". You may now edit and resubmit your proposal.`,
      type: 'PROJECT_REOPENED',
      relatedProjectId: projectId,
    });
    if (project.lecturer_id) {
      await createNotification({
        userId: project.lecturer_id,
        title: 'Re-verification Required',
        message: `HOD reopened "${project.title}". All completion stages have been reset and require re-verification after student revision.`,
        type: 'PROJECT_REOPENED',
        relatedProjectId: projectId,
      });
    }

    const updated = await getProjectWithDetails(projectId);
    res.json({ project: formatProjectForRole(updated, 'HOD', req.user.id) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reopen project', details: errorDetails(err) });
  }
});

// HOD-only institution-wide duplicate check results (FR-07, FR-19..FR-23)
router.get('/duplicate-checks', async (req, res) => {
  const db = getDb();
  const runs = await db.query(
    `SELECT dcr.*,
            p.title AS project_title,
            p.status AS project_status,
            p.category AS project_category,
            s.full_name AS student_name,
            s.registration_number AS student_registration_number,
            d.code AS department_code,
            (SELECT COUNT(*) FROM duplicate_matches dm WHERE dm.check_run_id = dcr.id) AS match_count
     FROM duplicate_check_runs dcr
     JOIN projects p ON p.id = dcr.project_id
     JOIN users s ON s.id = p.student_id
     JOIN departments d ON d.id = p.department_id
     WHERE p.department_id = ?
     ORDER BY dcr.created_at DESC, dcr.id DESC`,
    [req.user.department_id]
  );
  res.json({ runs });
});

router.get('/duplicate-checks/:runId', async (req, res) => {
  const runId = Number(req.params.runId);
  const db = getDb();
  const run = await db.get(
    `SELECT dcr.*,
            p.title AS project_title,
            p.abstract AS project_abstract,
            p.problem_statement AS project_problem_statement,
            p.methodology AS project_methodology,
            p.department_id AS project_department_id,
            s.full_name AS student_name,
            s.registration_number AS student_registration_number
     FROM duplicate_check_runs dcr
     JOIN projects p ON p.id = dcr.project_id
     JOIN users s ON s.id = p.student_id
     WHERE dcr.id = ?`,
    [runId]
  );
  if (!run) return res.status(404).json({ error: 'Duplicate check run not found' });
  if (run.project_department_id !== req.user.department_id) {
    return res.status(403).json({ error: 'You can only inspect duplicate runs for your department submissions' });
  }

  // Institution-wide candidate matches (read-only cross-department visibility per FR-06 & Sec 7.1)
  const matches = await db.query(
    `SELECT dm.id, dm.similarity_score, dm.rank_order,
            mp.id AS matched_project_id,
            mp.title AS matched_title,
            mp.abstract AS matched_abstract,
            mp.problem_statement AS matched_problem_statement,
            mp.methodology AS matched_methodology,
            mp.category AS matched_category,
            mp.academic_year AS matched_academic_year,
            mp.status AS matched_status,
            d.code AS matched_department_code,
            d.name AS matched_department_name,
            ms.full_name AS matched_student_name
     FROM duplicate_matches dm
     JOIN projects mp ON mp.id = dm.matched_project_id
     JOIN departments d ON d.id = mp.department_id
     JOIN users ms ON ms.id = mp.student_id
     WHERE dm.check_run_id = ?
     ORDER BY dm.rank_order ASC`,
    [runId]
  );

  res.json({ run, matches });
});

router.post('/duplicate-checks/:runId/decision', async (req, res) => {
  try {
    const runId = Number(req.params.runId);
    const { hod_decision, notes = '' } = req.body || {};
    if (!['DUPLICATE', 'NOT_DUPLICATE', 'FURTHER_REVIEW'].includes(hod_decision)) {
      return res.status(400).json({ error: 'hod_decision must be DUPLICATE, NOT_DUPLICATE, or FURTHER_REVIEW' });
    }

    const db = getDb();
    const run = await db.get(
      `SELECT dcr.*, p.department_id
       FROM duplicate_check_runs dcr
       JOIN projects p ON p.id = dcr.project_id
       WHERE dcr.id = ?`,
      [runId]
    );
    if (!run) return res.status(404).json({ error: 'Duplicate check run not found' });
    if (run.department_id !== req.user.department_id) {
      return res.status(403).json({ error: 'You can only record duplicate decisions for your department' });
    }

    await db.execute(
      `UPDATE duplicate_check_runs
       SET hod_decision = ?, hod_decision_notes = ?, reviewed_by_hod_id = ?, reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [hod_decision, String(notes || '').trim() || null, req.user.id, runId]
    );

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'HOD',
      action: 'HOD_DUPLICATE_DECISION',
      entityType: 'duplicate_check_runs',
      entityId: runId,
      summary: `HOD recorded duplicate verdict "${hod_decision}" for check run #${runId} (project #${run.project_id})`,
      metadata: {
        project_id: run.project_id,
        hod_decision,
        notes: String(notes || '').trim(),
        max_similarity: run.max_similarity,
        model_name: run.model_name,
      },
    });

    const updated = await db.get('SELECT * FROM duplicate_check_runs WHERE id = ?', [runId]);
    res.json({ run: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record duplicate decision', details: errorDetails(err) });
  }
});

export default router;
