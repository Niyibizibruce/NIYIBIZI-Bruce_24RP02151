import { errorDetails } from '../utils/errors.js';
import express from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/index.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import {
  DEFAULT_REG_NUMBER_REGEX,
  normalizeRegistrationNumber,
  sanitizeUser,
  validateEmail,
  validateRegistrationNumber,
} from '../utils/validation.js';

const router = express.Router();

router.use(authenticate, requireRole('ADMIN'));

router.get('/users', async (req, res) => {
  const { role = '', department_id = '' } = req.query;
  const clauses = ['1 = 1'];
  const params = [];
  if (role) {
    clauses.push('u.role = ?');
    params.push(role);
  }
  if (department_id) {
    clauses.push('u.department_id = ?');
    params.push(Number(department_id));
  }

  const db = getDb();
  const rows = await db.query(
    `SELECT u.*, d.code AS department_code, d.name AS department_name
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY u.created_at DESC, u.id DESC`,
    params
  );
  res.json({ users: rows.map((u) => sanitizeUser(u)) });
});

// Admin creates Lecturer or HOD accounts (FR-02, FR-03)
router.post('/users', async (req, res) => {
  try {
    const { full_name, email, password, role, department_id } = req.body || {};
    if (!full_name || String(full_name).trim().length < 2) {
      return res.status(400).json({ error: 'Full name is required' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    if (!['LECTURER', 'HOD', 'ADMIN'].includes(role)) {
      return res.status(400).json({ error: 'Administrator account creation supports LECTURER, HOD, or ADMIN roles (students self-register)' });
    }
    if ((role === 'HOD' || role === 'LECTURER') && !department_id) {
      return res.status(400).json({ error: `${role} accounts must be assigned to a department` });
    }

    const db = getDb();
    let dept = null;
    if (department_id) {
      dept = await db.get('SELECT * FROM departments WHERE id = ?', [Number(department_id)]);
      if (!dept) return res.status(400).json({ error: 'Department not found' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await db.get('SELECT id FROM users WHERE LOWER(email) = ?', [normalizedEmail]);
    if (existing) return res.status(409).json({ error: 'Email is already in use' });

    const hash = await bcrypt.hash(String(password), 10);
    const result = await db.execute(
      `INSERT INTO users (full_name, email, password_hash, role, department_id, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [String(full_name).trim(), normalizedEmail, hash, role, dept ? dept.id : null]
    );

    const created = await db.get(
      `SELECT u.*, d.code AS department_code, d.name AS department_name
       FROM users u LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = ?`,
      [result.insertId]
    );

    await recordAudit({
      actorUserId: req.user.id,
      actorRole: 'ADMIN',
      action: 'ADMIN_USER_CREATED',
      entityType: 'users',
      entityId: created.id,
      summary: `Admin created ${role} account for ${created.full_name}`,
      metadata: { role, department_id: dept?.id || null },
    });

    res.status(201).json({ user: sanitizeUser(created) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create account', details: errorDetails(err) });
  }
});

router.patch('/users/:id/status', async (req, res) => {
  const userId = Number(req.params.id);
  const { is_active } = req.body || {};
  const db = getDb();
  const user = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.id === req.user.id && !is_active) {
    return res.status(400).json({ error: 'You cannot deactivate your own administrator account' });
  }

  await db.execute("UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [
    is_active ? 1 : 0,
    userId,
  ]);
  await recordAudit({
    actorUserId: req.user.id,
    actorRole: 'ADMIN',
    action: 'USER_STATUS_CHANGED',
    entityType: 'users',
    entityId: userId,
    summary: `Admin ${is_active ? 'activated' : 'deactivated'} user #${userId} (${user.email})`,
  });

  const updated = await db.get(
    `SELECT u.*, d.code AS department_code, d.name AS department_name
     FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`,
    [userId]
  );
  res.json({ user: sanitizeUser(updated) });
});

// Controlled, audited registration-number correction (Section 14.1)
router.patch('/users/:id/registration-number', async (req, res) => {
  const userId = Number(req.params.id);
  const { registration_number, reason = '' } = req.body || {};
  if (!reason || String(reason).trim().length < 5) {
    return res.status(400).json({ error: 'An audit reason (at least 5 characters) is required to correct a registration number' });
  }

  const db = getDb();
  const user = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.role !== 'STUDENT') {
    return res.status(400).json({ error: 'Only student accounts have a registration number' });
  }

  const setting = await db.get("SELECT setting_value FROM system_settings WHERE setting_key = 'reg_number_regex'");
  const pattern = setting?.setting_value || DEFAULT_REG_NUMBER_REGEX;
  const normalized = normalizeRegistrationNumber(registration_number);
  if (!validateRegistrationNumber(normalized, pattern)) {
    return res.status(400).json({ error: 'Registration number must start with 2xRP followed by 4 or more digits (e.g., 24RP0101 or 24RP012345)' });
  }

  const conflict = await db.get('SELECT id FROM users WHERE registration_number = ? AND id != ?', [normalized, userId]);
  if (conflict) return res.status(409).json({ error: 'Registration number already assigned to another student' });

  const previous = user.registration_number;
  await db.execute("UPDATE users SET registration_number = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [
    normalized,
    userId,
  ]);

  await recordAudit({
    actorUserId: req.user.id,
    actorRole: 'ADMIN',
    action: 'REG_NUMBER_CORRECTED',
    entityType: 'users',
    entityId: userId,
    summary: `Admin corrected registration number for student #${userId} from ${previous} to ${normalized}`,
    metadata: { previous, updated: normalized, reason: String(reason).trim() },
  });

  const updated = await db.get(
    `SELECT u.*, d.code AS department_code, d.name AS department_name
     FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`,
    [userId]
  );
  res.json({ user: sanitizeUser(updated) });
});

router.get('/departments', async (_req, res) => {
  const db = getDb();
  const departments = await db.query(
    `SELECT d.*,
            (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.role = 'HOD' AND u.is_active = 1) AS hod_count,
            (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.role = 'LECTURER' AND u.is_active = 1) AS lecturer_count,
            (SELECT COUNT(*) FROM projects p WHERE p.department_id = d.id) AS project_count
     FROM departments d
     ORDER BY d.name ASC`
  );
  res.json({ departments });
});

router.post('/departments', async (req, res) => {
  const { code, name, description = '' } = req.body || {};
  if (!code || !name) return res.status(400).json({ error: 'Department code and name are required' });
  const normalizedCode = String(code).trim().toUpperCase();
  const db = getDb();
  const exists = await db.get('SELECT id FROM departments WHERE code = ?', [normalizedCode]);
  if (exists) return res.status(409).json({ error: 'Department code already exists' });

  const result = await db.execute(
    'INSERT INTO departments (code, name, description) VALUES (?, ?, ?)',
    [normalizedCode, String(name).trim(), String(description || '').trim() || null]
  );
  await recordAudit({
    actorUserId: req.user.id,
    actorRole: 'ADMIN',
    action: 'DEPARTMENT_CREATED',
    entityType: 'departments',
    entityId: result.insertId,
    summary: `Admin created department ${normalizedCode} - ${String(name).trim()}`,
  });
  const created = await db.get('SELECT * FROM departments WHERE id = ?', [result.insertId]);
  res.status(201).json({ department: created });
});

router.get('/audit-logs', async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 100), 250);
  const db = getDb();
  const logs = await db.query(
    `SELECT a.*, u.full_name AS actor_name
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_user_id
     ORDER BY a.id DESC
     LIMIT ?`,
    [limit]
  );
  res.json({ logs });
});

router.get('/settings', async (_req, res) => {
  const db = getDb();
  const rows = await db.query('SELECT * FROM system_settings ORDER BY setting_key ASC');
  res.json({ settings: rows });
});

router.put('/settings', async (req, res) => {
  const updates = req.body?.settings || {};
  const db = getDb();
  const allowed = ['reg_number_regex', 'high_similarity_threshold', 'moderate_similarity_threshold', 'academic_year'];
  for (const key of allowed) {
    if (updates[key] !== undefined) {
      await db.execute(
        "UPDATE system_settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP WHERE setting_key = ?",
        [String(updates[key]).trim(), key]
      );
    }
  }
  await recordAudit({
    actorUserId: req.user.id,
    actorRole: 'ADMIN',
    action: 'SYSTEM_SETTINGS_UPDATED',
    entityType: 'system_settings',
    summary: 'Admin updated system settings',
    metadata: updates,
  });
  const rows = await db.query('SELECT * FROM system_settings ORDER BY setting_key ASC');
  res.json({ settings: rows });
});

export default router;
