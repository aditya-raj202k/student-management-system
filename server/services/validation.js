import { badRequest } from '../utils/errors.js';
import { validateWithCpp } from './cppBridge.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PERMISSION_KEYS = ['viewAnyStudent', 'editAnyStudent', 'deleteAnyStudent'];

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const optionalText = (value, max) => {
  const result = text(value);
  return result.length <= max ? result : null;
};

const raise = (errors) => {
  if (Object.keys(errors).length) {
    throw badRequest('Please correct the highlighted fields.', 'validation_failed', errors);
  }
};

function validDate(value) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

export function validateLogin(body = {}) {
  const errors = {};
  const email = text(body.email);
  const password = text(body.password);
  if (!email || !EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
  if (!password) errors.password = 'Password is required.';
  raise(errors);
  return { email: email.toLowerCase(), password, teacherCode: text(body.teacherCode) };
}

export function validateContact(body = {}) {
  const errors = {};
  const name = text(body.name);
  const email = text(body.email);
  const subject = optionalText(body.subject, 120) ?? '';
  const message = text(body.message);
  if (name.length < 2 || name.length > 100) errors.name = 'Enter your name (2–100 characters).';
  if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
  if (subject.length > 120) errors.subject = 'Subject is too long.';
  if (message.length < 10 || message.length > 2000) errors.message = 'Message must be 10–2000 characters.';
  raise(errors);
  return { name, email, subject, message };
}

export function validateTeacher(body = {}, partial = false) {
  const errors = {};
  const result = {};
  if (!partial || body.full_name !== undefined) {
    const fullName = text(body.full_name);
    if (fullName.length < 2 || fullName.length > 100) errors.full_name = 'Name must be 2–100 characters.';
    else result.full_name = fullName;
  }
  if (!partial || body.email !== undefined) {
    const email = text(body.email).toLowerCase();
    if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
    else result.email = email;
  }
  if ((!partial || body.password !== undefined) && String(body.password || '').length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  }
  if (body.password && (!partial || body.password !== undefined)) {
    result.password = String(body.password);
  }

  if (body.permissions !== undefined) {
    const input = body.permissions;
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      errors.permissions = 'Permissions must be an object.';
    } else {
      result.permissions = {};
      for (const key of PERMISSION_KEYS) {
        result.permissions[key] = input[key] === true;
      }
    }
  }
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== 'boolean') errors.is_active = 'Active state must be true or false.';
    else result.is_active = body.is_active;
  }
  raise(errors);
  return result;
}

/** Validates student input using the compiled original C++ validators. */
export function validateStudent(body = {}, settings = {}) {
  const errors = {};
  const markMin = Number(settings.mark_min ?? 0);
  const markMax = Number(settings.mark_max ?? 1000);
  const marksRaw = body.marks === undefined || body.marks === null ? '' : String(body.marks).trim();

  const name = text(body.name);
  const roll_number = text(body.roll_number);
  const course = text(body.course);
  const branch = optionalText(body.branch, 80) ?? '';
  const semester = optionalText(body.semester, 30) ?? '';
  const email = text(body.email);
  const contact_number = text(body.contact_number);
  const address = optionalText(body.address, 300) ?? '';
  const date_of_birth = text(body.date_of_birth);
  const gender = text(body.gender);
  const photo_url = text(body.photo_url);
  const admission_year = body.admission_year === '' || body.admission_year == null ? null : Number(body.admission_year);
  const percentageRaw = body.percentage === '' || body.percentage == null ? '' : String(body.percentage).trim();

  if (name.length < 2 || name.length > 100) errors.name = 'Name must be 2–100 characters.';
  if (!roll_number) errors.roll_number = 'Roll number is required.';
  if (!course) errors.course = 'Course is required.';
  else if (course.length > 80) errors.course = 'Course is too long.';
  if (text(body.branch).length > 80) errors.branch = 'Branch is too long.';
  if (text(body.semester).length > 30) errors.semester = 'Semester is too long.';
  if (!email) errors.email = 'Email is required.';
  else if (email.length > 254) errors.email = 'Email is too long.';
  if (!contact_number) errors.contact_number = 'Contact number is required.';
  if (!address) errors.address = 'Address is required.';
  if (!marksRaw) errors.marks = 'Marks are required.';
  if (!validDate(date_of_birth)) errors.date_of_birth = 'Use a valid date (YYYY-MM-DD).';
  if (gender && !['Male', 'Female', 'Other', 'Prefer not to say'].includes(gender)) {
    errors.gender = 'Select a valid gender.';
  }
  if (!validUrl(photo_url)) errors.photo_url = 'Photo URL must start with http:// or https://.';
  if (admission_year != null && (!Number.isInteger(admission_year) || admission_year < 1900 || admission_year > 2100)) {
    errors.admission_year = 'Admission year must be between 1900 and 2100.';
  }

  const cpp = validateWithCpp({
    email,
    roll_number,
    contact_number,
    marks: marksRaw,
  });

  if (email && !cpp.email) errors.email = 'Enter a valid email address.';
  if (roll_number && !cpp.roll_number) {
    errors.roll_number = 'Roll number must be 3–20 letters or digits.';
  }
  if (contact_number && !cpp.contact_number) {
    errors.contact_number = 'Contact number must be exactly 10 digits.';
  }
  if (marksRaw && !cpp.marks) {
    errors.marks = `Marks must be a number between ${markMin} and ${markMax}.`;
  }
  let marks = Number(marksRaw);
  if (!Number.isFinite(marks)) marks = 0;

  let percentage = null;
  if (percentageRaw) {
    percentage = Number(percentageRaw);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      errors.percentage = 'Percentage must be between 0 and 100.';
    }
  } else if (Number.isFinite(markMax) && markMax > 0) {
    percentage = Number(((marks / markMax) * 100).toFixed(2));
  }

  raise(errors);

  return {
    roll_number,
    name,
    course,
    branch,
    semester,
    email: email.toLowerCase(),
    contact_number,
    date_of_birth: date_of_birth || null,
    gender: gender || null,
    address,
    marks,
    percentage,
    admission_year,
    photo_url: photo_url || null,
    validated_by: cpp.cppVersion,
  };
}
