async function main() {
  // Imported lazily so configuration errors (e.g. missing JWT_SECRET in production)
  // are reported as a clear one-line message instead of a stack trace.
  const { config } = await import('./src/config.js');
  const { initDb } = await import('./src/db/index.js');
  const { createApp } = await import('./src/app.js');

  const db = await initDb();
  const app = createApp();

  if (config.isProduction && config.seedDemoData) {
    console.warn(
      '[warning] SEED_DEMO_DATA is enabled: publicly documented demo accounts exist. ' +
        'Set SEED_DEMO_DATA=false for a real deployment.'
    );
  }
  if (!config.bootstrapAdmin.email && (config.dbClient === 'mysql' || !config.seedDemoData)) {
    const row = await db.get('SELECT COUNT(*) AS cnt FROM users');
    if (Number(row?.cnt) === 0) {
      console.warn('[warning] No users exist. Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first administrator.');
    }
  }

  const server = app.listen(config.port, config.host, () => {
    console.log(`FYP Management Backend listening on http://localhost:${config.port} (DB: ${config.dbClient})`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      try {
        await db.close();
      } finally {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Failed to start backend server:', err.message);
  process.exit(1);
});
