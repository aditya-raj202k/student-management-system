import { getDb } from '../db/index.js';
import { badRequest } from '../utils/errors.js';

export async function getStats(_req, res) {
  const db = await getDb();
  const stats = await db.stats();
  const courses = await db.courseCounts();
  res.json({ ok: true, stats, courses });
}

export async function getSettings(_req, res) {
  const db = await getDb();
  res.json({ ok: true, settings: await db.getSettings() });
}

export async function updateSettings(req, res) {
  const db = await getDb();
  const input = req.body || {};
  const patch = {};
  if (typeof input.institution_name === 'string' && input.institution_name.trim()) {
    patch.institution_name = input.institution_name.trim().slice(0, 120);
  }
  if (typeof input.contact_email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.contact_email.trim())) {
    patch.contact_email = input.contact_email.trim().toLowerCase();
  } else if (input.contact_email !== undefined) {
    throw badRequest('Enter a valid contact email.', 'validation_failed', {
      contact_email: 'Enter a valid email address.',
    });
  }
  for (const key of ['mark_min', 'mark_max', 'page_size']) {
    if (input[key] !== undefined) {
      const value = Number(input[key]);
      if (!Number.isFinite(value) || value < 0 || value > 100000) {
        throw badRequest('Invalid numeric setting.', 'validation_failed', {
          [key]: 'Enter a number between 0 and 100000.',
        });
      }
      patch[key] = value;
    }
  }
  if (patch.mark_min !== undefined && patch.mark_max !== undefined && patch.mark_min >= patch.mark_max) {
    throw badRequest('Invalid mark range.', 'validation_failed', {
      mark_max: 'Maximum must be greater than minimum.',
    });
  }
  if (!Object.keys(patch).length) throw badRequest('No settings were provided.');
  const settings = await db.updateSettings(patch);
  res.json({ ok: true, settings, message: 'Settings saved.' });
}

export async function listMessages(_req, res) {
  const db = await getDb();
  res.json({ ok: true, messages: await db.listContactMessages() });
}

export async function readMessage(req, res) {
  const db = await getDb();
  await db.markMessageRead(req.params.id);
  res.json({ ok: true, message: 'Message marked as read.' });
}

export async function deleteMessage(req, res) {
  const db = await getDb();
  await db.deleteContactMessage(req.params.id);
  res.json({ ok: true, message: 'Message deleted.' });
}

export async function getTeacherStats(_req, res) {
  const db = await getDb();
  const stats = await db.stats();
  res.json({ ok: true, stats });
}
