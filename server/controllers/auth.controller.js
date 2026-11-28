import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { SESSION_COOKIE } from '../middleware/auth.js';
import { signSession, verifySecret } from '../services/crypto.js';
import { validateLogin } from '../services/validation.js';
import { forbidden, unauthorized } from '../utils/errors.js';

const cookieOptions = () =>
  [
    `${SESSION_COOKIE}=%TOKEN%`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${12 * 60 * 60}`,
    config.isProduction ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ');

function setSession(res, payload) {
  const cookie = cookieOptions().replace('%TOKEN%', encodeURIComponent(signSession(payload)));
  res.setHeader('Set-Cookie', cookie);
}

function publicProfile(profile) {
  return {
    id: profile.id,
    role: profile.role,
    full_name: profile.full_name,
    email: profile.email,
    permissions: profile.permissions || {},
  };
}

export async function login(req, res) {
  const input = validateLogin(req.body);
  const db = await getDb();
  let profile;

  if (config.dbMode === 'supabase') {
    const { data, error } = await db.authAdmin.signInWithPassword({
      email: input.email,
      password: input.password,
    });
    if (error || !data?.user) throw unauthorized('Incorrect email or password', 'invalid_credentials');
    profile = await db.findProfileById(data.user.id);
    if (!profile) throw forbidden('This account is not linked to a dashboard profile');
  } else {
    profile = await db.findProfileByEmail(input.email);
    if (!profile || !(await db.verifyDemoPassword(profile, input.password))) {
      throw unauthorized('Incorrect email or password', 'invalid_credentials');
    }
  }

  if (!profile?.is_active) throw forbidden('This account is inactive. Contact an administrator.');

  if (profile.role === 'teacher') {
    if (!input.teacherCode) {
      throw unauthorized('Teacher code is required', 'teacher_code_required');
    }
    if (!verifySecret(input.teacherCode, profile.teacher_code_hash)) {
      throw unauthorized('Incorrect teacher code', 'invalid_teacher_code');
    }
  }

  setSession(res, { sub: profile.id, role: profile.role, email: profile.email });
  res.json({ ok: true, user: publicProfile(profile) });
}

export async function me(req, res) {
  if (!req.user) throw unauthorized();
  const db = await getDb();
  const profile = await db.findProfileById(req.user.id);
  if (!profile || !profile.is_active) throw unauthorized();
  const response = publicProfile(profile);
  if (profile.role === 'teacher') {
    response.teacher_code = await db.revealTeacherCode(profile.id);
    response.teacher_code_hint = profile.teacher_code_hint;
  }
  res.json({ ok: true, user: response });
}

export async function logout(_req, res) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${config.isProduction ? '; Secure' : ''}`,
  );
  res.json({ ok: true, message: 'Signed out.' });
}
