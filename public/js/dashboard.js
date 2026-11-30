import {
  $, $$, api, initCommon, toast, getConfig, clearConfigCache,
  escapeHtml, initials, formatDate, serializeForm, clearFieldErrors,
  showFieldErrors, setLoading, openModal, confirmDialog, requireSession,
} from './common.js';

const role = document.body.dataset.role;
const user = await requireSession(role);

const SECTION_COPY = {
  overview: ['Dashboard overview', 'A quick view of records and activity.'],
  statistics: ['Statistics', 'Performance and cohort insights.'],
  students: ['Students', 'Search, filter and manage student records.'],
  'add-student': ['Student form', 'Add a new student or update an existing record.'],
  search: ['Search students', 'Find a student record quickly.'],
  teachers: ['Teacher management', 'Manage teacher accounts, codes and permissions.'],
  'add-teacher': ['Teacher form', 'Create or edit a teacher account.'],
  messages: ['Messages', 'Contact requests received from the public site.'],
  settings: ['Settings', 'Configure public information and validation ranges.'],
  profile: ['My profile', 'Your account details.'],
  'my-code': ['My teacher code', 'Your second authentication factor.'],
};

const state = {
  config: null,
  options: { courses: [], branches: [], semesters: [] },
  students: { items: [], page: 1, pages: 1, total: 0, limit: 10 },
  teachers: [],
  messages: [],
  profiles: new Map(),
};

function dashboardError(message) {
  const box = $('#dashboard-error');
  if (!box) return;
  box.textContent = message || '';
  box.classList.toggle('hidden', !message);
}

function statCard(value, label) {
  return `<div class="card"><div class="value">${escapeHtml(value)}</div><div class="label">${escapeHtml(label)}</div></div>`;
}

function renderStats(target, stats) {
  if (!target) return;
  const cards = [
    statCard(stats.total_students ?? 0, 'Total students'),
    statCard(stats.average_marks ?? 0, 'Average marks'),
    statCard(stats.highest_marks ?? 0, 'Highest marks'),
    role === 'admin'
      ? statCard(`${stats.active_teachers ?? 0}/${stats.total_teachers ?? 0}`, 'Active teachers')
      : statCard(stats.lowest_marks ?? 0, 'Lowest marks'),
  ];
  target.innerHTML = cards.join('');
}

function renderCourses(target, courses = []) {
  if (!target) return;
  if (!courses.length) {
    target.innerHTML = '<div class="state"><strong>No course data yet</strong><span>Add students to see distribution.</span></div>';
    return;
  }
  const max = Math.max(...courses.map((item) => item.count), 1);
  target.innerHTML = courses.map((item) => `
    <div class="bar-row">
      <span class="muted">${escapeHtml(item.course)}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.round((item.count / max) * 100)}%"></div></div>
      <strong>${item.count}</strong>
    </div>`).join('');
}

function renderOverviewRecent(students) {
  const target = $('#overview-recent');
  if (!target) return;
  if (!students.length) {
    target.innerHTML = '<tr><td colspan="4"><div class="state"><strong>No students yet</strong></div></td></tr>';
    return;
  }
  target.innerHTML = students.map((student) => `
    <tr>
      <td><div class="person"><span class="avatar">${escapeHtml(initials(student.name))}</span><div><strong>${escapeHtml(student.name)}</strong><small>${escapeHtml(student.roll_number)}</small></div></div></td>
      <td>${escapeHtml(student.roll_number)}</td>
      <td>${escapeHtml(student.course || '—')}</td>
      <td><strong>${escapeHtml(student.marks)}</strong></td>
    </tr>`).join('');
}

async function loadOverview() {
  const statsUrl = role === 'admin' ? '/api/admin/stats' : '/api/students/stats';
  const [statsResult, studentsResult] = await Promise.all([
    api(statsUrl),
    api('/api/students?limit=5&page=1'),
  ]);
  renderStats($('#overview-stats'), statsResult.stats);
  renderCourses($('#overview-courses'), statsResult.courses);
  renderOverviewRecent(studentsResult.students);
  if (role === 'admin') renderStats($('#stats-cards'), statsResult.stats);
  if (role === 'admin') renderCourses($('#stats-courses'), statsResult.courses);
  return statsResult;
}

async function loadOptions() {
  const result = await api('/api/students/options');
  state.options = result.options;
  const fill = (id, values) => {
    const select = $(id);
    if (!select) return;
    const selected = select.value;
    select.innerHTML = `<option value="">${id === '#student-semester' ? 'Select…' : 'All'}</option>` +
      values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
    select.value = selected;
  };
  fill('#student-course', state.options.courses);
  fill('#student-branch', state.options.branches);
  const courseList = $('#course-options');
  if (courseList) courseList.innerHTML = state.options.courses.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('');
  const branchList = $('#branch-options');
  if (branchList) branchList.innerHTML = state.options.branches.map((b) => `<option value="${escapeHtml(b)}"></option>`).join('');
}

function studentRows(students) {
  if (!students.length) {
    return '<tr><td colspan="6"><div class="state"><div class="state-icon">⌕</div><strong>No students found</strong><span>Try changing filters or add a new student.</span></div></td></tr>';
  }
  return students.map((student) => {
    const secondary = role === 'admin'
      ? state.profiles.get(student.created_by) || (student.created_by === user.id ? user.full_name : 'Administrator')
      : student.course || '—';
    const fourth = role === 'admin' ? escapeHtml(secondary) : escapeHtml(student.contact_number);
    return `
      <tr>
        <td><div class="person"><span class="avatar">${escapeHtml(initials(student.name))}</span><div><strong class="primary-cell">${escapeHtml(student.name)}</strong><small>${escapeHtml(student.email)}</small></div></div></td>
        <td><span class="pill pill-blue">${escapeHtml(student.roll_number)}</span></td>
        <td>${escapeHtml(student.course || '—')}</td>
        <td>${fourth}</td>
        <td><strong>${escapeHtml(student.marks)}</strong>${student.percentage != null ? `<br><small class="muted">${escapeHtml(student.percentage)}%</small>` : ''}</td>
        <td><div class="actions">
          <button class="btn btn-outline btn-small" type="button" data-action="view" data-id="${student.id}">View</button>
          <button class="btn btn-soft btn-small" type="button" data-action="edit" data-id="${student.id}">Edit</button>
          <button class="btn btn-danger btn-small" type="button" data-action="delete" data-id="${student.id}">Delete</button>
        </div></td>
      </tr>`;
  }).join('');
}

async function loadStudents() {
  const form = $('#student-filters');
  const params = new URLSearchParams();
  if (form) {
    const data = new FormData(form);
    for (const [key, value] of data.entries()) {
      if (String(value).trim()) params.set(key, String(value).trim());
    }
  }
  params.set('page', String(state.students.page));
  params.set('limit', String(state.students.limit));
  const result = await api(`/api/students?${params}`);
  state.students = { ...state.students, ...result.pagination, items: result.students };
  const body = $('#students-body');
  if (body) body.innerHTML = studentRows(result.students);
  const summary = $('#students-summary');
  if (summary) summary.textContent = `Showing ${result.students.length} of ${result.pagination.total} record${result.pagination.total === 1 ? '' : 's'}`;
  const pageLabel = $('#students-page');
  if (pageLabel) pageLabel.textContent = `Page ${result.pagination.page} of ${result.pagination.pages}`;
  $('#students-prev').disabled = result.pagination.page <= 1;
  $('#students-next').disabled = result.pagination.page >= result.pagination.pages;
}

function formatFileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

/** Renders the teacher-uploaded image/PDF in the right-hand panel of the detail view. */
async function renderUploadPreview(student, root) {
  const target = $('[data-upload-preview]', root);
  if (!target) return;
  try {
    const { upload } = await api(`/api/students/${encodeURIComponent(student.id)}/upload/info`);
    if (!upload?.has_upload) {
      target.innerHTML = '<div class="preview-empty"><span class="preview-icon">▧</span><strong>No photo or PDF yet</strong><small>Upload one from the student form.</small></div>';
      return;
    }
    const src = `/api/students/${encodeURIComponent(student.id)}/upload`;
    const openButton = `<a class="btn btn-outline btn-small preview-open" href="${src}" target="_blank" rel="noopener">Open file</a>`;
    const label = `<p class="preview-name">${escapeHtml(upload.file_name)} <span>· ${formatFileSize(upload.size)}</span></p>`;
    if (String(upload.content_type).startsWith('image/')) {
      target.innerHTML = `<img class="preview-image" src="${src}" alt="Uploaded photo for ${escapeHtml(student.name)}">${label}${openButton}`;
    } else if (upload.content_type === 'application/pdf') {
      target.innerHTML = `<iframe class="preview-pdf" src="${src}" title="Uploaded PDF for ${escapeHtml(student.name)}"></iframe>${label}${openButton}`;
    } else {
      target.innerHTML = `<div class="preview-empty"><strong>Preview unavailable</strong><small>Unsupported file type.</small></div>${label}${openButton}`;
    }
  } catch (error) {
    target.innerHTML = `<div class="preview-empty"><strong>Preview unavailable</strong><small>${escapeHtml(error.message)}</small></div>`;
  }
}

async function showStudentDetails(student) {
  const detail = (label, value) => `<div class="detail-item"><span>${label}</span><strong>${escapeHtml(value ?? '—')}</strong></div>`;
  const modal = openModal(`
    <div class="modal-head"><h2>${escapeHtml(student.name)}</h2><button class="modal-close" type="button" aria-label="Close">×</button></div>
    <div class="student-detail-layout">
      <div class="detail-grid">
        ${detail('Roll number', student.roll_number)}${detail('Course', student.course)}
        ${detail('Branch', student.branch)}${detail('Semester', student.semester)}
        ${detail('Email', student.email)}${detail('Contact', student.contact_number)}
        ${detail('Date of birth', formatDate(student.date_of_birth))}${detail('Gender', student.gender)}
        ${detail('Marks', student.marks)}${detail('Percentage', student.percentage != null ? `${student.percentage}%` : '—')}
        ${detail('Admission year', student.admission_year)}${detail('Address', student.address)}
        ${detail('Created by', state.profiles.get(student.created_by) || (student.created_by === user.id ? user.full_name : 'Administrator'))}
        ${detail('Created', formatDate(student.created_at))}${detail('Updated', formatDate(student.updated_at))}
      </div>
      <aside class="detail-preview">
        <h3>Photo / PDF</h3>
        <div class="preview-frame" data-upload-preview><div class="preview-empty"><span class="preview-icon">▧</span><strong>Loading…</strong></div></div>
      </aside>
    </div>
    <div class="form-actions"><button class="btn btn-outline" type="button" data-close>Close</button></div>
  `, { label: 'Student details' });
  $('.modal', modal.element)?.classList.add('modal-wide');
  $('[data-close]', modal.element).addEventListener('click', modal.close);
  await renderUploadPreview(student, modal.element);
}

function fillStudentForm(student) {
  const form = $('#student-form');
  form.reset();
  clearFieldErrors(form);
  const fields = [
    'name', 'roll_number', 'course', 'branch', 'semester', 'email', 'contact_number',
    'date_of_birth', 'gender', 'address', 'marks', 'percentage', 'admission_year',
  ];
  for (const field of fields) {
    const input = form.elements.namedItem(field);
    if (input) input.value = student?.[field] ?? '';
  }
  $('#student-id').value = student?.id || '';
  $('#student-form-title').textContent = student ? `Edit ${student.name}` : 'Add a new student';
  $('#student-submit').textContent = student ? 'Save changes' : 'Save student';

  const hint = $('#s-photo-hint');
  if (hint) {
    hint.textContent = 'JPG, PNG, WebP, GIF or PDF • max 2 MB';
    if (student?.id) {
      api(`/api/students/${encodeURIComponent(student.id)}/upload/info`)
        .then(({ upload }) => {
          if (upload?.has_upload) {
            hint.textContent = `Current: ${upload.file_name} (${formatFileSize(upload.size)}). Choose a file to replace it.`;
          }
        })
        .catch(() => { /* keep the default hint */ });
    }
  }
}

function setupStudentEvents() {
  const body = $('#students-body');
  body?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const student = state.students.items.find((item) => item.id === button.dataset.id);
    if (!student) return;
    if (button.dataset.action === 'view') {
      showStudentDetails(student).catch((error) => dashboardError(error.message));
    }
    if (button.dataset.action === 'edit') {
      fillStudentForm(student);
      location.hash = 'add-student';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (button.dataset.action === 'delete') {
      const ok = await confirmDialog({
        title: 'Delete student?',
        message: `${student.name} (${student.roll_number}) will be permanently removed.`,
        confirmLabel: 'Delete student',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/students/${student.id}`, { method: 'DELETE' });
        toast('Student deleted.', 'success');
        await Promise.all([loadStudents(), loadOverview()]);
      } catch (error) {
        dashboardError(error.message);
        toast(error.message, 'error');
      }
    }
  });

  $('#student-filters')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    state.students.page = 1;
    try { await loadStudents(); } catch (error) { dashboardError(error.message); }
  });
  $('#student-reset')?.addEventListener('click', async () => {
    $('#student-filters').reset();
    state.students.page = 1;
    try { await loadStudents(); } catch (error) { dashboardError(error.message); }
  });
  $$('th[data-sort]').forEach((header) => {
    header.addEventListener('click', async () => {
      const sort = header.dataset.sort;
      const sortSelect = $('#student-sort');
      if (sortSelect) sortSelect.value = sort;
      const dirSelect = $('#student-dir');
      if (dirSelect) dirSelect.value = 'asc';
      state.students.page = 1;
      try { await loadStudents(); } catch (error) { dashboardError(error.message); }
    });
  });
  $('#students-prev')?.addEventListener('click', async () => {
    if (state.students.page > 1) { state.students.page -= 1; await loadStudents().catch((e) => dashboardError(e.message)); }
  });
  $('#students-next')?.addEventListener('click', async () => {
    if (state.students.page < state.students.pages) { state.students.page += 1; await loadStudents().catch((e) => dashboardError(e.message)); }
  });

  $('#quick-search-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    $('#student-q').value = $('#quick-search').value.trim();
    state.students.page = 1;
    location.hash = 'students';
    await loadStudents().catch((e) => dashboardError(e.message));
  });

  const studentForm = $('#student-form');
  $('#s-marks').addEventListener('input', () => {
    const max = Number(state.config?.mark_max || 1000);
    const value = Number($('#s-marks').value);
    $('#s-percentage').value = Number.isFinite(value) && max ? ((value / max) * 100).toFixed(2) : '';
  });
  $('#student-cancel').addEventListener('click', () => {
    fillStudentForm(null);
    toast('Form cleared.', 'success');
  });
  studentForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFieldErrors(studentForm);
    dashboardError('');
    const payload = new FormData(studentForm);
    const id = payload.get('id');
    payload.delete('id');
    if (!$('#s-photo')?.files?.length) payload.delete('photo_file');
    const submit = $('#student-submit');
    setLoading(submit, true);
    try {
      const result = id
        ? await api(`/api/students/${id}`, { method: 'PUT', body: payload })
        : await api('/api/students', { method: 'POST', body: payload });
      toast(result.message, 'success', id ? 'Student updated' : 'Student added');
      fillStudentForm(null);
      state.students.page = 1;
      await Promise.all([loadStudents(), loadOverview(), loadOptions()]);
      location.hash = 'students';
    } catch (error) {
      if (error.details) showFieldErrors(studentForm, error.details);
      dashboardError(error.message);
      toast(error.message, 'error');
    } finally {
      setLoading(submit, false);
    }
  });
}

function teacherRows() {
  if (!state.teachers.length) {
    return '<tr><td colspan="6"><div class="state"><strong>No teachers yet</strong><span>Add a teacher to get started.</span></div></td></tr>';
  }
  return state.teachers.map((teacher) => {
    const permissions = Object.entries(teacher.permissions || {})
      .filter(([, value]) => value)
      .map(([key]) => key.replace('AnyStudent', ' any student'))
      .join(', ') || 'Own students only';
    return `
      <tr>
        <td><div class="person"><span class="avatar">${escapeHtml(initials(teacher.full_name))}</span><div><strong>${escapeHtml(teacher.full_name)}</strong><small>${escapeHtml(teacher.email)}</small></div></div></td>
        <td>${escapeHtml(teacher.email)}</td>
        <td><code class="small">${escapeHtml(teacher.teacher_code_hint || '—')}</code></td>
        <td><span class="pill ${teacher.is_active ? 'pill-green' : 'pill-red'}">${teacher.is_active ? 'Active' : 'Inactive'}</span></td>
        <td class="small muted">${escapeHtml(permissions)}</td>
        <td><div class="actions">
          <button class="btn btn-outline btn-small" type="button" data-action="edit" data-id="${teacher.id}">Edit</button>
          <button class="btn btn-soft btn-small" type="button" data-action="code" data-id="${teacher.id}">View code</button>
          <button class="btn btn-outline btn-small" type="button" data-action="reset" data-id="${teacher.id}">Reset code</button>
          <button class="btn btn-outline btn-small" type="button" data-action="toggle" data-id="${teacher.id}">${teacher.is_active ? 'Deactivate' : 'Activate'}</button>
          <button class="btn btn-danger btn-small" type="button" data-action="delete" data-id="${teacher.id}">Delete</button>
        </div></td>
      </tr>`;
  }).join('');
}

function showCodeModal(code, teacherName = 'teacher') {
  const modal = openModal(`
    <div class="modal-head"><h2>Teacher code</h2><button class="modal-close" type="button" aria-label="Close">×</button></div>
    <p class="muted">Share this code securely with ${escapeHtml(teacherName)}. It is required together with their password.</p>
    <div class="code-box"><span>${escapeHtml(code)}</span><button class="btn btn-outline btn-small" type="button" data-copy>Copy</button></div>
    <div class="form-actions"><button class="btn btn-primary" type="button" data-close>Done</button></div>
  `, { label: 'Teacher code' });
  $('[data-close]', modal.element).addEventListener('click', modal.close);
  $('[data-copy]', modal.element).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code); toast('Code copied.', 'success'); }
    catch { toast('Copy failed — select the code manually.', 'error'); }
  });
}

async function loadTeachers() {
  const result = await api('/api/teachers');
  state.teachers = result.teachers;
  for (const teacher of result.teachers) state.profiles.set(teacher.id, teacher.full_name);
  const body = $('#teachers-body');
  if (body) body.innerHTML = teacherRows();
}

function fillTeacherForm(teacher) {
  const form = $('#teacher-form');
  form.reset();
  clearFieldErrors(form);
  $('#teacher-id').value = teacher?.id || '';
  $('#t-name').value = teacher?.full_name || '';
  $('#t-email').value = teacher?.email || '';
  $('#t-password').required = !teacher;
  $('#t-status').value = teacher?.is_active === false ? 'false' : 'true';
  for (const key of ['viewAnyStudent', 'editAnyStudent', 'deleteAnyStudent']) {
    const input = form.elements.namedItem(key);
    if (input) input.checked = Boolean(teacher?.permissions?.[key]);
  }
  $('#teacher-form-title').textContent = teacher ? `Edit ${teacher.full_name}` : 'Add a teacher';
  $('#teacher-submit').textContent = teacher ? 'Save changes' : 'Create teacher';
}

function setupTeacherEvents() {
  $('#teachers-body')?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const teacher = state.teachers.find((item) => item.id === button.dataset.id);
    if (!teacher) return;
    const action = button.dataset.action;
    if (action === 'edit') {
      fillTeacherForm(teacher);
      location.hash = 'add-teacher';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (action === 'code') {
      try {
        const result = await api(`/api/teachers/${teacher.id}/code`);
        showCodeModal(result.teacherCode, teacher.full_name);
      } catch (error) { toast(error.message, 'error'); }
    }
    if (action === 'reset') {
      const ok = await confirmDialog({ title: 'Reset teacher code?', message: `A new code will be generated for ${teacher.full_name}. The old code will stop working.`, confirmLabel: 'Reset code', danger: true });
      if (!ok) return;
      try {
        const result = await api(`/api/teachers/${teacher.id}/code/reset`, { method: 'POST' });
        showCodeModal(result.teacherCode, teacher.full_name);
        await loadTeachers();
        toast('Teacher code reset.', 'success');
      } catch (error) { toast(error.message, 'error'); }
    }
    if (action === 'toggle') {
      try {
        await api(`/api/teachers/${teacher.id}/${teacher.is_active ? 'deactivate' : 'activate'}`, { method: 'POST' });
        await loadTeachers();
        toast(teacher.is_active ? 'Teacher deactivated.' : 'Teacher activated.', 'success');
      } catch (error) { toast(error.message, 'error'); }
    }
    if (action === 'delete') {
      const ok = await confirmDialog({ title: 'Delete teacher?', message: `${teacher.full_name} will lose dashboard access. Their student records remain with the administrator.`, confirmLabel: 'Delete teacher', danger: true });
      if (!ok) return;
      try {
        await api(`/api/teachers/${teacher.id}`, { method: 'DELETE' });
        await loadTeachers();
        toast('Teacher deleted.', 'success');
      } catch (error) { toast(error.message, 'error'); }
    }
  });

  $('#teacher-cancel')?.addEventListener('click', () => fillTeacherForm(null));
  $('#teacher-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    clearFieldErrors(form);
    const data = serializeForm(form);
    const id = data.id;
    delete data.id;
    const payload = {
      full_name: data.full_name,
      email: data.email,
      is_active: data.is_active === 'true',
      permissions: {
        viewAnyStudent: Boolean(data.viewAnyStudent),
        editAnyStudent: Boolean(data.editAnyStudent),
        deleteAnyStudent: Boolean(data.deleteAnyStudent),
      },
    };
    if (data.password) payload.password = data.password;
    const submit = $('#teacher-submit');
    setLoading(submit, true);
    try {
      const result = id
        ? await api(`/api/teachers/${id}`, { method: 'PUT', body: payload })
        : await api('/api/teachers', { method: 'POST', body: payload });
      toast(id ? 'Teacher updated.' : 'Teacher created.', 'success');
      fillTeacherForm(null);
      if (result.teacherCode) showCodeModal(result.teacherCode, result.teacher.full_name);
      await loadTeachers();
      location.hash = 'teachers';
    } catch (error) {
      if (error.details) showFieldErrors(form, error.details);
      dashboardError(error.message);
      toast(error.message, 'error');
    } finally {
      setLoading(submit, false);
    }
  });
}

async function loadMessages() {
  const result = await api('/api/admin/messages');
  state.messages = result.messages;
  const body = $('#messages-body');
  if (!body) return;
  if (!result.messages.length) {
    body.innerHTML = '<tr><td colspan="5"><div class="state"><strong>No messages yet</strong><span>Contact form submissions will appear here.</span></div></td></tr>';
    return;
  }
  body.innerHTML = result.messages.map((message) => `
    <tr>
      <td><strong>${escapeHtml(message.name)}</strong><br><small class="muted">${escapeHtml(message.email)}</small></td>
      <td>${escapeHtml(message.subject || '—')}</td>
      <td class="small">${escapeHtml(message.message.slice(0, 160))}${message.message.length > 160 ? '…' : ''}</td>
      <td>${formatDate(message.created_at)}<br><span class="pill ${message.is_read ? 'pill-green' : 'pill-amber'}">${message.is_read ? 'Read' : 'New'}</span></td>
      <td><div class="actions">
        ${message.is_read ? '' : `<button class="btn btn-soft btn-small" type="button" data-action="read" data-id="${message.id}">Mark read</button>`}
        <button class="btn btn-danger btn-small" type="button" data-action="delete" data-id="${message.id}">Delete</button>
      </div></td>
    </tr>`).join('');
}

function setupMessageEvents() {
  $('#messages-body')?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    try {
      if (button.dataset.action === 'read') await api(`/api/admin/messages/${button.dataset.id}/read`, { method: 'POST' });
      if (button.dataset.action === 'delete') {
        const ok = await confirmDialog({ title: 'Delete message?', message: 'This message will be permanently removed.', confirmLabel: 'Delete', danger: true });
        if (!ok) return;
        await api(`/api/admin/messages/${button.dataset.id}`, { method: 'DELETE' });
      }
      await loadMessages();
      toast('Message updated.', 'success');
    } catch (error) { toast(error.message, 'error'); }
  });
}

async function loadSettings() {
  const result = await api('/api/admin/settings');
  const form = $('#settings-form');
  if (!form) return;
  for (const [key, value] of Object.entries(result.settings)) {
    const input = form.elements.namedItem(key);
    if (input) input.value = value;
  }
}

function setupSettingsEvents() {
  $('#settings-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    clearFieldErrors(form);
    try {
      const result = await api('/api/admin/settings', { method: 'PUT', body: serializeForm(form) });
      clearConfigCache();
      state.config = await getConfig();
      $('#marks-hint').textContent = `Allowed range: ${state.config.mark_min}–${state.config.mark_max}`;
      toast(result.message, 'success');
    } catch (error) {
      if (error.details) showFieldErrors(form, error.details);
      toast(error.message, 'error');
    }
  });
}

function renderProfile() {
  const details = [
    ['Full name', user.full_name], ['Email', user.email],
    ['Role', user.role], ['User ID', user.id],
  ];
  if (user.role === 'teacher') {
    details.push(['Teacher code', user.teacher_code]);
    details.push(['Code hint', user.teacher_code_hint]);
  }
  const target = $('#profile-details');
  if (target) {
    target.innerHTML = details.map(([label, value]) => `
      <div class="detail-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '—')}</strong></div>`).join('');
  }
  const myCode = $('#my-code');
  if (myCode) myCode.textContent = user.teacher_code || '—';
  $('#sidebar-name').textContent = user.full_name;
  $('#sidebar-email').textContent = user.email;
  $('#copy-code')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(user.teacher_code || ''); toast('Code copied.', 'success'); }
    catch { toast('Copy failed — select the code manually.', 'error'); }
  });
}

function setupNavigation() {
  const sections = $$('.dashboard-section');
  const links = $$('.sidebar a[href^="#"]:not([data-logout])');
  function show(name) {
    const section = sections.find((element) => element.dataset.section === name);
    const active = section ? name : 'overview';
    sections.forEach((element) => element.classList.toggle('active', element.dataset.section === active));
    links.forEach((link) => link.classList.toggle('active', link.getAttribute('href') === `#${active}`));
    const copy = SECTION_COPY[active] || SECTION_COPY.overview;
    $('#page-title').textContent = copy[0];
    $('#page-subtitle').textContent = copy[1];
  }
  window.addEventListener('hashchange', () => show(location.hash.replace('#', '')));
  links.forEach((link) => link.addEventListener('click', () => show(link.getAttribute('href').slice(1))));
  show(location.hash.replace('#', ''));
}

const sectionLoaders = {
  overview: loadOverview,
  statistics: loadOverview,
  students: loadStudents,
  teachers: async () => { await loadTeachers(); },
  messages: loadMessages,
  settings: loadSettings,
};

async function withLoader(name) {
  try {
    await sectionLoaders[name]?.();
    dashboardError('');
  } catch (error) {
    dashboardError(error.message);
    if (error.status === 401) location.replace('/login.html');
  }
}

async function startDashboard() {
  initCommon();
  setupNavigation();
  renderProfile();
  state.config = await getConfig();
  $('#marks-hint').textContent = `Allowed range: ${state.config.mark_min}–${state.config.mark_max}`;
  state.students.limit = state.config.page_size || 10;

  try {
    await loadOptions();
    if (role === 'admin') {
      await withLoader('teachers');
      state.profiles.set(user.id, user.full_name);
    }
    await withLoader('overview');
    await withLoader(location.hash.replace('#', '') || 'overview');
    $('#dashboard-loading').classList.add('hidden');
  } catch (error) {
    $('#dashboard-loading').innerHTML = `<div class="state"><div class="state-icon">!</div><strong>Dashboard could not load</strong><span>${escapeHtml(error.message)}</span></div>`;
    dashboardError(error.message);
    return;
  }

  setupStudentEvents();
  if (role === 'admin') {
    setupTeacherEvents();
    setupMessageEvents();
    setupSettingsEvents();
  }
  window.addEventListener('hashchange', () => {
    const name = location.hash.replace('#', '');
    if (sectionLoaders[name]) withLoader(name);
  });
}

if (user) startDashboard();
