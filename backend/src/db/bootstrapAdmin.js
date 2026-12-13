import bcrypt from 'bcryptjs';
import { config } from '../config.js';

/**
 * Creates the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD when the users table is empty.
 * Used for MySQL deployments (the SQLite adapter seeds itself in initSqlite.js).
 * The administrator can then create lecturer and HOD accounts from the Admin dashboard.
 */
export async function bootstrapAdminIfNeeded(adapter) {
  const { email, password, name } = config.bootstrapAdmin;
  if (!email || !password) return false;

  const row = await adapter.get('SELECT COUNT(*) AS cnt FROM users');
  if (Number(row?.cnt) > 0) return false;

  await adapter.execute(
    'INSERT INTO users (full_name, email, password_hash, role, registration_number, department_id) VALUES (?, ?, ?, ?, ?, ?)',
    [name, email.trim().toLowerCase(), bcrypt.hashSync(password, 10), 'ADMIN', null, null]
  );
  return true;
}
