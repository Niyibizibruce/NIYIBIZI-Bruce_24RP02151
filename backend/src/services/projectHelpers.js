import { getDb } from '../db/index.js';

export async function getProjectWithDetails(projectId) {
  const db = getDb();
  const project = await db.get(
    `SELECT p.*,
            s.full_name AS student_name,
            s.registration_number AS student_registration_number,
            l.full_name AS lecturer_name,
            d.code AS department_code,
            d.name AS department_name
     FROM projects p
     JOIN users s ON s.id = p.student_id
     LEFT JOIN users l ON l.id = p.lecturer_id
     JOIN departments d ON d.id = p.department_id
     WHERE p.id = ?`,
    [projectId]
  );
  if (!project) return null;

  const stages = await db.query(
    `SELECT cs.id AS stage_id,
            cs.stage_order,
            cs.code,
            cs.title,
            cs.description,
            cs.is_required,
            COALESCE(pst.is_completed, 0) AS is_completed,
            pst.note,
            pst.ticked_at,
            u.full_name AS ticked_by_lecturer_name
     FROM completion_stages cs
     LEFT JOIN project_stage_ticks pst
       ON pst.stage_id = cs.id AND pst.project_id = ?
     LEFT JOIN users u ON u.id = pst.lecturer_id
     ORDER BY cs.stage_order ASC`,
    [projectId]
  );

  project.stages = stages.map((st) => ({
    ...st,
    is_required: Boolean(st.is_required),
    is_completed: Boolean(st.is_completed),
  }));

  return project;
}

export async function initializeProjectTicks(projectId) {
  const db = getDb();
  const stages = await db.query('SELECT id FROM completion_stages ORDER BY stage_order ASC');
  for (const stage of stages) {
    const existing = await db.get(
      'SELECT id FROM project_stage_ticks WHERE project_id = ? AND stage_id = ?',
      [projectId, stage.id]
    );
    if (!existing) {
      await db.execute(
        'INSERT INTO project_stage_ticks (project_id, stage_id, is_completed) VALUES (?, ?, 0)',
        [projectId, stage.id]
      );
    }
  }
}

export async function resetProjectTicks(projectId) {
  const db = getDb();
  await db.execute(
    'UPDATE project_stage_ticks SET is_completed = 0, lecturer_id = NULL, note = NULL, ticked_at = NULL WHERE project_id = ?',
    [projectId]
  );
}
