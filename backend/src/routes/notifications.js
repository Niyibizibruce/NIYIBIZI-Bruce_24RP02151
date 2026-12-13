import express from 'express';
import { getDb } from '../db/index.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

router.get('/notifications', authenticate, async (req, res) => {
  const db = getDb();
  const notifications = await db.query(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50',
    [req.user.id]
  );
  res.json({
    notifications: notifications.map((n) => ({ ...n, is_read: Boolean(n.is_read) })),
  });
});

router.patch('/notifications/:id/read', authenticate, async (req, res) => {
  const db = getDb();
  await db.execute('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [
    Number(req.params.id),
    req.user.id,
  ]);
  res.json({ ok: true });
});

export default router;
