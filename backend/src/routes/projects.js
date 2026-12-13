import { errorDetails } from '../utils/errors.js';
import express from 'express';
import { PROJECT_CATEGORIES, PROJECT_STATUSES } from '../config.js';
import { getDb } from '../db/index.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { runDuplicateCheckForProject } from '../services/aiClient.js';
import { recordAudit } from '../services/audit.js';
import { createNotification, notifyDepartmentHod } from '../services/notifications.js';
import { getProjectWithDetails, initializeProjectTicks } from '../services/projectHelpers.js';
import { formatProjectForRole } from '../utils/validation.js';

const router = express.Router();

router.get('/projects/meta', authenticate, (_req, res) => {
  res.json({
    categories: PROJECT_CATEGORIES,
    statuses: Object.values(PROJECT_STATUSES),
  });
});

router.get('/projects/mine', authenticate, requireRole('STUDENT'), async (req, res) => {
  const db = getDb();
  const rows = await db.query(
    'SELECT id FROM projects WHERE student_id = ? ORDER BY updated_at DESC',
    [req.user.id]
  );
  const projects = [];
  for (const r of rows) {
    const full = await getProjectWithDetails(r.id);
    if (full) projects.push(formatProjectForRole(full, 'STUDENT', req.user.id));
  }
  res.json({ projects });
});

router.post('/projects', authenticate, requireRole('STUDENT'), async (req, res) => {
  try {
    const {
      title,
      category,
      academic_year = '2026-2027',
      abstract,
      problem_statement,
      objectives,
      methodology,
      keywords = '',
      submit_immediately = false,
    } = req.body || {};

    if (!title || String(title).trim().length < 5) {
      return res.status(400).json({ error: 'Project title must be at least 5 characters' });
    }
    if (!category || !PROJECT_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Valid project category is required' });
    }
    if (!abstract || !problem_statement || !objectives || !methodology) {
      return res.status(400).json({
        error: 'Abstract, problem statement, objectives, and methodology are all required',
      });
    }
    if (!req.user.department_id) {
      return res.status(400).json({ error: 'Student account must belong to a department' });
    }

    const db = getDb();
    const initialStatus = submit_immediately ? PROJECT_STATUSES.IN_PROGRESS : PROJECT_STATUSES.DRAFT;
    const submittedAt = submit_immediately ? new Date().toISOString() : null;

    const insert = await db.execute(
      `INSERT INTO projects (
        student_id, department_id, title, category, academic_year,
        abstract, problem_statement, objectives, methodology, keywords,
        status, is_student_editable, submission_version, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`,
      [
        req.user.id,
        req.user.department_id,
        String(title).trim(),
        category,
        String(academic_year).trim(),
        String(abstract).trim(),
        String(problem_statement).trim(),
        String(objectives).trim(),
        String(methodology).trim(),
        String(keywords || '').trim(),
        initialStatus,
        submittedAt,
      ]
    );

    const projectId = insert.insertId;
    await initializeProjectTicks(projectId);

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'STUDENT',
      action: submit_immediately ? 'PROPOSAL_SUBMITTED' : 'PROPOSAL_DRAFT_CREATED',
      entityType: 'projects',
      entityId: projectId,
      summary: `${req.user.full_name} ${submit_immediately ? 'submitted' : 'created draft'} proposal "${String(title).trim()}"`,
      metadata: { status: initialStatus, submission_version: 1 },
    });

    if (submit_immediately) {
      // Trigger automatic institution-wide AI duplicate check (FR-06, FR-17)
      // Result is NEVER returned to the student (FR-07, FR-20)
      await runDuplicateCheckForProject(projectId, req.user);
      await notifyDepartmentHod({
        departmentId: req.user.department_id,
        title: 'New FYP Proposal Submitted',
        message: `${req.user.full_name} (${req.user.registration_number}) submitted "${String(title).trim()}".`,
        type: 'PROPOSAL_SUBMITTED',
        relatedProjectId: projectId,
      });
      await createNotification({
        userId: req.user.id,
        title: 'Proposal Submitted',
        message: `Your FYP proposal "${String(title).trim()}" has been submitted successfully.`,
        type: 'PROPOSAL_SUBMITTED',
        relatedProjectId: projectId,
      });
    }

    const full = await getProjectWithDetails(projectId);
    return res.status(201).json({
      project: formatProjectForRole(full, 'STUDENT', req.user.id),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to save proposal', details: errorDetails(err) });
  }
});

router.put('/projects/:id', authenticate, requireRole('STUDENT'), async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const db = getDb();
    const existing = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!existing) return res.status(404).json({ error: 'Project not found' });
    if (existing.student_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only edit your own project proposal' });
    }
    if (!existing.is_student_editable) {
      return res.status(409).json({
        error: `Editing is locked while project status is "${existing.status}". Only the HOD can reopen a rejected project.`,
      });
    }

    const {
      title = existing.title,
      category = existing.category,
      academic_year = existing.academic_year,
      abstract = existing.abstract,
      problem_statement = existing.problem_statement,
      objectives = existing.objectives,
      methodology = existing.methodology,
      keywords = existing.keywords,
    } = req.body || {};

    if (!title || String(title).trim().length < 5) {
      return res.status(400).json({ error: 'Project title must be at least 5 characters' });
    }
    if (!PROJECT_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Valid project category is required' });
    }

    await db.execute(
      `UPDATE projects
       SET title = ?, category = ?, academic_year = ?, abstract = ?, problem_statement = ?,
           objectives = ?, methodology = ?, keywords = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        String(title).trim(),
        category,
        String(academic_year).trim(),
        String(abstract).trim(),
        String(problem_statement).trim(),
        String(objectives).trim(),
        String(methodology).trim(),
        String(keywords || '').trim(),
        projectId,
      ]
    );

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'STUDENT',
      action: 'PROPOSAL_UPDATED',
      entityType: 'projects',
      entityId: projectId,
      summary: `${req.user.full_name} updated proposal #${projectId}`,
    });

    const full = await getProjectWithDetails(projectId);
    return res.json({ project: formatProjectForRole(full, 'STUDENT', req.user.id) });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update proposal', details: errorDetails(err) });
  }
});

router.post('/projects/:id/submit', authenticate, requireRole('STUDENT'), async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const db = getDb();
    const existing = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!existing) return res.status(404).json({ error: 'Project not found' });
    if (existing.student_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only submit your own project proposal' });
    }
    if (!existing.is_student_editable) {
      return res.status(409).json({ error: 'Project is locked and cannot be submitted in its current state' });
    }
    if (![PROJECT_STATUSES.DRAFT, PROJECT_STATUSES.IN_PROGRESS].includes(existing.status)) {
      return res.status(409).json({ error: `Cannot submit from status "${existing.status}"` });
    }

    const nextStatus = existing.lecturer_id ? PROJECT_STATUSES.UNDER_LECTURER_REVIEW : PROJECT_STATUSES.IN_PROGRESS;
    await db.execute(
      `UPDATE projects
       SET status = ?, submitted_at = COALESCE(submitted_at, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [nextStatus, projectId]
    );

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'STUDENT',
      action: 'PROPOSAL_SUBMITTED',
      entityType: 'projects',
      entityId: projectId,
      summary: `${req.user.full_name} submitted proposal #${projectId} (v${existing.submission_version})`,
      metadata: { previous_status: existing.status, new_status: nextStatus },
    });

    // Run institution-wide AI duplicate check (HOD-only visibility)
    await runDuplicateCheckForProject(projectId, req.user);

    await notifyDepartmentHod({
      departmentId: existing.department_id,
      title: 'Proposal Submitted for Review',
      message: `${req.user.full_name} submitted "${existing.title}" (v${existing.submission_version}).`,
      type: 'PROPOSAL_SUBMITTED',
      relatedProjectId: projectId,
    });
    if (existing.lecturer_id) {
      await createNotification({
        userId: existing.lecturer_id,
        title: 'Student Resubmitted Proposal',
        message: `${req.user.full_name} submitted updated proposal "${existing.title}" for your verification.`,
        type: 'PROPOSAL_SUBMITTED',
        relatedProjectId: projectId,
      });
    }

    const full = await getProjectWithDetails(projectId);
    return res.json({ project: formatProjectForRole(full, 'STUDENT', req.user.id) });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to submit proposal', details: errorDetails(err) });
  }
});

export default router;
