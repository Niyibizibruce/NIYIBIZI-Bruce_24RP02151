import express from 'express';
import { PROJECT_STATUSES } from '../config.js';
import { getDb } from '../db/index.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { createNotification, notifyDepartmentHod } from '../services/notifications.js';
import { getProjectWithDetails, initializeProjectTicks } from '../services/projectHelpers.js';
import { formatProjectForRole } from '../utils/validation.js';

const router = express.Router();

router.use(authenticate, requireRole('LECTURER'));

router.get('/projects', async (req, res) => {
  const db = getDb();
  const rows = await db.query(
    'SELECT id FROM projects WHERE lecturer_id = ? ORDER BY updated_at DESC',
    [req.user.id]
  );
  const projects = [];
  for (const r of rows) {
    const full = await getProjectWithDetails(r.id);
    if (full) projects.push(formatProjectForRole(full, 'LECTURER', req.user.id));
  }
  res.json({ projects });
});

router.get('/projects/:id', async (req, res) => {
  const project = await getProjectWithDetails(Number(req.params.id));
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (project.lecturer_id !== req.user.id) {
    return res.status(403).json({ error: 'You are not assigned to supervise this project' });
  }
  res.json({ project: formatProjectForRole(project, 'LECTURER', req.user.id) });
});

router.post('/projects/:id/ticks/:stageId', async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const stageId = Number(req.params.stageId);
    const { is_completed = true, note = '' } = req.body || {};

    const db = getDb();
    const project = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    if (project.lecturer_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the assigned lecturer can verify completion stages' });
    }
    if (![PROJECT_STATUSES.IN_PROGRESS, PROJECT_STATUSES.UNDER_LECTURER_REVIEW].includes(project.status)) {
      return res.status(409).json({
        error: `Completion ticks can only be updated while project is In Progress or Under Lecturer Review (current: "${project.status}")`,
      });
    }

    const stage = await db.get('SELECT * FROM completion_stages WHERE id = ?', [stageId]);
    if (!stage) return res.status(404).json({ error: 'Completion stage not found' });

    await initializeProjectTicks(projectId);
    const completedFlag = Boolean(is_completed) ? 1 : 0;
    const tickedAt = completedFlag ? new Date().toISOString() : null;

    await db.execute(
      `UPDATE project_stage_ticks
       SET is_completed = ?, lecturer_id = ?, note = ?, ticked_at = ?
       WHERE project_id = ? AND stage_id = ?`,
      [completedFlag, req.user.id, String(note || '').trim() || null, tickedAt, projectId, stageId]
    );

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'LECTURER',
      action: completedFlag ? 'STAGE_TICKED' : 'STAGE_UNTICKED',
      entityType: 'projects',
      entityId: projectId,
      summary: `${req.user.full_name} ${completedFlag ? 'completed' : 'unchecked'} stage "${stage.title}" on project #${projectId}`,
      metadata: { stage_id: stageId, stage_code: stage.code, note: String(note || '').trim() },
    });

    // Check if ALL required stages are completed (FR-10, FR-11)
    const missingRequired = await db.get(
      `SELECT COUNT(*) AS cnt
       FROM completion_stages cs
       LEFT JOIN project_stage_ticks pst ON pst.stage_id = cs.id AND pst.project_id = ?
       WHERE cs.is_required = 1 AND COALESCE(pst.is_completed, 0) = 0`,
      [projectId]
    );

    let autoForwarded = false;
    if (missingRequired.cnt === 0) {
      autoForwarded = true;
      await db.execute(
        `UPDATE projects
         SET status = ?, is_student_editable = 0, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [PROJECT_STATUSES.PENDING_HOD_APPROVAL, projectId]
      );

      await recordAudit({
        actorUserId: req.user.id,
        actorRole: 'LECTURER',
        action: 'AUTO_FORWARDED_HOD',
        entityType: 'projects',
        entityId: projectId,
        summary: `All required lecturer ticks completed for project #${projectId}; auto-forwarded to HOD and student editing locked`,
        metadata: { previous_status: project.status, new_status: PROJECT_STATUSES.PENDING_HOD_APPROVAL },
      });

      await notifyDepartmentHod({
        departmentId: project.department_id,
        title: 'Project Ready for HOD Approval',
        message: `"${project.title}" has completed all lecturer verification stages and awaits your decision.`,
        type: 'READY_FOR_HOD',
        relatedProjectId: projectId,
      });
      await createNotification({
        userId: project.student_id,
        title: 'Forwarded to HOD',
        message: `All lecturer verification stages for "${project.title}" are complete. Editing is now locked pending HOD review.`,
        type: 'FORWARDED_TO_HOD',
        relatedProjectId: projectId,
      });
    } else if (project.status === PROJECT_STATUSES.IN_PROGRESS) {
      await db.execute(
        `UPDATE projects SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [PROJECT_STATUSES.UNDER_LECTURER_REVIEW, projectId]
      );
      await createNotification({
        userId: project.student_id,
        title: 'Lecturer Verified a Stage',
        message: `${req.user.full_name} verified "${stage.title}" for "${project.title}".`,
        type: 'STAGE_TICKED',
        relatedProjectId: projectId,
      });
    }

    const updated = await getProjectWithDetails(projectId);
    return res.json({
      auto_forwarded: autoForwarded,
      project: formatProjectForRole(updated, 'LECTURER', req.user.id),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update completion tick', details: err.message });
  }
});

// Explicit forward endpoint — strictly enforces FR-10 (blocks if any required tick is incomplete)
router.post('/projects/:id/forward', async (req, res) => {
  const projectId = Number(req.params.id);
  const db = getDb();
  const project = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (project.lecturer_id !== req.user.id) {
    return res.status(403).json({ error: 'You are not assigned to this project' });
  }
  const missing = await db.get(
    `SELECT COUNT(*) AS cnt
     FROM completion_stages cs
     LEFT JOIN project_stage_ticks pst ON pst.stage_id = cs.id AND pst.project_id = ?
     WHERE cs.is_required = 1 AND COALESCE(pst.is_completed, 0) = 0`,
    [projectId]
  );
  if (missing.cnt > 0) {
    return res.status(409).json({
      error: `Cannot forward to HOD: ${missing.cnt} required lecturer completion stage(s) remain incomplete.`,
    });
  }
  await db.execute(
    `UPDATE projects SET status = ?, is_student_editable = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [PROJECT_STATUSES.PENDING_HOD_APPROVAL, projectId]
  );
  const updated = await getProjectWithDetails(projectId);
  return res.json({ project: formatProjectForRole(updated, 'LECTURER', req.user.id) });
});

export default router;
