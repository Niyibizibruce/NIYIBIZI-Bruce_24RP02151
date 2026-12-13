import { errorDetails } from '../utils/errors.js';
import express from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/index.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { clearFailures, isThrottled, recordFailure } from '../utils/loginThrottle.js';
import {
  DEFAULT_REG_NUMBER_REGEX,
  normalizeRegistrationNumber,
  sanitizeUser,
  validateEmail,
  validateRegistrationNumber,
} from '../utils/validation.js';

const router = express.Router();

router.get('/departments', async (_req, res) => {
  const db = getDb();
  const departments = await db.query('SELECT id, code, name, description FROM departments ORDER BY name ASC');
  res.json({ departments });
});

router.post('/auth/register', async (req, res) => {
  try {
    const { full_name, email, password, registration_number, department_id } = req.body || {};
    if (!full_name || String(full_name).trim().length < 2) {
      return res.status(400).json({ error: 'Full name is required' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ error: 'Valid email address is required' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const db = getDb();
    const setting = await db.get("SELECT setting_value FROM system_settings WHERE setting_key = 'reg_number_regex'");
    const pattern = setting?.setting_value || DEFAULT_REG_NUMBER_REGEX;
    const normalizedRegNo = normalizeRegistrationNumber(registration_number);

    if (!validateRegistrationNumber(normalizedRegNo, pattern)) {
      return res.status(400).json({
        error: 'Registration number must start with 2xRP followed by 4 or more digits (e.g., 24RP0101 or 24RP012345)',
      });
    }

    if (!department_id) {
      return res.status(400).json({ error: 'Department selection is required' });
    }
    const dept = await db.get('SELECT id, code, name FROM departments WHERE id = ?', [Number(department_id)]);
    if (!dept) {
      return res.status(400).json({ error: 'Selected department does not exist' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await db.get(
      'SELECT id, email, registration_number FROM users WHERE email = ? OR registration_number = ?',
      [normalizedEmail, normalizedRegNo]
    );
    if (existing) {
      return res.status(409).json({
        error: existing.email === normalizedEmail
          ? 'An account with this email already exists'
          : 'This registration number is already registered',
      });
    }

    const hash = await bcrypt.hash(String(password), 10);
    const result = await db.execute(
      `INSERT INTO users (full_name, email, password_hash, role, registration_number, department_id, is_active)
       VALUES (?, ?, ?, 'STUDENT', ?, ?, 1)`,
      [String(full_name).trim(), normalizedEmail, hash, normalizedRegNo, dept.id]
    );

    const created = await db.get(
      `SELECT u.*, d.code AS department_code, d.name AS department_name
       FROM users u LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = ?`,
      [result.insertId]
    );

    await recordAudit({
      actorUserId: created.id,
      actorRole: 'STUDENT',
      action: 'STUDENT_SELF_REGISTERED',
      entityType: 'users',
      entityId: created.id,
      summary: `Student ${created.full_name} (${created.registration_number}) self-registered in ${dept.code}`,
      metadata: { department_id: dept.id },
    });

    const token = signToken(created);
    return res.status(201).json({
      token,
      user: sanitizeUser(created),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Registration failed', details: errorDetails(err) });
  }
});

router.post('/auth/login', async (req, res) => {
  try {
    const { identifier, email, password } = req.body || {};
    const loginKey = String(identifier || email || '').trim();
    if (!loginKey || !password) {
      return res.status(400).json({ error: 'Email or registration number and password are required' });
    }

    const clientIp = req.ip || 'unknown';
    if (isThrottled(clientIp, loginKey)) {
      return res.status(429).json({ error: 'Too many failed login attempts. Please wait 15 minutes and try again.' });
    }

    const db = getDb();
    const user = await db.get(
      `SELECT u.*, d.code AS department_code, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE LOWER(u.email) = LOWER(?) OR UPPER(u.registration_number) = UPPER(?)`,
      [loginKey, loginKey]
    );

    if (!user || !(await bcrypt.compare(String(password), user.password_hash))) {
      recordFailure(clientIp, loginKey);
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    clearFailures(clientIp, loginKey);
    if (!user.is_active) {
      return res.status(403).json({ error: 'Account is deactivated. Contact the administrator.' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Login failed', details: errorDetails(err) });
  }
});

router.get('/auth/me', authenticate, async (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

export default router;
