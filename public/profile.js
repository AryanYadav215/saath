import { request } from './api.js';

const form = document.querySelector('#profile-form');
const status = document.querySelector('#status');
const points = document.querySelector('#points');
const pointsDetail = document.querySelector('#points-detail');

function renderIdentity(profile) {
  document.querySelector('#member-name').textContent = profile.name || 'My profile';
  document.querySelector('#member-avatar').textContent = profile.name?.trim().slice(0, 1).toUpperCase() || '✿';
  document.querySelector('#member-location').textContent = [profile.city, profile.region, profile.country].filter(Boolean).join(', ') || 'Add your location to find your local leaderboard.';
}

async function load() {
  const profile = await request('/api/profile');
  for (const field of ['name', 'city', 'region', 'country', 'bio']) form.elements[field].value = profile[field] ?? '';
  form.elements.ranked.checked = Boolean(profile.ranked);
  form.elements.showOnEvents.checked = Boolean(profile.showOnEvents);
  document.querySelector('#email').value = profile.email;
  document.querySelector('#admin-link').hidden = !profile.admin;
  renderIdentity(profile);
  document.querySelector('#event-count').textContent = profile.events;
  document.querySelector('#project-count').textContent = profile.projects;
  document.querySelector('#saved-count').textContent = profile.saved;
  points.textContent = profile.events * profile.pointsPerEvent;
  pointsDetail.textContent = `${profile.events} confirmed ${profile.events === 1 ? 'event' : 'events'} · ${profile.pointsPerEvent} points per event`;
  form.hidden = false;
}

load().then(() => { status.textContent = ''; }).catch(error => { status.textContent = error.message; });
form.addEventListener('submit', async event => {
  event.preventDefault();
  const formData = new FormData(form);
  const values = { ...Object.fromEntries(formData), ranked: formData.has('ranked'), showOnEvents: formData.has('showOnEvents') };
  event.submitter.disabled = true;
  status.textContent = 'Saving profile…';
  try {
    await request('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
    form.elements.country.value = values.country.trim().toUpperCase();
    renderIdentity({ name:values.name.trim(), city:values.city.trim(), region:values.region.trim(), country:form.elements.country.value });
    status.textContent = 'Profile saved.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    event.submitter.disabled = false;
  }
});

document.querySelector('#logout').addEventListener('click', async event => {
  const control = event.currentTarget;
  control.disabled = true;
  try {
    await request('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    location.replace('/login');
  } catch (error) { status.textContent = error.message; control.disabled = false; }
});
