import { request } from './api.js';

const form = document.querySelector('[data-auth]');
const status = document.querySelector('#auth-status');
const heading = document.querySelector('#auth-title');
const edit = document.querySelector('[data-edit-email]');
const mode = form.dataset.auth;
const token = mode === 'verify' ? location.hash.slice(1) : '';

if (mode === 'verify' && token) history.replaceState(null, '', location.pathname);
if (mode === 'verify' && !/^[a-f0-9]{64}$/.test(token)) {
  form.hidden = true;
  status.textContent = 'Open the complete link from your email or request a new one.';
}

edit?.addEventListener('click', () => {
  heading.textContent = heading.dataset.original;
  form.hidden = false;
  edit.hidden = true;
  status.textContent = '';
  form.elements.email.focus();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  status.textContent = mode === 'verify' ? 'Verifying your link…' : 'Requesting an email…';
  try {
    const values = Object.fromEntries(new FormData(form));
    if (mode === 'verify') values.token = token;
    await request(`/api/auth/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
    if (mode === 'verify') {
      location.replace('/');
    } else {
      heading.dataset.original = heading.textContent;
      heading.textContent = 'Check your inbox';
      form.hidden = true;
      if (edit) edit.hidden = false;
      status.textContent = mode === 'signup' ? 'Look for a verification link from Saath. It expires in 15 minutes.' : 'If this email is registered, a sign-in link will arrive shortly.';
    }
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});
