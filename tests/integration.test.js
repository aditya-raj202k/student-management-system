import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temp = mkdtempSync(join(tmpdir(), 'sms-integration-'));
const realBridge = resolve(root, 'cpp/build/student_validator');
const logPath = join(temp, 'bridge.log');
const wrapperPath = join(temp, 'logged_bridge.sh');

writeFileSync(
  wrapperPath,
  `#!/bin/sh\ntee -a "${logPath}" | "${realBridge}"\n`,
  { mode: 0o755 },
);
chmodSync(wrapperPath, 0o755);

process.env.DB_MODE = 'demo';
process.env.DEMO_DB_PATH = join(temp, 'integration.db');
process.env.SESSION_SECRET = 'integration-test-secret-2b7c9d4f';
process.env.CPP_BRIDGE_PATH = wrapperPath;

const { createApp } = await import('../server/app.js');
const { getDb, closeDb } = await import('../server/db/index.js');
const db = await getDb();
const server = createApp().listen(0);
await new Promise((ready) => server.once('listening', ready));
const base = `http://127.0.0.1:${server.address().port}`;

async function request(path, { method = 'GET', body, cookie } = {}) {
  const options = { method, headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  if (cookie) options.headers.Cookie = cookie;
  const response = await fetch(`${base}${path}`, options);
  const json = await response.json();
  return { status: response.status, json, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

after(async () => {
  server.closeAllConnections?.();
  await new Promise((done) => server.close(done));
  await closeDb();
  rmSync(temp, { recursive: true, force: true });
});

test('Integration: HTTP -> API -> C++ bridge -> database -> public directory', async () => {
  const login = await request('/api/auth/login', {
    method: 'POST', body: { email: 'teacher@demo.local', password: 'Teacher@123', teacherCode: 'TCH-DEMO-2026' },
  });
  assert.equal(login.status, 200);
  const cookie = login.cookie;

  const roll = `INT${Date.now().toString().slice(-7)}`;
  const payload = {
    name: 'Integration Student',
    roll_number: roll,
    course: 'M.Tech',
    branch: 'ECE',
    semester: '2',
    email: `integration${roll.toLowerCase()}@example.com`,
    contact_number: '9123456780',
    address: 'Campus hostel',
    marks: 915,
  };

  const created = await request('/api/students', { method: 'POST', body: payload, cookie });
  assert.equal(created.status, 201, JSON.stringify(created.json));

  const log = readFileSync(logPath, 'utf8');
  for (const command of ['ping', 'version', `email ${payload.email}`, `roll ${roll}`, `contact ${payload.contact_number}`, `mark 915 0 1000`]) {
    assert.ok(log.includes(command), `C++ bridge should have received: ${command}`);
  }

  const stored = await db.getStudent(created.json.student.id);
  assert.equal(stored.roll_number, roll);
  assert.equal(stored.created_by, login.json.user.id);

  const privateView = await request(`/api/students/${created.json.student.id}`, { cookie });
  assert.equal(privateView.json.student.email, payload.email);
  assert.equal(privateView.json.student.contact_number, payload.contact_number);

  const directory = await request('/api/public/students?limit=100');
  const entry = directory.json.students.find((student) => student.roll_number === roll);
  assert.deepEqual(entry, { name: payload.name, roll_number: roll });
  assert.ok(!JSON.stringify(directory.json).includes(payload.email));

  const invalid = await request('/api/students', {
    method: 'POST', cookie,
    body: { ...payload, roll_number: `BAD${roll}`, email: 'bad-email' },
  });
  assert.equal(invalid.status, 400);
  assert.ok(invalid.json.error.details.email);
  assert.equal((await db.getStudentByRoll(`BAD${roll}`)), null);
});
