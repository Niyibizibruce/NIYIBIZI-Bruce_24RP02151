const isProduction = process.env.NODE_ENV === 'production';

const DEV_JWT_SECRET = 'rp-musanze-fyp-dev-secret-change-in-prod';
const PLACEHOLDER_SECRETS = new Set([
  DEV_JWT_SECRET,
  'change-this-to-a-strong-random-secret',
  'changeme',
  'secret',
]);

function resolveJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (isProduction) {
    if (!secret || secret.length < 32 || PLACEHOLDER_SECRETS.has(secret)) {
      throw new Error(
        'JWT_SECRET must be set to a random value of at least 32 characters when NODE_ENV=production. ' +
          "Generate one with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
      );
    }
    return secret;
  }
  return secret || DEV_JWT_SECRET;
}

function parseBool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

export const config = {
  isProduction,
  port: Number(process.env.PORT || 4000),
  host: process.env.HOST || '0.0.0.0',
  jwtSecret: resolveJwtSecret(),
  dbClient: (process.env.DB_CLIENT || 'sqlite').toLowerCase(),
  sqlitePath: process.env.SQLITE_PATH || './data/fyp.sqlite',
  mysql: {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'fyp_management',
  },
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8001',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 4500),
  // In production the SPA is served by this same server (same origin), so CORS is off by default.
  corsOrigin: process.env.CORS_ORIGIN || (isProduction ? false : '*'),
  trustProxy: process.env.TRUST_PROXY || '',
  frontendDist: process.env.FRONTEND_DIST || '',
  // Demo accounts + sample projects (see README). Set SEED_DEMO_DATA=false for a real deployment.
  seedDemoData: parseBool(process.env.SEED_DEMO_DATA, true),
  bootstrapAdmin: {
    email: process.env.ADMIN_EMAIL || '',
    password: process.env.ADMIN_PASSWORD || '',
    name: process.env.ADMIN_NAME || 'System Administrator',
  },
};

export const PROJECT_CATEGORIES = [
  'Software & Web Systems',
  'AI, Data Science & Analytics',
  'IoT, Embedded & Automation',
  'Networking & Cybersecurity',
  'Civil, Construction & Water Systems',
  'Agricultural & Food Technology',
  'Hospitality & Operations Management',
  'E-Commerce & Digital Business',
];

export const PROJECT_STATUSES = {
  DRAFT: 'Draft',
  IN_PROGRESS: 'In Progress',
  UNDER_LECTURER_REVIEW: 'Under Lecturer Review',
  PENDING_HOD_APPROVAL: 'Pending HOD Approval',
  REVISION_REQUIRED: 'Revision Required',
  APPROVED: 'Approved',
};
