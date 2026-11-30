import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';
import { conflict, notFound } from '../utils/errors.js';
import {
  decryptSecret,
  encryptSecret,
  generateTeacherCode,
  hashSecret,
  newId,
} from '../services/crypto.js';

const DEFAULT_SETTINGS = {
  institution_name: 'Northstar Institute of Technology',
  contact_email: 'admissions@northstar.example',
  mark_min: String(config.markMin),
  mark_max: String(config.markMax),
  page_size: String(config.pageSize),
};

const PROFILE_COLUMNS =
  'id, role, full_name, email, teacher_code_hash, teacher_code_enc, teacher_code_hint, is_active, permissions, created_at, updated_at';

function unwrap(result, message = 'Database request failed') {
  if (result.error) throw new Error(`${message}: ${result.error.message}`);
  return result.data;
}

function isUnique(error) {
  return String(error?.message || '').toLowerCase().includes('duplicate') ||
    String(error?.code || '') === '23505';
}

function safeJson(value, fallback) {
  if (typeof value === 'object' && value !== null) return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

const profileFromRow = (row) =>
  row ? { ...row, permissions: safeJson(row.permissions, {}), teacher_code: null } : null;

export class SupabaseDb {
  constructor() {
    this.client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  async init() {
    const rows = Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value }));
    const { error } = await this.client.from('settings').upsert(rows, { onConflict: 'key' });
    if (error) throw new Error(`Unable to initialise settings: ${error.message}`);
    return this;
  }

  get authAdmin() {
    return this.client.auth.admin;
  }

  async getSettings() {
    const rows = unwrap(await this.client.from('settings').select('key, value'));
    return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  }

  async updateSettings(patch) {
    const rows = Object.entries(patch).map(([key, value]) => ({ key, value: String(value) }));
    unwrap(
      await this.client.from('settings').upsert(rows, { onConflict: 'key' }),
      'Unable to save settings',
    );
    return this.getSettings();
  }

  async findProfileByEmail(email) {
    const row = unwrap(
      await this.client
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('email', String(email).trim().toLowerCase())
        .maybeSingle(),
    );
    return profileFromRow(row);
  }

  async findProfileById(id) {
    const row = unwrap(
      await this.client.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle(),
    );
    return profileFromRow(row);
  }

  async findProfileByTeacherCodeHash(hash) {
    const row = unwrap(
      await this.client
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('teacher_code_hash', hash)
        .maybeSingle(),
    );
    return profileFromRow(row);
  }

  async verifyDemoPassword() {
    return false; // Supabase Auth verifies passwords server-side.
  }

  async listProfiles() {
    const rows = unwrap(
      await this.client.from('profiles').select(PROFILE_COLUMNS).order('created_at'),
    );
    return rows.map(profileFromRow);
  }

  async createTeacherAccount({ full_name: fullName, email, password, permissions = {}, code }) {
    const normalisedEmail = email.trim().toLowerCase();
    const authResult = await this.authAdmin.createUser({
      email: normalisedEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (authResult.error) {
      if (String(authResult.error.message).toLowerCase().includes('registered')) {
        throw conflict('An account with this email already exists', 'email_taken');
      }
      throw new Error(`Unable to create login: ${authResult.error.message}`);
    }
    const id = authResult.data.user.id;
    const teacherCode = code || generateTeacherCode();
    try {
      const inserted = unwrap(
        await this.client
          .from('profiles')
          .insert({
            id,
            role: 'teacher',
            full_name: fullName,
            email: normalisedEmail,
            teacher_code_hash: hashSecret(teacherCode),
            teacher_code_enc: encryptSecret(teacherCode),
            teacher_code_hint: `${teacherCode.slice(0, 7)}…${teacherCode.slice(-4)}`,
            is_active: true,
            permissions,
          })
          .select(PROFILE_COLUMNS)
          .single(),
        'Unable to create teacher profile',
      );
      return { profile: profileFromRow(inserted), teacherCode };
    } catch (error) {
      await this.authAdmin.deleteUser(id);
      throw isUnique(error)
        ? conflict('A profile with this email already exists', 'email_taken')
        : error;
    }
  }

  async updateProfile(id, patch) {
    const allowed = ['full_name', 'email', 'is_active', 'permissions'];
    const payload = {};
    for (const [key, value] of Object.entries(patch)) {
      if (allowed.includes(key)) payload[key] = value;
    }
    if (payload.email) payload.email = payload.email.trim().toLowerCase();
    if (Object.keys(payload).length) {
      const row = unwrap(
        await this.client
          .from('profiles')
          .update(payload)
          .eq('id', id)
          .select(PROFILE_COLUMNS)
          .maybeSingle(),
        'Unable to update profile',
      );
      if (!row) throw notFound('Teacher not found');
      if (payload.email || patch.password) {
        const authPatch = {};
        if (payload.email) authPatch.email = payload.email;
        if (patch.password) authPatch.password = patch.password;
        const { error } = await this.authAdmin.updateUserById(id, authPatch);
        if (error) throw new Error(`Unable to update login: ${error.message}`);
      }
      return profileFromRow(row);
    }
    if (patch.password) {
      const { error } = await this.authAdmin.updateUserById(id, { password: patch.password });
      if (error) throw new Error(`Unable to update password: ${error.message}`);
    }
    return this.findProfileById(id);
  }

  async setTeacherCode(id, code) {
    unwrap(
      await this.client
        .from('profiles')
        .update({
          teacher_code_hash: hashSecret(code),
          teacher_code_enc: encryptSecret(code),
          teacher_code_hint: `${code.slice(0, 7)}…${code.slice(-4)}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id),
      'Unable to reset teacher code',
    );
    return code;
  }

  async revealTeacherCode(id) {
    const row = unwrap(
      await this.client.from('profiles').select('teacher_code_enc').eq('id', id).maybeSingle(),
    );
    return row ? decryptSecret(row.teacher_code_enc) : null;
  }

  async deleteProfile(id) {
    unwrap(await this.client.from('profiles').delete().eq('id', id), 'Unable to delete teacher');
    const { error } = await this.authAdmin.deleteUser(id);
    if (error && !String(error.message).includes('not found')) {
      throw new Error(`Unable to delete login: ${error.message}`);
    }
    return { deleted: true };
  }

  async createStudent(student) {
    const row = unwrap(
      await this.client
        .from('students')
        .insert({
          id: student.id || newId(),
          roll_number: student.roll_number,
          name: student.name,
          course: student.course || '',
          branch: student.branch || '',
          semester: student.semester || '',
          email: student.email,
          contact_number: student.contact_number,
          date_of_birth: student.date_of_birth || null,
          gender: student.gender || null,
          address: student.address || '',
          marks: student.marks,
          percentage: student.percentage ?? null,
          admission_year: student.admission_year ?? null,
          photo_url: student.photo_url || null,
          created_by: student.created_by || null,
        })
        .select('*')
        .single(),
      'Unable to create student',
    );
    return row;
  }

  async getStudent(id) {
    return unwrap(await this.client.from('students').select('*').eq('id', id).maybeSingle());
  }

  async getStudentByRoll(roll) {
    return unwrap(
      await this.client.from('students').select('*').eq('roll_number', roll).maybeSingle(),
    );
  }

  applyFilters(query, filters = {}, publicOnly = false) {
    let next = query;
    if (!publicOnly && filters.ownerId) next = next.eq('created_by', filters.ownerId);
    if (filters.q) {
      const term = String(filters.q).replace(/[,()%]/g, '').slice(0, 80);
      if (term) {
        const fields = publicOnly
          ? ['name', 'roll_number']
          : ['name', 'roll_number', 'course', 'branch', 'email'];
        next = next.or(fields.map((field) => `${field}.ilike.%${term}%`).join(','));
      }
    }
    for (const field of ['course', 'branch', 'semester']) {
      if (filters[field] && !publicOnly) next = next.eq(field, filters[field]);
    }
    return next;
  }

  async listStudents(filters = {}) {
    const sortColumns = {
      name: 'name', roll_number: 'roll_number', course: 'course', marks: 'marks', created_at: 'created_at',
    };
    const sort = sortColumns[filters.sort] || 'created_at';
    const ascending = filters.dir === 'asc';
    const limit = Math.min(Math.max(Number(filters.limit) || 10, 1), 100);
    const page = Math.max(Number(filters.page) || 1, 1);
    const offset = (page - 1) * limit;
    let query = this.applyFilters(
      this.client.from('students').select('*', { count: 'exact' }),
      filters,
    );
    query = query.order(sort, { ascending }).order('id', { ascending: true }).range(offset, offset + limit - 1);
    const { data, count, error } = await query;
    if (error) throw new Error(`Unable to list students: ${error.message}`);
    const total = Number(count || 0);
    return {
      items: data || [],
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async listPublicStudents(filters = {}) {
    const limit = Math.min(Math.max(Number(filters.limit) || 10, 1), 100);
    const page = Math.max(Number(filters.page) || 1, 1);
    const offset = (page - 1) * limit;
    const direction = filters.dir === 'asc';
    const sort = filters.sort === 'roll_number' ? 'roll_number' : 'name';
    let query = this.applyFilters(
      this.client.from('students').select('name, roll_number', { count: 'exact' }),
      { q: filters.q },
      true,
    );
    query = query.order(sort, { ascending: direction }).range(offset, offset + limit - 1);
    const { data, count, error } = await query;
    if (error) throw new Error(`Unable to list public students: ${error.message}`);
    const rows = data || [];
    const total = Number(count || 0);
    return {
      items: rows.map((r) => ({ name: r.name, roll_number: r.roll_number })),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async updateStudent(id, patch) {
    const row = unwrap(
      await this.client.from('students').update(patch).eq('id', id).select('*').maybeSingle(),
      'Unable to update student',
    );
    if (!row) throw notFound('Student not found');
    return row;
  }

  async deleteStudent(id) {
    const result = await this.client.from('students').delete().eq('id', id).select('id');
    if (result.error) throw new Error(result.error.message);
    if (!result.data?.length) throw notFound('Student not found');
    return { deleted: true };
  }

  async saveStudentUpload(studentId, upload) {
    const row = unwrap(
      await this.client
        .from('student_uploads')
        .upsert({
          student_id: studentId,
          file_name: upload.fileName,
          content_type: upload.contentType,
          size: upload.size,
          content_base64: upload.data.toString('base64'),
          uploaded_by: upload.uploadedBy || null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'student_id' })
        .select('file_name, content_type, size, created_at, updated_at')
        .single(),
      'Unable to save the uploaded file',
    );
    return this.getStudentUploadMeta(studentId);
  }

  async getStudentUpload(studentId) {
    const row = unwrap(
      await this.client
        .from('student_uploads')
        .select('file_name, content_type, size, content_base64, uploaded_by, created_at, updated_at')
        .eq('student_id', studentId)
        .maybeSingle(),
      'Unable to read the uploaded file',
    );
    if (!row) return null;
    return {
      fileName: row.file_name,
      contentType: row.content_type,
      size: Number(row.size),
      data: Buffer.from(row.content_base64, 'base64'),
      uploadedBy: row.uploaded_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async getStudentUploadMeta(studentId) {
    const row = unwrap(
      await this.client
        .from('student_uploads')
        .select('file_name, content_type, size, created_at, updated_at')
        .eq('student_id', studentId)
        .maybeSingle(),
      'Unable to read upload details',
    );
    if (!row) return { has_upload: false, file_name: null, content_type: null, size: 0 };
    return {
      has_upload: true,
      file_name: row.file_name,
      content_type: row.content_type,
      size: Number(row.size),
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  async deleteStudentUpload(studentId) {
    const result = await this.client
      .from('student_uploads')
      .delete()
      .eq('student_id', studentId)
      .select('student_id');
    if (result.error) throw new Error(result.error.message);
    if (!result.data?.length) throw notFound('No upload found for this student');
    return { deleted: true };
  }

  async stats(ownerId = null) {
    let query = this.client.from('students').select('marks, created_by');
    if (ownerId) query = query.eq('created_by', ownerId);
    const rows = unwrap(await query, 'Unable to load statistics');
    const marks = rows.map((r) => Number(r.marks)).filter(Number.isFinite);
    const teachers = unwrap(
      await this.client.from('profiles').select('id, is_active').eq('role', 'teacher'),
    );
    const average = marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : 0;
    return {
      total_students: rows.length,
      average_marks: Number(average.toFixed(2)),
      highest_marks: marks.length ? Math.max(...marks) : 0,
      lowest_marks: marks.length ? Math.min(...marks) : 0,
      total_teachers: ownerId ? undefined : teachers.length,
      active_teachers: ownerId ? undefined : teachers.filter((t) => t.is_active).length,
    };
  }

  async courseCounts(ownerId = null) {
    let query = this.client.from('students').select('course');
    if (ownerId) query = query.eq('created_by', ownerId);
    const rows = unwrap(await query, 'Unable to load course statistics');
    const counts = new Map();
    for (const row of rows) counts.set(row.course || 'Unspecified', (counts.get(row.course || 'Unspecified') || 0) + 1);
    return [...counts.entries()]
      .map(([course, count]) => ({ course, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }

  async createContactMessage(message) {
    const row = unwrap(
      await this.client
        .from('contact_messages')
        .insert({
          id: newId(),
          name: message.name,
          email: message.email,
          subject: message.subject || '',
          message: message.message,
        })
        .select('id')
        .single(),
      'Unable to save your message',
    );
    return { id: row.id, received: true };
  }

  async listContactMessages() {
    return unwrap(
      await this.client
        .from('contact_messages')
        .select('id, name, email, subject, message, created_at, is_read')
        .order('created_at', { ascending: false })
        .limit(100),
    );
  }

  async markMessageRead(id) {
    unwrap(await this.client.from('contact_messages').update({ is_read: true }).eq('id', id));
    return { updated: true };
  }

  async deleteContactMessage(id) {
    unwrap(await this.client.from('contact_messages').delete().eq('id', id));
    return { deleted: true };
  }

  close() {
    // Supabase client is stateless here; nothing to close.
  }
}

export { isUnique };
