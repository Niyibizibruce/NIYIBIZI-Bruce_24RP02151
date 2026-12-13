import { getDb } from '../db/index.js';

export async function recordAudit({
  actorUserId = null,
  actorRole = 'SYSTEM',
  action,
  entityType,
  entityId = null,
  summary,
  metadata = null,
}) {
  const db = getDb();
  const metadataJson = metadata ? JSON.stringify(metadata) : null;
  await db.execute(
    `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, summary, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [actorUserId, actorRole, action, entityType, entityId, summary, metadataJson]
  );
}
