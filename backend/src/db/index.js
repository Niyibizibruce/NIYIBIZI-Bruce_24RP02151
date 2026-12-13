import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

let adapter = null;

function convertParams(params) {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

export async function initDb({ sqlitePathOverride } = {}) {
  if (adapter) return adapter;

  if (config.dbClient === 'mysql') {
    const mysql = await import('mysql2/promise');
    const pool = mysql.createPool({
      host: config.mysql.host,
      port: config.mysql.port,
      user: config.mysql.user,
      password: config.mysql.password,
      database: config.mysql.database,
      waitForConnections: true,
      connectionLimit: 10,
      namedPlaceholders: false,
    });

    adapter = {
      client: 'mysql',
      async query(sql, params = []) {
        const [rows] = await pool.execute(sql, convertParams(params));
        return rows;
      },
      async get(sql, params = []) {
        const [rows] = await pool.execute(sql, convertParams(params));
        return rows[0] || null;
      },
      async execute(sql, params = []) {
        const [result] = await pool.execute(sql, convertParams(params));
        return { insertId: result.insertId, affectedRows: result.affectedRows };
      },
      async close() {
        await pool.end();
        adapter = null;
      },
    };
    const { bootstrapAdminIfNeeded } = await import('./bootstrapAdmin.js');
    await bootstrapAdminIfNeeded(adapter);
    return adapter;
  }

  // Built-in Node.js SQLite adapter (zero external DB binary required for local dev & tests)
  const { DatabaseSync } = await import('node:sqlite');
  const dbPath = sqlitePathOverride || config.sqlitePath;
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');

  const { ensureSqliteSchemaAndSeed } = await import('./initSqlite.js');
  await ensureSqliteSchemaAndSeed(db);

  adapter = {
    client: 'sqlite',
    raw: db,
    async query(sql, params = []) {
      const stmt = db.prepare(sql);
      return stmt.all(...convertParams(params));
    },
    async get(sql, params = []) {
      const stmt = db.prepare(sql);
      return stmt.get(...convertParams(params)) || null;
    },
    async execute(sql, params = []) {
      const stmt = db.prepare(sql);
      const res = stmt.run(...convertParams(params));
      return {
        insertId: Number(res.lastInsertRowid || 0),
        affectedRows: Number(res.changes || 0),
      };
    },
    async close() {
      db.close();
      adapter = null;
    },
  };
  return adapter;
}

export function getDb() {
  if (!adapter) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return adapter;
}

export async function resetDbForTests(sqlitePath = ':memory:') {
  if (adapter) {
    await adapter.close();
  }
  return initDb({ sqlitePathOverride: sqlitePath });
}
