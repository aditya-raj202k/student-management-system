import {
  $, escapeHtml, api, initCommon, toast, getConfig, clearFieldErrors, showFieldErrors,
} from './common.js';

initCommon();

const config = await getConfig().catch(() => ({}));
document.querySelectorAll('[data-contact-email]').forEach((element) => {
  if (config.contact_email) element.textContent = config.contact_email;
});

const HOME_FEATURES = [
  ['＋', 'Add students', 'Capture complete student profiles with validated roll numbers, email, phone and marks.'],
  ['⌕', 'Search & filter', 'Find the right record quickly with search, course filters, sorting and pagination.'],
  ['◈', 'Role dashboards', 'Separate teacher and admin workspaces with permissions enforced on the server.'],
  ['✓', 'C++ validation core', 'Original C++ validators run on every student create and update request.'],
  ['▤', 'Clear statistics', 'Totals, averages and course distribution help you understand your cohort.'],
  ['◉', 'Privacy controls', 'Public visitors see only names and roll numbers; everything else stays private.'],
];

const featuresRoot = $('#home-features');
if (featuresRoot) {
  featuresRoot.innerHTML = HOME_FEATURES.map(
    ([icon, title, description]) => `
      <article class="card">
        <div class="card-icon">${icon}</div>
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(description)}</p>
      </article>`,
  ).join('');
}

const statStudents = $('#stat-students');
if (statStudents) {
  api('/api/public/students?limit=1')
    .then((result) => { statStudents.textContent = result.pagination.total.toLocaleString(); })
    .catch(() => { statStudents.textContent = '—'; });
}

const heroDirectory = $('#hero-directory');
if (heroDirectory) {
  api('/api/public/students?limit=5')
    .then(({ students }) => {
      if (!students.length) {
        heroDirectory.innerHTML = '<tr><td colspan="2" class="muted">No students yet.</td></tr>';
        return;
      }
      heroDirectory.innerHTML = students.map(
        (student) => `
          <tr>
            <td><div class="person"><span class="avatar">${escapeHtml(student.name.slice(0, 1).toUpperCase())}</span><strong>${escapeHtml(student.name)}</strong></div></td>
            <td>${escapeHtml(student.roll_number)}</td>
          </tr>`,
      ).join('');
    })
    .catch(() => {
      heroDirectory.innerHTML = '<tr><td colspan="2" class="muted">Directory unavailable right now.</td></tr>';
    });
}

const directoryBody = $('#directory-body');
if (directoryBody) {
  const form = $('#directory-filters');
  const errorBox = $('#directory-error');
  const summary = $('#directory-summary');
  const pageLabel = $('#directory-page');
  const prev = $('#directory-prev');
  const next = $('#directory-next');
  const state = { q: '', sort: 'name', dir: 'asc', page: 1, limit: 10 };

  async function load() {
    errorBox.classList.add('hidden');
    directoryBody.innerHTML = '<tr><td colspan="2"><div class="state"><div class="spinner"></div><strong>Loading directory…</strong></div></td></tr>';
    prev.disabled = true;
    next.disabled = true;
    try {
      const params = new URLSearchParams({
        q: state.q, sort: state.sort, dir: state.dir, page: state.page, limit: state.limit,
      });
      const result = await api(`/api/public/students?${params}`);
      const { students, pagination } = result;
      if (!students.length) {
        directoryBody.innerHTML = `
          <tr><td colspan="2">
            <div class="state"><div class="state-icon">⌕</div><strong>No students found</strong>
            <span>${state.q ? 'Try a different search term.' : 'Student records will appear here once added.'}</span></div>
          </td></tr>`;
      } else {
        directoryBody.innerHTML = students.map(
          (student) => `
            <tr>
              <td class="primary-cell">${escapeHtml(student.name)}</td>
              <td><span class="pill pill-blue">${escapeHtml(student.roll_number)}</span></td>
            </tr>`,
        ).join('');
      }
      summary.textContent = `Showing ${students.length} of ${pagination.total} student${pagination.total === 1 ? '' : 's'}`;
      pageLabel.textContent = `Page ${pagination.page} of ${pagination.pages}`;
      prev.disabled = pagination.page <= 1;
      next.disabled = pagination.page >= pagination.pages;
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.classList.remove('hidden');
      directoryBody.innerHTML = '<tr><td colspan="2"><div class="state"><strong>Could not load the directory</strong><span>Please try again.</span></div></td></tr>';
      summary.textContent = 'Directory unavailable';
      pageLabel.textContent = '—';
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    state.q = String(data.get('q') || '').trim();
    state.sort = String(data.get('sort'));
    state.dir = String(data.get('dir'));
    state.page = 1;
    load();
  });
  $('#directory-reset').addEventListener('click', () => {
    form.reset();
    state.q = '';
    state.sort = 'name';
    state.dir = 'asc';
    state.page = 1;
    load();
  });
  prev.addEventListener('click', () => { if (state.page > 1) { state.page -= 1; load(); } });
  next.addEventListener('click', () => { state.page += 1; load(); });
  load();
}

const contactForm = $('#contact-form');
if (contactForm) {
  const errorBox = $('#contact-error');
  contactForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFieldErrors(contactForm);
    errorBox.classList.add('hidden');
    const submit = contactForm.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.textContent = 'Sending…';
    try {
      const payload = Object.fromEntries(new FormData(contactForm));
      const result = await api('/api/public/contact', { method: 'POST', body: payload });
      toast(result.message, 'success', 'Message sent');
      contactForm.reset();
    } catch (error) {
      if (error.details) showFieldErrors(contactForm, error.details);
      else {
        errorBox.textContent = error.message;
        errorBox.classList.remove('hidden');
      }
      toast(error.message, 'error', 'Could not send');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Send message';
    }
  });
}
