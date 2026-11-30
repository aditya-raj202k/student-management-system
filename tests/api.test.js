import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temp = mkdtempSync(join(tmpdir(), 'sms-api-'));

process.env.DB_MODE = 'demo';
process.env.DEMO_DB_PATH = join(temp, 'api.db');
process.env.SESSION_SECRET = 'api-test-secret-4f8a2c1e9b7d6a5f';
process.env.CPP_BRIDGE_PATH = resolve(root, 'cpp/build/student_validator');
process.env.PAGE_SIZE = '5';

const { createApp } = await import('../server/app.js');
const { getDb, closeDb } = await import('../server/db/index.js');

const db = await getDb();
const server = createApp().listen(0);
await new Promise((resolveReady) => server.once('listening', resolveReady));
const base = `http://127.0.0.1:${server.address().port}`;

async function request(path, { method = 'GET', body, cookie, headers = {} } = {}) {
  const options = { method, headers: { Accept: 'application/json', ...headers } };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  if (cookie) options.headers.Cookie = cookie;
  const response = await fetch(`${base}${path}`, options);
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON response */ }
  return {
    status: response.status,
    json,
    text,
    cookie: response.headers.get('set-cookie')?.split(';')[0] || null,
    cppValidator: response.headers.get('x-cpp-validator'),
  };
}

async function uploadRequest(path, {
  method = 'POST', fields = {}, bytes, fileName = 'student.pdf',
  contentType = 'application/pdf', cookie,
} = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  if (bytes) form.append('photo_file', new Blob([bytes], { type: contentType }), fileName);
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { Accept: 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: form,
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON response */ }
  return { status: response.status, json, text };
}

async function fetchUpload(path, cookie) {
  const response = await fetch(`${base}${path}`, {
    headers: { Accept: 'application/pdf,image/*', ...(cookie ? { Cookie: cookie } : {}) },
  });
  return {
    status: response.status,
    contentType: response.headers.get('content-type'),
    buffer: Buffer.from(await response.arrayBuffer()),
  };
}

const stamp = Date.now().toString().slice(-7);
const rollA = `API${stamp}A`;
const rollB = `API${stamp}B`;
const rollDuplicate = `API${stamp}C`;
const validStudent = (roll = rollA) => ({
  name: 'Api Test Student',
  roll_number: roll,
  course: 'B.Tech',
  branch: 'CSE',
  semester: '3',
  email: `api${roll.toLowerCase()}@example.com`,
  contact_number: '9876543210',
  address: 'Test address',
  marks: 820,
  date_of_birth: '2003-05-12',
  gender: 'Other',
  admission_year: 2022,
});

let adminCookie;
let teacherCookie;
let studentA;
let teacherStudent;
let createdTeacherId;
let originalCode;

after(async () => {
  server.closeAllConnections?.();
  await new Promise((done) => server.close(done));
  await closeDb();
  rmSync(temp, { recursive: true, force: true });
});

test('API: authentication, privacy, CRUD, permissions and validation', async (t) => {
  await t.test('public endpoints expose only permitted fields', async () => {
    const config = await request('/api/public/config');
    assert.equal(config.status, 200);
    assert.equal(config.json.config.db_mode, 'demo');
    assert.equal(config.json.config.mark_min, 0);
    assert.equal(config.json.config.mark_max, 1000);

    const directory = await request('/api/public/students?limit=50');
    assert.equal(directory.status, 200);
    for (const student of directory.json.students) {
      assert.deepEqual(Object.keys(student).sort(), ['name', 'roll_number']);
    }
  });

  await t.test('unauthenticated users cannot use private APIs', async () => {
    const endpoints = [
      ['/api/students', 'GET'],
      ['/api/students', 'POST'],
      ['/api/students/stats', 'GET'],
      ['/api/teachers', 'GET'],
      ['/api/admin/stats', 'GET'],
      ['/api/admin/settings', 'GET'],
      ['/api/auth/me', 'GET'],
    ];
    for (const [path, method] of endpoints) {
      const result = await request(path, { method, body: method === 'POST' ? {} : undefined });
      assert.equal(result.status, 401, `${method} ${path} should require auth`);
    }
  });

  await t.test('login validates credentials and teacher code', async () => {
    const wrong = await request('/api/auth/login', {
      method: 'POST', body: { email: 'admin@demo.local', password: 'wrong' },
    });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.json.error.code, 'invalid_credentials');

    const admin = await request('/api/auth/login', {
      method: 'POST', body: { email: 'admin@demo.local', password: 'Admin@12345' },
    });
    assert.equal(admin.status, 200);
    assert.equal(admin.json.user.role, 'admin');
    assert.match(admin.cookie, /^sms_session=/);
    adminCookie = admin.cookie;

    const noCode = await request('/api/auth/login', {
      method: 'POST', body: { email: 'teacher@demo.local', password: 'Teacher@123' },
    });
    assert.equal(noCode.status, 401);
    assert.equal(noCode.json.error.code, 'teacher_code_required');

    const badCode = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'teacher@demo.local', password: 'Teacher@123', teacherCode: 'TCH-WRONG-000' },
    });
    assert.equal(badCode.status, 401);
    assert.equal(badCode.json.error.code, 'invalid_teacher_code');

    const teacher = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'teacher@demo.local', password: 'Teacher@123', teacherCode: 'TCH-DEMO-2026' },
    });
    assert.equal(teacher.status, 200);
    teacherCookie = teacher.cookie;

    const me = await request('/api/auth/me', { cookie: teacherCookie });
    assert.equal(me.json.user.teacher_code, 'TCH-DEMO-2026');
  });

  await t.test('student creation reuses C++ validation and enforces rules', async () => {
    const created = await request('/api/students', {
      method: 'POST', cookie: adminCookie, body: validStudent(),
    });
    assert.equal(created.status, 201, created.text);
    assert.equal(created.json.student.roll_number, rollA);
    assert.equal(created.json.student.percentage, 82);
    assert.match(created.cppValidator || '', /^1\.0\.0$/);
    studentA = created.json.student;

    const duplicate = await request('/api/students', {
      method: 'POST', cookie: adminCookie, body: validStudent(rollA),
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, 'duplicate_roll');

    const badEmail = await request('/api/students', {
      method: 'POST', cookie: adminCookie,
      body: { ...validStudent(rollDuplicate), email: 'not-an-email' },
    });
    assert.equal(badEmail.status, 400);
    assert.ok(badEmail.json.error.details.email);

    const badRoll = await request('/api/students', {
      method: 'POST', cookie: adminCookie,
      body: { ...validStudent('ab'), email: `x${rollA.toLowerCase()}@example.com` },
    });
    assert.equal(badRoll.status, 400);
    assert.ok(badRoll.json.error.details.roll_number);

    const badContact = await request('/api/students', {
      method: 'POST', cookie: adminCookie,
      body: { ...validStudent(`BAD${stamp}`), contact_number: '12345' },
    });
    assert.equal(badContact.status, 400);
    assert.ok(badContact.json.error.details.contact_number);

    const badMarks = await request('/api/students', {
      method: 'POST', cookie: adminCookie,
      body: { ...validStudent(`MARK${stamp}`), marks: 5000 },
    });
    assert.equal(badMarks.status, 400);
    assert.ok(badMarks.json.error.details.marks);

    const missing = await request('/api/students', {
      method: 'POST', cookie: adminCookie, body: { name: 'Incomplete' },
    });
    assert.equal(missing.status, 400);
    assert.ok(Object.keys(missing.json.error.details).length >= 4);
  });

  await t.test('public directory still hides private fields after writes', async () => {
    const directory = await request('/api/public/students?limit=100');
    const target = directory.json.students.find((s) => s.roll_number === rollA);
    assert.ok(target);
    assert.deepEqual(Object.keys(target).sort(), ['name', 'roll_number']);
    assert.ok(!directory.text.includes('9876543210'));
    assert.ok(!directory.text.includes('api' + rollA.toLowerCase() + '@example.com'));
  });

  await t.test('search, filter, sort, pagination and details work', async () => {
    const list = await request('/api/students', { cookie: adminCookie });
    assert.equal(list.status, 200);
    assert.equal(list.json.scope, 'all');
    assert.ok(list.json.pagination.total >= 1);

    const search = await request(`/api/students?q=${rollA}`, { cookie: adminCookie });
    assert.deepEqual(search.json.students.map((s) => s.roll_number), [rollA]);

    const filtered = await request('/api/students?course=b.tech', { cookie: adminCookie });
    assert.ok(filtered.json.students.every((s) => s.course.toLowerCase() === 'b.tech'));

    const sorted = await request('/api/students?sort=name&dir=asc&limit=5&page=1', { cookie: adminCookie });
    assert.equal(sorted.json.pagination.limit, 5);
    assert.equal(sorted.json.students.length, Math.min(5, sorted.json.pagination.total));

    const details = await request(`/api/students/${studentA.id}`, { cookie: adminCookie });
    assert.equal(details.status, 200);
    assert.equal(details.json.student.email, validStudent().email);
    assert.ok(details.json.student.created_at);

    const stats = await request('/api/students/stats', { cookie: adminCookie });
    assert.equal(stats.status, 200);
    assert.ok(stats.json.stats.total_students >= 1);
  });

  await t.test('teacher permissions are enforced on the server', async () => {
    const list = await request('/api/students', { cookie: teacherCookie });
    assert.equal(list.json.scope, 'mine');
    assert.ok(list.json.students.every((s) => s.created_by !== studentA.created_by || s.id === studentA.id));

    const forbiddenView = await request(`/api/students/${studentA.id}`, { cookie: teacherCookie });
    assert.equal(forbiddenView.status, 403);

    const forbiddenEdit = await request(`/api/students/${studentA.id}`, {
      method: 'PUT', cookie: teacherCookie, body: validStudent(rollA),
    });
    assert.equal(forbiddenEdit.status, 403);

    const forbiddenDelete = await request(`/api/students/${studentA.id}`, {
      method: 'DELETE', cookie: teacherCookie,
    });
    assert.equal(forbiddenDelete.status, 403);

    const created = await request('/api/students', {
      method: 'POST', cookie: teacherCookie,
      body: { ...validStudent(rollB), email: `teacher${stamp}@example.com` },
    });
    assert.equal(created.status, 201, created.text);
    teacherStudent = created.json.student;

    const own = await request(`/api/students/${teacherStudent.id}`, { cookie: teacherCookie });
    assert.equal(own.status, 200);

    const updated = await request(`/api/students/${teacherStudent.id}`, {
      method: 'PUT', cookie: teacherCookie,
      body: { ...validStudent(rollB), name: 'Teacher Edited', email: `teacher${stamp}@example.com`, marks: 750 },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.student.name, 'Teacher Edited');
    assert.match(updated.cppValidator || '', /^1\.0\.0$/);

    for (const [path, method] of [
      ['/api/teachers', 'GET'], ['/api/admin/stats', 'GET'], ['/api/admin/settings', 'GET'],
    ]) {
      const denied = await request(path, { method, cookie: teacherCookie });
      assert.equal(denied.status, 403, `${method} ${path} should deny teachers`);
    }
  });

  await t.test('teacher and admin uploads are validated, private and scoped', async () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const uploaded = await uploadRequest(`/api/students/${teacherStudent.id}/upload`, {
      cookie: teacherCookie, bytes: pdf, fileName: 'Admission.pdf',
    });
    assert.equal(uploaded.status, 200, uploaded.text);
    assert.equal(uploaded.json.upload.file_name, 'Admission.pdf');
    assert.equal(uploaded.json.upload.content_type, 'application/pdf');
    assert.equal(uploaded.json.upload.has_upload, true);

    const info = await request(`/api/students/${teacherStudent.id}/upload/info`, { cookie: teacherCookie });
    assert.equal(info.status, 200);
    assert.equal(info.json.upload.has_upload, true);

    const file = await fetchUpload(`/api/students/${teacherStudent.id}/upload`, teacherCookie);
    assert.equal(file.status, 200);
    assert.match(file.contentType, /application\/pdf/);
    assert.ok(file.buffer.toString().startsWith('%PDF-1.4'));

    const anonymous = await fetchUpload(`/api/students/${teacherStudent.id}/upload`);
    assert.equal(anonymous.status, 401);
    const otherTeacher = await uploadRequest(`/api/students/${studentA.id}/upload`, {
      cookie: teacherCookie, bytes: pdf,
    });
    assert.equal(otherTeacher.status, 403);

    const spoofed = await uploadRequest(`/api/students/${teacherStudent.id}/upload`, {
      cookie: teacherCookie, bytes: Buffer.from('this is not a pdf'), fileName: 'fake.pdf',
    });
    assert.equal(spoofed.status, 400);
    assert.ok(spoofed.json.error.details.photo_file);

    const oversized = await uploadRequest(`/api/students/${teacherStudent.id}/upload`, {
      cookie: teacherCookie,
      bytes: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2 * 1024 * 1024, 0x41)]),
      fileName: 'large.pdf',
    });
    assert.equal(oversized.status, 400);

    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const rollUpload = `UPL${stamp}`;
    const createdWithUpload = await uploadRequest('/api/students', {
      cookie: adminCookie,
      fields: { ...validStudent(rollUpload), email: `upload${stamp}@example.com` },
      bytes: png,
      fileName: 'Profile.png',
      contentType: 'image/png',
    });
    assert.equal(createdWithUpload.status, 201, createdWithUpload.text);
    assert.equal(createdWithUpload.json.upload.content_type, 'image/png');
    const image = await fetchUpload(`/api/students/${createdWithUpload.json.student.id}/upload`, adminCookie);
    assert.equal(image.status, 200);
    assert.match(image.contentType, /image\/png/);
    assert.equal(image.buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');

    const removed = await request(`/api/students/${createdWithUpload.json.student.id}`, {
      method: 'DELETE', cookie: adminCookie,
    });
    assert.equal(removed.status, 200);
  });

  await t.test('admin teacher management works and codes are rotatable', async () => {
    const created = await request('/api/teachers', {
      method: 'POST', cookie: adminCookie,
      body: {
        full_name: `New Teacher ${stamp}`,
        email: `newteacher${stamp}@example.com`,
        password: 'Teacher@12345',
        permissions: { editAnyStudent: true },
      },
    });
    assert.equal(created.status, 201, created.text);
    assert.match(created.json.teacherCode, /^TCH-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    createdTeacherId = created.json.teacher.id;
    originalCode = created.json.teacherCode;
    assert.ok(!JSON.stringify(created.json.teacher).includes('teacher_code_hash'));

    const list = await request('/api/teachers', { cookie: adminCookie });
    assert.equal(list.status, 200);
    assert.ok(list.json.teachers.some((teacher) => teacher.id === createdTeacherId));

    const revealed = await request(`/api/teachers/${createdTeacherId}/code`, { cookie: adminCookie });
    assert.equal(revealed.json.teacherCode, originalCode);

    const reset = await request(`/api/teachers/${createdTeacherId}/code/reset`, {
      method: 'POST', cookie: adminCookie,
    });
    assert.equal(reset.status, 200);
    assert.notEqual(reset.json.teacherCode, originalCode);

    const staleLogin = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: `newteacher${stamp}@example.com`,
        password: 'Teacher@12345',
        teacherCode: originalCode,
      },
    });
    assert.equal(staleLogin.status, 401);

    const freshLogin = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: `newteacher${stamp}@example.com`,
        password: 'Teacher@12345',
        teacherCode: reset.json.teacherCode,
      },
    });
    assert.equal(freshLogin.status, 200);

    const deactivated = await request(`/api/teachers/${createdTeacherId}/deactivate`, {
      method: 'POST', cookie: adminCookie,
    });
    assert.equal(deactivated.json.teacher.is_active, false);
    const blocked = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: `newteacher${stamp}@example.com`,
        password: 'Teacher@12345',
        teacherCode: reset.json.teacherCode,
      },
    });
    assert.equal(blocked.status, 403);

    const activated = await request(`/api/teachers/${createdTeacherId}/activate`, {
      method: 'POST', cookie: adminCookie,
    });
    assert.equal(activated.json.teacher.is_active, true);

    const edited = await request(`/api/teachers/${createdTeacherId}`, {
      method: 'PUT', cookie: adminCookie,
      body: { full_name: 'Renamed Teacher', permissions: { viewAnyStudent: true } },
    });
    assert.equal(edited.json.teacher.full_name, 'Renamed Teacher');
    assert.equal(edited.json.teacher.permissions.viewAnyStudent, true);

    const removed = await request(`/api/teachers/${createdTeacherId}`, {
      method: 'DELETE', cookie: adminCookie,
    });
    assert.equal(removed.status, 200);
  });

  await t.test('contact messages and settings are admin-only and persistent', async () => {
    const sent = await request('/api/public/contact', {
      method: 'POST', body: { name: 'Visitor', email: 'visitor@example.com', message: 'Hello, I have a question about access.' },
    });
    assert.equal(sent.status, 201);

    const messages = await request('/api/admin/messages', { cookie: adminCookie });
    assert.ok(messages.json.messages.some((message) => message.email === 'visitor@example.com'));
    const messageId = messages.json.messages.find((m) => m.email === 'visitor@example.com').id;

    const read = await request(`/api/admin/messages/${messageId}/read`, { method: 'POST', cookie: adminCookie });
    assert.equal(read.status, 200);
    const removed = await request(`/api/admin/messages/${messageId}`, { method: 'DELETE', cookie: adminCookie });
    assert.equal(removed.status, 200);

    const saved = await request('/api/admin/settings', {
      method: 'PUT', cookie: adminCookie, body: { mark_max: 900, institution_name: 'Test Institute' },
    });
    assert.equal(saved.status, 200);
    const config = await request('/api/public/config');
    assert.equal(config.json.config.mark_max, 900);
    assert.equal(config.json.config.institution_name, 'Test Institute');

    const restored = await request('/api/admin/settings', {
      method: 'PUT', cookie: adminCookie, body: { mark_max: 1000, institution_name: 'Northstar Institute of Technology' },
    });
    assert.equal(restored.status, 200);
  });

  await t.test('rate limiting protects login', async () => {
    const attempts = [];
    for (let i = 0; i < 13; i += 1) {
      attempts.push(await request('/api/auth/login', {
        method: 'POST',
        headers: { 'X-Forwarded-For': '203.0.113.77' },
        body: { email: 'admin@demo.local', password: 'wrong' },
      }));
    }
    assert.ok(attempts.some((result) => result.status === 429));
  });

  await t.test('delete flows remove only permitted records', async () => {
    const teacherDelete = await request(`/api/students/${teacherStudent.id}`, {
      method: 'DELETE', cookie: teacherCookie,
    });
    assert.equal(teacherDelete.status, 200);

    const adminDelete = await request(`/api/students/${studentA.id}`, {
      method: 'DELETE', cookie: adminCookie,
    });
    assert.equal(adminDelete.status, 200);
    const gone = await request(`/api/students/${studentA.id}`, { cookie: adminCookie });
    assert.equal(gone.status, 404);
  });
});

assert.ok(db);
