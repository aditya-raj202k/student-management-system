import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { validateContact } from '../services/validation.js';

export async function getConfig(_req, res) {
  const db = await getDb();
  const settings = await db.getSettings();
  res.json({
    ok: true,
    config: {
      institution_name: settings.institution_name,
      contact_email: settings.contact_email,
      mark_min: Number(settings.mark_min),
      mark_max: Number(settings.mark_max),
      page_size: Number(settings.page_size),
      db_mode: config.dbMode,
    },
  });
}

export async function getPublicStudents(req, res) {
  const db = await getDb();
  const result = await db.listPublicStudents({
    q: typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '',
    sort: req.query.sort === 'roll_number' ? 'roll_number' : 'name',
    dir: req.query.dir === 'desc' ? 'desc' : 'asc',
    page: req.query.page,
    limit: req.query.limit || 10,
  });
  // Explicit allow-list: no private student field can ever leave this endpoint.
  res.json({
    ok: true,
    students: result.items.map(({ name, roll_number }) => ({ name, roll_number })),
    pagination: { total: result.total, page: result.page, pages: result.pages, limit: result.limit },
  });
}

export async function postContact(req, res) {
  const input = validateContact(req.body);
  const db = await getDb();
  const saved = await db.createContactMessage(input);
  res.status(201).json({ ok: true, ...saved, message: 'Thanks! Your message has been received.' });
}
