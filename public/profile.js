import { request } from './api.js';

const form = document.querySelector('#profile-form');
const status = document.querySelector('#status');
const points = document.querySelector('#points');
const pointsDetail = document.querySelector('#points-detail');

async function load() {
  const profile = await request('/api/profile');
  for (const field of ['name', 'city', 'region', 'country']) form.elements[field].value = profile[field] ?? '';
  form.elements.ranked.checked = Boolean(profile.ranked);
  document.querySelector('#email').value = profile.email;
  points.textContent = profile.events * profile.pointsPerEvent;
  pointsDetail.textContent = `${profile.events} confirmed ${profile.events === 1 ? 'event' : 'events'} · ${profile.pointsPerEvent} points per event`;
  form.hidden = false;
}

load().then(() => { status.textContent = ''; }).catch(error => { status.textContent = error.message; });
form.addEventListener('submit', async event => {
  event.preventDefault();
  const formData = new FormData(form);
  const values = { ...Object.fromEntries(formData), ranked: formData.has('ranked') };
  event.submitter.disabled = true;
  status.textContent = 'Saving profile…';
  try {
    await request('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
    form.elements.country.value = values.country.trim().toUpperCase();
    status.textContent = 'Profile saved.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    event.submitter.disabled = false;
  }
});
