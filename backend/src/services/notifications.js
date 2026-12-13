import { getDb } from '../db/index.js';

export async function createNotification({ userId, title, message, type = 'INFO', relatedProjectId = null }) {
  if (!userId) return;
  const db = getDb();
  await db.execute(
    `INSERT INTO notifications (user_id, title, message, type, related_project_id)
     VALUES (?, ?, ?, ?, ?)`,
    [userId, title, message, type, relatedProjectId]
  );
}

export async function notifyDepartmentHod({ departmentId, title, message, type = 'INFO', relatedProjectId = null }) {
  if (!departmentId) return;
  const db = getDb();
  const hods = await db.query(
    "SELECT id FROM users WHERE role = 'HOD' AND department_id = ? AND is_active = 1",
    [departmentId]
  );
  for (const hod of hods) {
    await createNotification({ userId: hod.id, title, message, type, relatedProjectId });
  }
}
