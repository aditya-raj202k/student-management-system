import { getDb } from '../db/index.js';
import { generateTeacherCode, hashSecret } from '../services/crypto.js';
import { validateTeacher } from '../services/validation.js';
import { conflict, notFound } from '../utils/errors.js';

function sanitize(profile) {
  if (!profile) return null;
  const {
    password_hash: _passwordHash,
    teacher_code_hash: _hash,
    teacher_code_enc: _encrypted,
    teacher_code: _code,
    ...safe
  } = profile;
  return safe;
}

async function uniqueTeacherCode(db) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateTeacherCode();
    const existing = await db.findProfileByTeacherCodeHash(hashSecret(code));
    if (!existing) return code;
  }
  throw conflict('Unable to generate a unique teacher code. Try again.', 'code_generation_failed');
}

export async function listTeachers(_req, res) {
  const db = await getDb();
  const profiles = await db.listProfiles();
  res.json({ ok: true, teachers: profiles.filter((p) => p.role === 'teacher').map(sanitize) });
}

export async function getTeacher(req, res) {
  const db = await getDb();
  const profile = await db.findProfileById(req.params.id);
  if (!profile || profile.role !== 'teacher') throw notFound('Teacher not found');
  res.json({ ok: true, teacher: sanitize(profile) });
}

export async function createTeacher(req, res) {
  const db = await getDb();
  const input = validateTeacher(req.body);
  const code = await uniqueTeacherCode(db);
  try {
    const { profile, teacherCode } = await db.createTeacherAccount({ ...input, code });
    res.status(201).json({
      ok: true,
      teacher: sanitize(profile),
      teacherCode,
      message: 'Teacher created. Share the code securely with the teacher.',
    });
  } catch (error) {
    if (String(error.message).includes('already exists')) {
      throw conflict('An account with this email already exists.', 'email_taken');
    }
    throw error;
  }
}

export async function updateTeacher(req, res) {
  const db = await getDb();
  const existing = await db.findProfileById(req.params.id);
  if (!existing || existing.role !== 'teacher') throw notFound('Teacher not found');
  const patch = validateTeacher(req.body, true);
  const updated = await db.updateProfile(existing.id, patch);
  res.json({ ok: true, teacher: sanitize(updated), message: 'Teacher updated successfully.' });
}

export async function deleteTeacher(req, res) {
  const db = await getDb();
  const existing = await db.findProfileById(req.params.id);
  if (!existing || existing.role !== 'teacher') throw notFound('Teacher not found');
  await db.deleteProfile(existing.id);
  res.json({ ok: true, message: 'Teacher deleted successfully.' });
}

export async function resetTeacherCode(req, res) {
  const db = await getDb();
  const existing = await db.findProfileById(req.params.id);
  if (!existing || existing.role !== 'teacher') throw notFound('Teacher not found');
  const code = await uniqueTeacherCode(db);
  await db.setTeacherCode(existing.id, code);
  res.json({ ok: true, teacherCode: code, message: 'Teacher code reset successfully.' });
}

export async function revealTeacherCode(req, res) {
  const db = await getDb();
  const existing = await db.findProfileById(req.params.id);
  if (!existing || existing.role !== 'teacher') throw notFound('Teacher not found');
  const teacherCode = await db.revealTeacherCode(existing.id);
  if (!teacherCode) throw notFound('No teacher code is stored for this account.');
  res.json({ ok: true, teacherCode });
}

export function setTeacherActive(active) {
  return async (req, res) => {
    const db = await getDb();
    const existing = await db.findProfileById(req.params.id);
    if (!existing || existing.role !== 'teacher') throw notFound('Teacher not found');
    const updated = await db.updateProfile(existing.id, { is_active: active });
    res.json({
      ok: true,
      teacher: sanitize(updated),
      message: active ? 'Teacher activated.' : 'Teacher deactivated.',
    });
  };
}
