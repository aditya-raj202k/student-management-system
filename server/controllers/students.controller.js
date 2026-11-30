import { getDb } from '../db/index.js';
import {
  canDeleteStudent,
  canEditStudent,
  canViewAllStudents,
} from '../middleware/auth.js';
import { uploadMetadata, validateStudentUpload } from '../services/upload.js';
import { validateStudent } from '../services/validation.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../utils/errors.js';

const queryValue = (value, fallback = '') =>
  typeof value === 'string' ? value.trim().slice(0, 100) : fallback;

function listFilters(req) {
  return {
    q: queryValue(req.query.q),
    course: queryValue(req.query.course),
    branch: queryValue(req.query.branch),
    semester: queryValue(req.query.semester),
    sort: ['name', 'roll_number', 'course', 'marks', 'created_at'].includes(req.query.sort)
      ? req.query.sort
      : 'created_at',
    dir: req.query.dir === 'asc' ? 'asc' : 'desc',
    page: req.query.page,
    limit: req.query.limit,
  };
}

/** Loads a student only when the signed-in user is allowed to view it. */
async function viewableStudent(db, req, id) {
  if (!req.user) throw unauthorized();
  const student = await db.getStudent(id);
  if (!student) throw notFound('Student not found');
  if (!canEditStudent(req.user, student) && !canViewAllStudents(req.user)) {
    throw forbidden('You can only view students you added.');
  }
  return student;
}

/** Loads a student only when the signed-in user is allowed to change it. */
async function editableStudent(db, req, id) {
  if (!req.user) throw unauthorized();
  const student = await db.getStudent(id);
  if (!student) throw notFound('Student not found');
  if (!canEditStudent(req.user, student)) {
    throw forbidden('You can only edit students you added.');
  }
  return student;
}

export async function listStudents(req, res) {
  if (!req.user) throw unauthorized();
  const db = await getDb();
  const filters = listFilters(req);
  if (!canViewAllStudents(req.user)) filters.ownerId = req.user.id;
  const result = await db.listStudents(filters);
  res.json({
    ok: true,
    students: result.items,
    pagination: { total: result.total, page: result.page, pages: result.pages, limit: result.limit },
    scope: canViewAllStudents(req.user) ? 'all' : 'mine',
  });
}

export async function getStudent(req, res) {
  const db = await getDb();
  const student = await viewableStudent(db, req, req.params.id);
  const upload = await db.getStudentUploadMeta(student.id);
  res.json({ ok: true, student, upload });
}

export async function createStudent(req, res) {
  if (!req.user) throw unauthorized();
  const db = await getDb();
  const settings = await db.getSettings();
  const upload = validateStudentUpload(req.file);
  const input = validateStudent(req.body, settings);

  const existing = await db.getStudentByRoll(input.roll_number);
  if (existing) throw conflict('A student with this roll number already exists.', 'duplicate_roll');

  const { validated_by, ...studentFields } = input;
  const student = await db.createStudent({ ...studentFields, created_by: req.user.id });
  let savedUpload = null;
  if (upload) {
    savedUpload = await db.saveStudentUpload(student.id, { ...upload, uploadedBy: req.user.id });
  }
  res.setHeader('X-Cpp-Validator', validated_by || 'unknown');
  res.status(201).json({
    ok: true,
    student,
    upload: uploadMetadata(savedUpload),
    message: upload ? 'Student added with photo/PDF.' : 'Student added successfully.',
    validated_by,
  });
}

export async function updateStudent(req, res) {
  const db = await getDb();
  const existing = await editableStudent(db, req, req.params.id);
  const upload = validateStudentUpload(req.file);

  const settings = await db.getSettings();
  const input = validateStudent(req.body, settings);
  if (input.roll_number.toLowerCase() !== existing.roll_number.toLowerCase()) {
    const duplicate = await db.getStudentByRoll(input.roll_number);
    if (duplicate && duplicate.id !== existing.id) {
      throw conflict('A student with this roll number already exists.', 'duplicate_roll');
    }
  }

  const { validated_by, ...studentFields } = input;
  const student = await db.updateStudent(existing.id, studentFields);
  let savedUpload = null;
  if (upload) {
    savedUpload = await db.saveStudentUpload(student.id, { ...upload, uploadedBy: req.user.id });
  }
  res.setHeader('X-Cpp-Validator', validated_by || 'unknown');
  res.json({
    ok: true,
    student,
    upload: uploadMetadata(savedUpload),
    message: upload ? 'Student and photo/PDF updated.' : 'Student updated successfully.',
    validated_by,
  });
}

export async function deleteStudent(req, res) {
  if (!req.user) throw unauthorized();
  const db = await getDb();
  const student = await db.getStudent(req.params.id);
  if (!student) throw notFound('Student not found');
  if (!canDeleteStudent(req.user, student)) {
    throw forbidden('You can only delete students you added.');
  }
  await db.deleteStudent(student.id);
  res.json({ ok: true, message: 'Student deleted successfully.' });
}

export async function uploadStudentFile(req, res) {
  const db = await getDb();
  const student = await editableStudent(db, req, req.params.id);
  const upload = validateStudentUpload(req.file);
  if (!upload) {
    throw badRequest('Choose an image or PDF file to upload.', 'upload_invalid', {
      photo_file: 'Choose an image or PDF file.',
    });
  }
  const saved = await db.saveStudentUpload(student.id, { ...upload, uploadedBy: req.user.id });
  res.json({ ok: true, upload: uploadMetadata(saved), message: 'Photo/PDF uploaded successfully.' });
}

export async function getStudentUploadInfo(req, res) {
  const db = await getDb();
  const student = await viewableStudent(db, req, req.params.id);
  const upload = await db.getStudentUploadMeta(student.id);
  res.json({ ok: true, upload });
}

export async function downloadStudentUpload(req, res) {
  const db = await getDb();
  const student = await viewableStudent(db, req, req.params.id);
  const upload = await db.getStudentUpload(student.id);
  if (!upload) throw notFound('No photo or PDF uploaded for this student');
  res.setHeader('Content-Type', upload.contentType);
  res.setHeader('Content-Length', String(upload.data.length));
  res.setHeader('Content-Disposition', `inline; filename="${upload.fileName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(upload.data);
}

export async function deleteStudentUpload(req, res) {
  const db = await getDb();
  const student = await editableStudent(db, req, req.params.id);
  await db.deleteStudentUpload(student.id);
  res.json({ ok: true, message: 'Photo/PDF removed successfully.' });
}

export async function getStudentStats(req, res) {
  if (!req.user) throw unauthorized();
  const db = await getDb();
  const ownerId = canViewAllStudents(req.user) ? null : req.user.id;
  const stats = await db.stats(ownerId);
  const courses = await db.courseCounts(ownerId);
  res.json({ ok: true, stats, courses });
}

export async function getStudentOptions(req, res) {
  if (!req.user) throw unauthorized();
  const db = await getDb();
  const filters = listFilters(req);
  if (!canViewAllStudents(req.user)) filters.ownerId = req.user.id;
  filters.limit = 100;
  filters.page = 1;
  const result = await db.listStudents(filters);
  const courses = [...new Set(result.items.map((s) => s.course).filter(Boolean))].sort();
  const branches = [...new Set(result.items.map((s) => s.branch).filter(Boolean))].sort();
  res.json({
    ok: true,
    options: { courses, branches, semesters: ['1', '2', '3', '4', '5', '6', '7', '8'] },
  });
}
