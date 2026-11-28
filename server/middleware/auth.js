import { getDb } from '../db/index.js';
import { parseCookies, verifySession } from '../services/crypto.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export const SESSION_COOKIE = 'sms_session';

/** Reads the signed, httpOnly session cookie and loads the *current* profile. */
export async function attachUser(req, _res, next) {
  try {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const payload = token ? verifySession(token) : null;
    req.user = null;
    req.sessionToken = token || null;
    if (!payload) return next();

    const db = await getDb();
    const profile = await db.findProfileById(payload.sub);
    if (!profile || !profile.is_active || profile.role !== payload.role) return next();

    req.user = {
      id: profile.id,
      role: profile.role,
      email: profile.email,
      full_name: profile.full_name,
      permissions: profile.permissions || {},
    };
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  return next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'admin') return next(forbidden('Admin access required'));
  return next();
}

export function requireTeacher(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'teacher') return next(forbidden('Teacher access required'));
  return next();
}

export function canViewAllStudents(user) {
  return user?.role === 'admin' || user?.permissions?.viewAnyStudent === true;
}

export function canEditStudent(user, student) {
  if (user?.role === 'admin') return true;
  if (!user || !student) return false;
  if (user.permissions?.editAnyStudent === true) return true;
  return student.created_by === user.id;
}

export function canDeleteStudent(user, student) {
  if (user?.role === 'admin') return true;
  if (!user || !student) return false;
  if (user.permissions?.deleteAnyStudent === true) return true;
  return student.created_by === user.id;
}
