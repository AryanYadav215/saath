import { request } from './api.js';

const form = document.querySelector('#pilot-form');
const status = document.querySelector('#pilot-status');

async function setup() {
  const response = await fetch('/api/pilot');
  if (response.status === 401) {
    document.querySelector('#pilot-guest').hidden = false;
    status.textContent = '';
    return;
  }
  if (!response.ok) throw new Error('Unable to load the enquiry form. Please try again.');
  const { email, enquiry } = await response.json();
  document.querySelector('#pilot-email').value = email;
  for (const field of ['organization', 'description']) form.elements[field].value = enquiry?.[field] ?? '';
  form.hidden = false;
  status.textContent = enquiry ? 'Your enquiry is saved. You can update it below.' : '';
}

setup().catch(error => { status.textContent = error.message; });
form.onsubmit = async event => {
  event.preventDefault();
  event.submitter.disabled = true;
  status.textContent = 'Sending your enquiry…';
  try {
    await request('/api/pilot', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(Object.fromEntries(new FormData(form))) });
    status.textContent = 'Enquiry received. The Saath team can use your account email to follow up.';
  } catch (error) { status.textContent = error.message; }
  finally { event.submitter.disabled = false; }
};
