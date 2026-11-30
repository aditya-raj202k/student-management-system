import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { config } from '../config.js';
import { conflict, notFound } from '../utils/errors.js';
import {
  decryptSecret,
  encryptSecret,
  generateTeacherCode,
  hashSecret,
  newId,
  verifySecret,
} from '../services/crypto.js';

const now = () => new Date().toISOString();

const DEFAULT_SETTINGS = {
  institution_name: 'Northstar Institute of Technology',
  contact_email: 'admissions@northstar.example',
  mark_min: String(config.markMin),
  mark_max: String(config.markMax),
  page_size: String(config.pageSize),
};

const PROFILE_COLUMNS = `
  id, role, full_name, email, password_hash, teacher_code_hash, teacher_code_enc,
  teacher_code_hint, is_active, permissions, created_at, updated_at
`;

function profileFromRow(row) {
  if (!row) return null;
  return {
    ...row,
    is_active: Boolean(row.is_active),
    permissions: safeJson(row.permissions, {}),
    teacher_code: null,
  };
}

function studentFromRow(row) {
  if (!row) return null;
  return {
    ...row,
    marks: row.marks == null ? null : Number(row.marks),
    percentage: row.percentage == null ? null : Number(row.percentage),
  };
}

function safeJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export class SqliteDb {
  constructor(path = config.demoDbPath) {
    this.path = resolve(path);
    mkdirSync(dirname(this.path), { recursive: true });
    this.db = new DatabaseSync(this.path);
    this.db.exec('PRAGMA foreign_keys = ON');
    this.createSchema();
  }

  createSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('admin', 'teacher')),
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT,
        teacher_code_hash TEXT,
        teacher_code_enc TEXT,
        teacher_code_hint TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        permissions TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS students (
        id TEXT PRIMARY KEY,
        roll_number TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        course TEXT NOT NULL DEFAULT '',
        branch TEXT NOT NULL DEFAULT '',
        semester TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL,
        contact_number TEXT NOT NULL,
        date_of_birth TEXT,
        gender TEXT,
        address TEXT NOT NULL DEFAULT '',
        marks REAL NOT NULL,
        percentage REAL,
        admission_year INTEGER,
        photo_url TEXT,
        created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS contact_messages (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        subject TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL,
        created_at TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS student_uploads (
        student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
        file_name TEXT NOT NULL,
        content_type TEXT NOT NULL,
        size INTEGER NOT NULL,
        data BLOB NOT NULL,
        uploaded_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_students_created_by ON students(created_by);
      CREATE INDEX IF NOT EXISTS idx_students_roll ON students(roll_number);
      CREATE INDEX IF NOT EXISTS idx_students_name ON students(name);
      CREATE INDEX IF NOT EXISTS idx_students_course ON students(course);
      CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);
      CREATE INDEX IF NOT EXISTS idx_uploads_uploaded_by ON student_uploads(uploaded_by);
      CREATE INDEX IF NOT EXISTS idx_messages_created_at ON contact_messages(created_at);
    `);
  }

  async init() {
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      this.db
        .prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)')
        .run(key, value);
    }
    const count = this.db.prepare('SELECT COUNT(*) AS count FROM profiles').get().count;
    if (count === 0) this.seed();
    return this;
  }

  seed() {
    const timestamp = now();
    const adminId = '00000000-0000-4000-8000-000000000001';
    const teacherId = '00000000-0000-4000-8000-000000000002';
    const code = 'TCH-DEMO-2026';

    const insertProfile = this.db.prepare(`
      INSERT INTO profiles (
        ${PROFILE_COLUMNS}
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertProfile.run(
      adminId,
      'admin',
      'Demo Administrator',
      'admin@demo.local',
      hashSecret('Admin@12345'),
      null,
      null,
      null,
      1,
      JSON.stringify({ manageTeachers: true, editAnyStudent: true, deleteAnyStudent: true, viewAnyStudent: true }),
      timestamp,
      timestamp,
    );

    insertProfile.run(
      teacherId,
      'teacher',
      'Demo Teacher',
      'teacher@demo.local',
      hashSecret('Teacher@123'),
      hashSecret(code),
      encryptSecret(code),
      `${code.slice(0, 7)}…${code.slice(-4)}`,
      1,
      JSON.stringify({ editAnyStudent: false, deleteAnyStudent: false, viewAnyStudent: false }),
      timestamp,
      timestamp,
    );

    const legacyPath = resolve(config.root, 'studentRecord.txt');
    if (existsSync(legacyPath)) {
      const insertStudent = this.db.prepare(`
        INSERT OR IGNORE INTO students (
          id, roll_number, name, course, branch, semester, email, contact_number,
          date_of_birth, gender, address, marks, percentage, admission_year,
          photo_url, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, NULL, ?, ?, ?)
      `);
      const seen = new Set();
      for (const line of readFileSync(legacyPath, 'utf8').split(/\r?\n/)) {
        if (!line.trim()) continue;
        const [name, roll, course, email, contact, marks, address] = line.split('|||');
        if (!name || !roll) continue;
        const key = roll.trim().toLowerCase();
        if (seen.has(key)) continue; // original file has duplicate rolls; DB enforces uniqueness
        seen.add(key);
        const numericMarks = Number(marks);
        insertStudent.run(
          newId(),
          roll.trim(),
          name.trim(),
          (course || '').trim(),
          '',
          '',
          (email || '').trim(),
          (contact || '').trim(),
          (address || '').trim(),
          Number.isFinite(numericMarks) ? numericMarks : 0,
          Number.isFinite(numericMarks) ? Number((numericMarks / Number(config.markMax || 1000) * 100).toFixed(2)) : null,
          adminId,
          timestamp,
          timestamp,
        );
      }
    }
  }

  async getSettings() {
    const rows = this.db.prepare('SELECT key, value FROM settings').all();
    return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  }

  async updateSettings(patch) {
    const statement = this.db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    for (const [key, value] of Object.entries(patch)) {
      statement.run(key, String(value));
    }
    return this.getSettings();
  }

  async findProfileByEmail(email) {
    const row = this.db
      .prepare(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE email = ? COLLATE NOCASE`)
      .get(String(email).trim());
    return profileFromRow(row);
  }

  async findProfileById(id) {
    const row = this.db.prepare(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = ?`).get(id);
    return profileFromRow(row);
  }

  async findProfileByTeacherCodeHash(hash) {
    const row = this.db
      .prepare(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE teacher_code_hash = ?`)
      .get(hash);
    return profileFromRow(row);
  }

  async verifyDemoPassword(profile, password) {
    return verifySecret(password, profile?.password_hash);
  }

  async listProfiles() {
    const rows = this.db
      .prepare(`SELECT ${PROFILE_COLUMNS} FROM profiles ORDER BY created_at ASC, full_name ASC`)
      .all();
    return rows.map(profileFromRow);
  }

  async createTeacherAccount({ full_name: fullName, email, password, permissions = {}, code }) {
    const timestamp = now();
    const id = newId();
    const teacherCode = code || generateTeacherCode();
    const codeHash = hashSecret(teacherCode);
    try {
      this.db
        .prepare(`INSERT INTO profiles (${PROFILE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          id,
          'teacher',
          fullName,
          email.trim().toLowerCase(),
          hashSecret(password),
          codeHash,
          encryptSecret(teacherCode),
          `${teacherCode.slice(0, 7)}…${teacherCode.slice(-4)}`,
          1,
          JSON.stringify(permissions),
          timestamp,
          timestamp,
        );
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) {
        throw conflict('A profile with this email already exists', 'email_taken');
      }
      throw error;
    }
    return { profile: await this.findProfileById(id), teacherCode };
  }

  async updateProfile(id, patch) {
    const allowed = ['full_name', 'email', 'is_active', 'permissions', 'password'];
    const entries = Object.entries(patch).filter(([key]) => allowed.includes(key));
    if (!entries.length) return this.findProfileById(id);
    const assignments = entries.map(([key]) => (key === 'password' ? 'password_hash = ?' : `${key} = ?`));
    const values = entries.map(([key, value]) => {
      if (key === 'password') return hashSecret(value);
      if (key === 'permissions') return JSON.stringify(value);
      if (key === 'is_active') return value ? 1 : 0;
      return value;
    });
    try {
      this.db
        .prepare(`UPDATE profiles SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?`)
        .run(...values, now(), id);
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) {
        throw conflict('A profile with this email already exists', 'email_taken');
      }
      throw error;
    }
    return this.findProfileById(id);
  }

  async setTeacherCode(id, code) {
    const hash = hashSecret(code);
    this.db
      .prepare(`
        UPDATE profiles
        SET teacher_code_hash = ?, teacher_code_enc = ?, teacher_code_hint = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        hash,
        encryptSecret(code),
        `${code.slice(0, 7)}…${code.slice(-4)}`,
        now(),
        id,
      );
    return code;
  }

  async revealTeacherCode(id) {
    const row = this.db.prepare('SELECT teacher_code_enc FROM profiles WHERE id = ?').get(id);
    return row ? decryptSecret(row.teacher_code_enc) : null;
  }

  async deleteProfile(id) {
    this.db.prepare('DELETE FROM profiles WHERE id = ?').run(id);
    return { deleted: true };
  }

  async createStudent(student) {
    const timestamp = now();
    const id = student.id || newId();
    try {
      this.db
        .prepare(`
          INSERT INTO students (
            id, roll_number, name, course, branch, semester, email, contact_number,
            date_of_birth, gender, address, marks, percentage, admission_year,
            photo_url, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          id,
          student.roll_number,
          student.name,
          student.course || '',
          student.branch || '',
          student.semester || '',
          student.email,
          student.contact_number,
          student.date_of_birth || null,
          student.gender || null,
          student.address || '',
          student.marks,
          student.percentage ?? null,
          student.admission_year ?? null,
          student.photo_url || null,
          student.created_by || null,
          timestamp,
          timestamp,
        );
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) {
        throw conflict('A student with this roll number already exists', 'duplicate_roll');
      }
      throw error;
    }
    return this.getStudent(id);
  }

  async getStudent(id) {
    return studentFromRow(
      this.db.prepare('SELECT * FROM students WHERE id = ?').get(id),
    );
  }

  async getStudentByRoll(roll) {
    return studentFromRow(
      this.db.prepare('SELECT * FROM students WHERE roll_number = ?').get(roll),
    );
  }

  buildStudentWhere(filters = {}) {
    const clauses = [];
    const params = [];
    if (filters.ownerId) {
      clauses.push('created_by = ?');
      params.push(filters.ownerId);
    }
    if (filters.q) {
      const pattern = `%${String(filters.q).trim()}%`;
      clauses.push(
        '(name LIKE ? COLLATE NOCASE OR roll_number LIKE ? COLLATE NOCASE OR course LIKE ? COLLATE NOCASE OR branch LIKE ? COLLATE NOCASE OR email LIKE ? COLLATE NOCASE)',
      );
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (filters.course) {
      clauses.push('course = ? COLLATE NOCASE');
      params.push(filters.course);
    }
    if (filters.branch) {
      clauses.push('branch = ? COLLATE NOCASE');
      params.push(filters.branch);
    }
    if (filters.semester) {
      clauses.push('semester = ? COLLATE NOCASE');
      params.push(filters.semester);
    }
    return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
  }

  async listStudents(filters = {}) {
    const { sql, params } = this.buildStudentWhere(filters);
    const sortColumns = {
      name: 'name',
      roll_number: 'roll_number',
      course: 'course',
      marks: 'marks',
      created_at: 'created_at',
    };
    const sort = sortColumns[filters.sort] || 'created_at';
    const direction = filters.dir === 'asc' ? 'ASC' : 'DESC';
    const limit = Math.min(Math.max(Number(filters.limit) || 10, 1), 100);
    const page = Math.max(Number(filters.page) || 1, 1);
    const offset = (page - 1) * limit;

    const total = this.db.prepare(`SELECT COUNT(*) AS count FROM students ${sql}`).get(...params).count;
    const rows = this.db
      .prepare(`SELECT * FROM students ${sql} ORDER BY ${sort} ${direction}, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    return {
      items: rows.map(studentFromRow),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async listPublicStudents(filters = {}) {
    const { sql, params } = this.buildStudentWhere({ q: filters.q });
    const sortColumns = { name: 'name', roll_number: 'roll_number' };
    const sort = sortColumns[filters.sort] || 'name';
    const direction = filters.dir === 'asc' ? 'ASC' : 'DESC';
    const limit = Math.min(Math.max(Number(filters.limit) || 10, 1), 100);
    const page = Math.max(Number(filters.page) || 1, 1);
    const offset = (page - 1) * limit;
    const total = this.db.prepare(`SELECT COUNT(*) AS count FROM students ${sql}`).get(...params).count;
    const rows = this.db
      .prepare(`SELECT name, roll_number FROM students ${sql} ORDER BY ${sort} ${direction}, roll_number ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    return {
      items: rows.map((row) => ({ name: row.name, roll_number: row.roll_number })),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async updateStudent(id, patch) {
    const allowed = [
      'roll_number', 'name', 'course', 'branch', 'semester', 'email', 'contact_number',
      'date_of_birth', 'gender', 'address', 'marks', 'percentage', 'admission_year', 'photo_url',
    ];
    const entries = Object.entries(patch).filter(([key, value]) => allowed.includes(key) && value !== undefined);
    if (!entries.length) return this.getStudent(id);
    const assignments = entries.map(([key]) => `${key} = ?`);
    const values = entries.map(([key, value]) => (value === '' && ['date_of_birth', 'gender', 'photo_url'].includes(key) ? null : value));
    try {
      this.db
        .prepare(`UPDATE students SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?`)
        .run(...values, now(), id);
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) {
        throw conflict('A student with this roll number already exists', 'duplicate_roll');
      }
      throw error;
    }
    return this.getStudent(id);
  }

  async deleteStudent(id) {
    const result = this.db.prepare('DELETE FROM students WHERE id = ?').run(id);
    if (!result.changes) throw notFound('Student not found');
    return { deleted: true };
  }

  async saveStudentUpload(studentId, upload) {
    const timestamp = now();
    this.db
      .prepare(`
        INSERT INTO student_uploads (
          student_id, file_name, content_type, size, data, uploaded_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id) DO UPDATE SET
          file_name = excluded.file_name,
          content_type = excluded.content_type,
          size = excluded.size,
          data = excluded.data,
          uploaded_by = excluded.uploaded_by,
          updated_at = excluded.updated_at
      `)
      .run(
        studentId,
        upload.fileName,
        upload.contentType,
        upload.size,
        upload.data,
        upload.uploadedBy || null,
        timestamp,
        timestamp,
      );
    return this.getStudentUploadMeta(studentId);
  }

  async getStudentUpload(studentId) {
    const row = this.db
      .prepare('SELECT * FROM student_uploads WHERE student_id = ?')
      .get(studentId);
    if (!row) return null;
    return {
      fileName: row.file_name,
      contentType: row.content_type,
      size: Number(row.size),
      data: Buffer.from(row.data),
      uploadedBy: row.uploaded_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async getStudentUploadMeta(studentId) {
    const row = this.db
      .prepare('SELECT file_name, content_type, size, created_at, updated_at FROM student_uploads WHERE student_id = ?')
      .get(studentId);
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
    const result = this.db.prepare('DELETE FROM student_uploads WHERE student_id = ?').run(studentId);
    if (!result.changes) throw notFound('No upload found for this student');
    return { deleted: true };
  }

  async stats(ownerId = null) {
    const where = ownerId ? 'WHERE created_by = ?' : '';
    const params = ownerId ? [ownerId] : [];
    const row = this.db
      .prepare(`
        SELECT COUNT(*) AS total,
               COALESCE(AVG(marks), 0) AS average_marks,
               COALESCE(MAX(marks), 0) AS highest_marks,
               COALESCE(MIN(marks), 0) AS lowest_marks
        FROM students ${where}
      `)
      .get(...params);
    const teachers = this.db.prepare("SELECT COUNT(*) AS count FROM profiles WHERE role = 'teacher'").get().count;
    const activeTeachers = this.db
      .prepare("SELECT COUNT(*) AS count FROM profiles WHERE role = 'teacher' AND is_active = 1")
      .get().count;
    return {
      total_students: row.total,
      average_marks: Number(Number(row.average_marks).toFixed(2)),
      highest_marks: row.highest_marks,
      lowest_marks: row.lowest_marks,
      total_teachers: ownerId ? undefined : teachers,
      active_teachers: ownerId ? undefined : activeTeachers,
    };
  }

  async courseCounts(ownerId = null) {
    const where = ownerId ? 'WHERE created_by = ?' : '';
    const params = ownerId ? [ownerId] : [];
    return this.db
      .prepare(`SELECT course, COUNT(*) AS count FROM students ${where} GROUP BY course ORDER BY count DESC, course ASC LIMIT 8`)
      .all(...params)
      .map((row) => ({ course: row.course || 'Unspecified', count: row.count }));
  }

  async createContactMessage(message) {
    const id = newId();
    this.db
      .prepare(`
        INSERT INTO contact_messages (id, name, email, subject, message, created_at, is_read)
        VALUES (?, ?, ?, ?, ?, ?, 0)
      `)
      .run(id, message.name, message.email, message.subject || '', message.message, now());
    return { id, received: true };
  }

  async listContactMessages() {
    return this.db
      .prepare('SELECT id, name, email, subject, message, created_at, is_read FROM contact_messages ORDER BY created_at DESC LIMIT 100')
      .all()
      .map((row) => ({ ...row, is_read: Boolean(row.is_read) }));
  }

  async markMessageRead(id) {
    this.db.prepare('UPDATE contact_messages SET is_read = 1 WHERE id = ?').run(id);
    return { updated: true };
  }

  async deleteContactMessage(id) {
    this.db.prepare('DELETE FROM contact_messages WHERE id = ?').run(id);
    return { deleted: true };
  }

  close() {
    this.db.close();
  }
}

export const isUniqueViolation = (error) => String(error?.message || '').includes('UNIQUE');
