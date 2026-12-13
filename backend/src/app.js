import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { errorDetails } from './utils/errors.js';
import authRoutes from './routes/auth.js';
import projectRoutes from './routes/projects.js';
import lecturerRoutes from './routes/lecturer.js';
import hodRoutes from './routes/hod.js';
import adminRoutes from './routes/admin.js';
import notificationRoutes from './routes/notifications.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveFrontendDist() {
  const candidate = config.frontendDist
    ? path.resolve(config.frontendDist)
    : path.resolve(__dirname, '../../frontend/dist');
  return fs.existsSync(path.join(candidate, 'index.html')) ? candidate : null;
}

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (config.isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) {
    // Needed behind Render / Railway / Nginx so req.ip (used by the login throttle) is the client IP.
    app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? Number(config.trustProxy) : config.trustProxy);
  }
  app.use(securityHeaders);
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'fyp-management-backend', dbClient: config.dbClient });
  });

  app.use('/api', authRoutes);
  app.use('/api', projectRoutes);
  app.use('/api/lecturer', lecturerRoutes);
  app.use('/api/hod', hodRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', notificationRoutes);

  // Unknown API paths must return JSON, never the SPA's index.html.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Serve the built React app (frontend/dist) from the same server when it exists.
  const distDir = resolveFrontendDist();
  if (distDir) {
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          // Vite fingerprints files under /assets, so they can be cached for a long time.
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    res.status(500).json({ error: 'Internal server error', details: errorDetails(err) });
  });

  return app;
}
