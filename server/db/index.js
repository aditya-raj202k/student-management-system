import { config } from '../config.js';
import { SqliteDb } from './sqlite.js';
import { SupabaseDb } from './supabase.js';

let instance = null;

export async function getDb() {
  if (!instance) {
    instance = config.dbMode === 'supabase' ? new SupabaseDb() : new SqliteDb();
    await instance.init();
  }
  return instance;
}

export function setDb(db) {
  instance = db;
  return db;
}

export async function closeDb() {
  if (instance) instance.close?.();
  instance = null;
}
