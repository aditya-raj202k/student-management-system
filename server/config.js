import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader: real environment variables always win.
const envPath = resolve(root, '.env');
if (existsSync(envPath)) {
  for (const rawLine of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!(key in process.env)) process.env[key] = value;
  }
}

const number = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  root,
  port: number(process.env.PORT, 4000),
  appUrl: process.env.APP_URL || 'http://localhost:4000',
  nodeEnv: process.env.NODE_ENV || 'development',
  dbMode: (process.env.DB_MODE || 'demo').toLowerCase(),
  demoDbPath: resolve(root, process.env.DEMO_DB_PATH || './data/demo.db'),
  sessionSecret:
    process.env.SESSION_SECRET || 'local-development-only-change-before-deploy',
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  bridgePath: resolve(root, process.env.CPP_BRIDGE_PATH || './cpp/build/student_validator'),
  markMin: number(process.env.MARK_MIN, 0),
  markMax: number(process.env.MARK_MAX, 1000),
  pageSize: number(process.env.PAGE_SIZE, 10),
};

config.isProduction = config.nodeEnv === 'production';

if (config.dbMode !== 'demo' && config.dbMode !== 'supabase') {
  throw new Error(`Invalid DB_MODE "${config.dbMode}" (expected "demo" or "supabase")`);
}

if (config.dbMode === 'supabase') {
  const missing = [
    ['SUPABASE_URL', config.supabaseUrl],
    ['SUPABASE_SERVICE_ROLE_KEY', config.supabaseServiceRoleKey],
    ['SESSION_SECRET', process.env.SESSION_SECRET],
  ].filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) {
    throw new Error(`DB_MODE=supabase requires: ${missing.join(', ')}`);
  }
}
