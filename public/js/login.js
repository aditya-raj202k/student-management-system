import {
  $, api, initCommon, toast, getConfig, clearFieldErrors, showFieldErrors, dashboardFor,
} from './common.js';

initCommon();

const form = $('#login-form');
const roleSelect = $('#login-role');
const codeField = $('#code-field');
const errorBox = $('#login-error');
const submitButton = $('#login-submit');

const params = new URLSearchParams(location.search);
if (params.get('role') === 'teacher') roleSelect.value = 'teacher';
function syncCodeField() {
  const isTeacher = roleSelect.value === 'teacher';
  codeField.classList.toggle('hidden', !isTeacher);
  $('#login-code').required = isTeacher;
}
syncCodeField();
roleSelect.addEventListener('change', syncCodeField);

getConfig()
  .then((config) => {
    if (config.db_mode === 'demo') $('#demo-note').classList.remove('hidden');
  })
  .catch(() => {});

function safeNext() {
  const next = params.get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFieldErrors(form);
  errorBox.classList.add('hidden');
  submitButton.disabled = true;
  submitButton.textContent = 'Signing in…';
  try {
    const body = Object.fromEntries(new FormData(form));
    if (body.role !== 'teacher') delete body.teacherCode;
    const result = await api('/api/auth/login', { method: 'POST', body });
    toast(`Welcome, ${result.user.full_name}.`, 'success', 'Signed in');
    const destination = safeNext() || dashboardFor(result.user.role);
    location.replace(destination);
  } catch (error) {
    if (error.details) showFieldErrors(form, error.details);
    if (error.code === 'teacher_code_required' || error.code === 'invalid_teacher_code') {
      codeField.classList.remove('hidden');
      showFieldErrors(form, { teacherCode: error.message });
    }
    errorBox.textContent = error.message;
    errorBox.classList.remove('hidden');
    toast(error.message, 'error', 'Login failed');
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Sign in';
  }
});

api('/api/auth/me')
  .then(({ user }) => {
    if (!safeNext() || safeNext().startsWith('/login')) {
      location.replace(dashboardFor(user.role));
    }
  })
  .catch(() => {});
