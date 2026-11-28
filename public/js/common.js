/* Shared frontend utilities (no frameworks, no inline handlers). */
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export async function api(path, options = {}) {
  const config = {
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(options.headers || {}) },
    ...options,
  };
  if (options.body && !(options.body instanceof FormData)) {
    config.headers['Content-Type'] = 'application/json';
    if (typeof options.body !== 'string') config.body = JSON.stringify(options.body);
  }
  const response = await fetch(path, config);
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error?.message || `Request failed (${response.status})`);
    error.status = response.status;
    error.code = payload?.error?.code || 'request_failed';
    error.details = payload?.error?.details || null;
    throw error;
  }
  return payload;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() || '')
    .join('') || '?';

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

export function toast(message, type = 'success', title = '') {
  let stack = $('#toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toast-stack';
    stack.className = 'toast-stack';
    document.body.append(stack);
  }
  const element = document.createElement('div');
  element.className = `toast ${type}`;
  element.setAttribute('role', type === 'error' ? 'alert' : 'status');
  element.innerHTML = `${title ? `<strong>${escapeHtml(title)}</strong>` : ''}<span>${escapeHtml(message)}</span>`;
  stack.append(element);
  setTimeout(() => element.remove(), 5000);
}

export function showFieldErrors(form, details = {}) {
  clearFieldErrors(form);
  Object.entries(details).forEach(([name, message]) => {
    const input = form.elements.namedItem(name);
    if (!input) return;
    const field = input.closest('.field');
    field?.classList.add('invalid');
    const target = field?.querySelector('.field-error');
    if (target) target.textContent = message;
  });
  const firstInvalid = form.querySelector('.field.invalid input, .field.invalid select, .field.invalid textarea');
  firstInvalid?.focus();
}

export function clearFieldErrors(form) {
  $$('.field.invalid', form).forEach((field) => field.classList.remove('invalid'));
  $$('.field-error', form).forEach((element) => { element.textContent = ''; });
}

export function serializeForm(form) {
  const data = {};
  for (const element of form.elements) {
    if (!element.name || element.disabled) continue;
    if (element.type === 'checkbox') data[element.name] = element.checked;
    else if (element.type === 'radio') { if (element.checked) data[element.name] = element.value; }
    else data[element.name] = element.value;
  }
  return data;
}

export function setLoading(button, loading) {
  if (!button) return;
  button.disabled = loading;
  if (loading) {
    button.dataset.restoreText = button.textContent;
    button.textContent = 'Working…';
  } else {
    button.textContent = button.dataset.restoreText || button.textContent;
    delete button.dataset.restoreText;
  }
}

export function openModal(html, { label = 'Dialog' } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(label)}">${html}</div>`;
  document.body.append(backdrop);
  const controller = new AbortController();
  const close = () => { controller.abort(); backdrop.remove(); };
  backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  }, { signal: controller.signal });
  $$('.modal-close', backdrop).forEach((button) => button.addEventListener('click', close));
  return { element: backdrop, close };
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const modal = openModal(`
      <div class="modal-head"><h2>${escapeHtml(title)}</h2><button class="modal-close" type="button" aria-label="Close">×</button></div>
      <p class="muted">${escapeHtml(message)}</p>
      <div class="form-actions">
        <button class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" type="button" data-confirm>${escapeHtml(confirmLabel)}</button>
        <button class="btn btn-outline" type="button" data-cancel>Cancel</button>
      </div>
    `, { label: title });
    const finish = (value) => { modal.close(); resolve(value); };
    $('[data-confirm]', modal.element).addEventListener('click', () => finish(true));
    $('[data-cancel]', modal.element).addEventListener('click', () => finish(false));
  });
}

let configCache = null;
export async function getConfig() {
  if (!configCache) configCache = (await api('/api/public/config')).config;
  return configCache;
}

export function clearConfigCache() {
  configCache = null;
}

export const dashboardFor = (role) =>
  (role === 'admin' ? '/dashboard/admin.html' : '/dashboard/teacher.html');

export async function requireSession(expectedRole = null) {
  try {
    const { user } = await api('/api/auth/me');
    if (expectedRole && user.role !== expectedRole) {
      location.replace(dashboardFor(user.role));
      return null;
    }
    return user;
  } catch {
    const next = encodeURIComponent(location.pathname + location.search + location.hash);
    location.replace(`/login.html?next=${next}`);
    return null;
  }
}

export async function logout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* still navigate away */ }
  location.replace('/login.html');
}

export function initCommon() {
  $$('[data-logout]').forEach((button) => button.addEventListener('click', logout));
  const toggle = $('#menu-toggle');
  const nav = $('#site-nav');
  toggle?.addEventListener('click', () => nav?.classList.toggle('open'));
  $$('#site-nav a').forEach((link) => link.addEventListener('click', () => nav?.classList.remove('open')));
  const current = location.pathname.split('/').pop() || 'index.html';
  $$(`.site-nav a[href="./${current}"], .site-nav a[href="/${current}"]`).forEach((link) => link.classList.add('active'));
  $$('[data-year]').forEach((element) => { element.textContent = new Date().getFullYear(); });
  $$('[data-institution]').forEach(async (element) => {
    try { element.textContent = (await getConfig()).institution_name; } catch { /* keep default */ }
  });
}
