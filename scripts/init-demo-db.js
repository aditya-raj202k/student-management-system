import { getDb, closeDb } from '../server/db/index.js';

const db = await getDb();
const settings = await db.getSettings();
const profiles = await db.listProfiles();
const result = await db.listPublicStudents({ limit: 1000, page: 1 });
console.log(`Demo database ready: ${db.path || 'Supabase'}`);
console.log(`Profiles seeded: ${profiles.map((p) => `${p.role}:${p.email}`).join(', ')}`);
console.log(`Public directory records: ${result.total}`);
console.log(`Mark range: ${settings.mark_min}–${settings.mark_max}`);
await closeDb();
