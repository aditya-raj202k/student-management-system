import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temp = mkdtempSync(join(tmpdir(), 'sms-frontend-'));
process.env.DB_MODE = 'demo';
process.env.DEMO_DB_PATH = join(temp, 'frontend.db');
process.env.SESSION_SECRET = 'frontend-test-secret-9c3b7a1e';
process.env.CPP_BRIDGE_PATH = resolve(root, 'cpp/build/student_validator');

const { createApp } = await import('../server/app.js');
const { getDb, closeDb } = await import('../server/db/index.js');
await getDb();
const server = createApp().listen(0);
await new Promise((ready) => server.once('listening', ready));
const base = `http://127.0.0.1:${server.address().port}`;

const publicDir = resolve(root, 'public');
const pages = [
  'index.html', 'about.html', 'features.html', 'students.html', 'contact.html', 'login.html',
  'dashboard/teacher.html', 'dashboard/admin.html',
];

const read = (file) => readFileSync(join(publicDir, file), 'utf8');

after(async () => {
  server.closeAllConnections?.();
  await new Promise((done) => server.close(done));
  await closeDb();
  rmSync(temp, { recursive: true, force: true });
});

test('Frontend: pages, navigation, accessibility and privacy', async (t) => {
  await t.test('every page and local asset loads over HTTP', async () => {
    const assets = new Set(['/css/styles.css', '/js/common.js', '/js/public.js', '/js/login.js', '/js/dashboard.js']);
    for (const page of pages) {
      const response = await fetch(`${base}/${page}`);
      assert.equal(response.status, 200, `${page} should load`);
      const html = await response.text();
      for (const match of html.matchAll(/(?:href|src)="(\/[^"#?]+)"/g)) {
        assets.add(match[1]);
      }
    }
    for (const asset of assets) {
      const response = await fetch(`${base}${asset}`);
      assert.equal(response.status, 200, `${asset} should load`);
    }
  });

  await t.test('login redirects point to existing dashboard pages', async () => {
    for (const target of ['/dashboard/admin.html', '/dashboard/teacher.html']) {
      const response = await fetch(`${base}${target}`);
      assert.equal(response.status, 200, `${target} should exist`);
    }
    const code = readFileSync(join(publicDir, 'js', 'login.js'), 'utf8');
    const common = readFileSync(join(publicDir, 'js', 'common.js'), 'utf8');
    assert.ok(code.includes('dashboardFor('), 'login should use the shared dashboard helper');
    assert.ok(common.includes("'/dashboard/admin.html'"));
    assert.ok(common.includes("'/dashboard/teacher.html'"));
    assert.ok(!code.includes("'/admin.html'") && !code.includes("'/teacher.html'"));
  });

  await t.test('all required public navigation links exist', () => {
    const required = ['index.html', 'about.html', 'features.html', 'students.html', 'contact.html', 'login.html'];
    for (const page of pages.slice(0, 6)) {
      const html = read(page);
      for (const target of required) {
        assert.ok(html.includes(`href="/${target}"`), `${page} should link to ${target}`);
      }
      assert.ok(html.includes('class="site-footer"'), `${page} should have a footer`);
      assert.ok(html.includes('id="menu-toggle"'), `${page} should have a mobile menu toggle`);
    }
  });

  await t.test('public directory markup shows only name and roll number', () => {
    const html = read('students.html');
    const thead = html.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] || '';
    const headers = [...thead.matchAll(/<th[^>]*>(.*?)<\/th>/g)].map((match) => match[1].trim());
    assert.deepEqual(headers, ['Student Name', 'Roll Number']);
    assert.ok(
      !/name="(email|contact_number|marks|address|date_of_birth|gender|photo_url|percentage)"/i.test(html),
      'directory page must not contain private student form fields',
    );
    assert.ok(!/student\.(email|contact_number|marks|address)/i.test(html));
  });

  await t.test('login page supports both roles and teacher code', () => {
    const html = read('login.html');
    assert.ok(html.includes('id="login-role"'));
    assert.ok(html.includes('id="login-code"'));
    assert.ok(html.includes('id="demo-note"'));
    assert.ok(html.includes('name="teacherCode"'));
  });

  await t.test('dashboards contain their required sections only', () => {
    const teacher = read('dashboard/teacher.html');
    for (const section of ['overview', 'students', 'add-student', 'search', 'profile', 'my-code']) {
      assert.ok(teacher.includes(`data-section="${section}"`), `teacher dashboard needs ${section}`);
    }
    assert.ok(!teacher.includes('#teachers'), 'teacher dashboard must not link to teacher management');
    assert.ok(!teacher.includes('Teacher Management'));

    const admin = read('dashboard/admin.html');
    for (const section of ['overview', 'statistics', 'students', 'add-student', 'teachers', 'add-teacher', 'messages', 'settings', 'profile']) {
      assert.ok(admin.includes(`data-section="${section}"`), `admin dashboard needs ${section}`);
    }
    for (const section of [...new Set([...teacher.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]))]) {
      if (['overview', 'students', 'add-student', 'profile'].includes(section)) continue;
      assert.ok(!admin.includes(`data-section="${section}"`) || ['statistics', 'teachers', 'add-teacher', 'messages', 'settings'].includes(section));
    }
  });

  await t.test('sidebar links match dashboard sections', () => {
    for (const file of ['dashboard/teacher.html', 'dashboard/admin.html']) {
      const html = read(file);
      const sections = [...html.matchAll(/data-section="([^"]+)"/g)].map((match) => match[1]);
      for (const section of sections) {
        assert.ok(html.includes(`href="#${section}"`), `${file} needs a sidebar link for ${section}`);
      }
    }
  });

  await t.test('admin dashboard does not break on the teacher-only code element', () => {
    const admin = read('dashboard/admin.html');
    const teacher = read('dashboard/teacher.html');
    assert.ok(!admin.includes('id="my-code"'), 'admin page has no teacher-code box');
    assert.ok(teacher.includes('id="my-code"'), 'teacher page has a teacher-code box');
    const code = read('js/dashboard.js');
    assert.ok(code.includes("const myCode = $('#my-code');"), 'dashboard JS must look up the code box safely');
    assert.ok(code.includes('if (myCode)'), 'dashboard JS must guard the teacher-only code box');
    assert.ok(admin.includes('/js/dashboard.js?v=2') && teacher.includes('/js/dashboard.js?v=2'), 'dashboards must load the fixed JS, not a cached copy');
  });

  await t.test('student forms upload a photo/PDF and details preview it on the right', () => {
    for (const file of ['dashboard/teacher.html', 'dashboard/admin.html']) {
      const html = read(file);
      assert.ok(html.includes('name="photo_file"'), `${file} needs a file upload`);
      assert.ok(html.includes('type="file"'), `${file} file input must accept files`);
      assert.ok(html.includes('accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"'));
      assert.ok(!html.includes('name="photo_url"'), `${file} should not use a URL field`);
    }
    const code = read('js/dashboard.js');
    assert.ok(code.includes('renderUploadPreview'));
    assert.ok(code.includes('/upload/info'));
    assert.ok(code.includes('student-detail-layout'));
    assert.ok(code.includes('class="preview-image"'));
    assert.ok(code.includes('class="preview-pdf"'));
    const css = read('css/styles.css');
    assert.ok(css.includes('.student-detail-layout'));
    assert.ok(css.includes('.detail-preview'));
  });

  await t.test('forms and inputs have accessible labels', () => {
    for (const file of [...pages.slice(0, 6), ...pages.slice(6)]) {
      const html = read(file);
      for (const match of html.matchAll(/<input\b([^>]*)\bid="([^"]+)"([^>]*)>/g)) {
        const attributes = `${match[1]} ${match[3]}`;
        if (/type="hidden"/.test(attributes)) continue;
        assert.ok(
          html.includes(`for="${match[2]}"`),
          `${file}: input #${match[2]} needs a label`,
        );
      }
    }
  });

  await t.test('no inline handlers, javascript URLs or external scripts', () => {
    for (const file of pages) {
      const html = read(file);
      assert.ok(!/\sonclick=|\sonchange=|\soninput=|\son submit=/i.test(html), `${file} has an inline handler`);
      assert.ok(!/javascript:/i.test(html), `${file} contains a javascript: URL`);
      assert.ok(!/<script[^>]+src="https?:/i.test(html), `${file} loads an external script`);
    }
  });

  await t.test('no secrets are present in frontend assets', () => {
    for (const file of pages) {
      const html = read(file);
      assert.ok(!/service_role|SUPABASE_|SESSION_SECRET/i.test(html), `${file} exposes configuration`);
    }
    const jsFiles = ['common.js', 'public.js', 'login.js', 'dashboard.js'];
    for (const file of jsFiles) {
      const code = readFileSync(join(publicDir, 'js', file), 'utf8');
      assert.ok(!/service_role|supabase\.co/i.test(code), `${file} references a secret or external DB`);
    }
  });

  await t.test('CSS includes responsive, loading, empty, modal and toast states', () => {
    const css = readFileSync(join(publicDir, 'css', 'styles.css'), 'utf8');
    for (const token of ['@media (max-width: 1000px)', '@media (max-width: 760px)', '.spinner', '.state', '.modal-backdrop', '.toast', '.dashboard', '.data-table', '.field-error']) {
      assert.ok(css.includes(token), `CSS should define ${token}`);
    }
  });

  await t.test('server serves a safe 404 page', async () => {
    const response = await fetch(`${base}/does-not-exist.html`);
    assert.equal(response.status, 404);
    const api = await fetch(`${base}/api/nope`);
    assert.equal(api.status, 404);
    assert.equal((await api.json()).error.code, 'not_found');
  });
});
