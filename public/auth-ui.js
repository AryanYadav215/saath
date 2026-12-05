import { request } from './api.js';

const form = document.querySelector('[data-auth]');
const status = document.querySelector('#auth-status');
const heading = document.querySelector('#auth-title');
const edit = document.querySelector('[data-edit-email]');
const preview = document.querySelector('#local-reset-link');
const mode = form.dataset.auth;
const requestedPage = new URLSearchParams(location.search).get('next') || '';
const next = /^\/ideas\/(?:mela|garden|books|[a-f0-9-]{36})$/.test(requestedPage) ? requestedPage : '/feed';
if (next !== '/feed') {
  for (const link of document.querySelectorAll('a[href="/login"], a[href="/signup"]')) link.href += `?next=${encodeURIComponent(next)}`;
}
const usesToken = mode === 'verify' || mode === 'reset';
const token = usesToken ? location.hash.slice(1) : '';

if (usesToken && token) history.replaceState(null, '', location.pathname);
if (usesToken && !/^[a-f0-9]{64}$/.test(token)) {
  form.hidden = true;
  status.textContent = 'Open the complete link from your email or request a new one.';
}

edit?.addEventListener('click', () => {
  heading.textContent = heading.dataset.original;
  form.hidden = false;
  edit.hidden = true;
  if (preview) preview.hidden = true;
  status.textContent = '';
  form.elements.email.focus();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  status.textContent = 'Please wait…';
  try {
    const values = Object.fromEntries(new FormData(form));
    if (values.confirm !== undefined && values.confirm !== values.password) throw new Error('The passwords don’t match.');
    delete values.confirm;
    if (usesToken) values.token = token;
    if (mode === 'signup' && next !== '/feed') values.next = next;
    const result = await request(`/api/auth/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
    if (result.signedIn) {
      location.replace(next);
    } else if (mode === 'reset') {
      location.replace('/login');
    } else {
      heading.dataset.original = heading.textContent;
      heading.textContent = result.previewUrl ? 'Your reset link is ready' : 'Check your inbox';
      form.hidden = true;
      if (edit) edit.hidden = false;
      if (preview && result.previewUrl) {
        preview.href = result.previewUrl;
        preview.hidden = false;
      }
      status.textContent = result.previewUrl ? 'Open the link below to set your password in this local preview.' : mode === 'signup' ? 'Look for a verification link from Saath. It expires in 15 minutes.' : 'If this email is registered, a reset link will arrive shortly.';
    }
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});
