import { request } from './api.js';

const heading = document.querySelector('#ranking-heading');
const status = document.querySelector('#rank-status');
const list = document.querySelector('#rank-list');
const setup = document.querySelector('#setup');
const buttons = [...document.querySelectorAll('[data-scope]')];
let currentRequest;

function rankRow(row, pointsPerEvent) {
  const item = document.createElement('li');
  const name = document.createElement('strong');
  const location = document.createElement('span');
  const score = document.createElement('strong');
  name.textContent = row.name;
  location.textContent = `${row.city}, ${row.region}`;
  score.textContent = `${row.events * pointsPerEvent} pts`;
  item.append(name, location, score);
  return item;
}

async function select(scope) {
  currentRequest?.abort();
  const controller = new AbortController();
  currentRequest = controller;
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.scope === scope)));
  setup.hidden = true;
  list.hidden = true;
  list.replaceChildren();
  heading.textContent = 'Rankings';
  status.textContent = 'Loading rankings…';
  try {
    const result = await request(`/api/leaderboard?scope=${scope}`, { signal: controller.signal });
    if (controller.signal.aborted) return;
    if (result.needsProfile) {
      setup.hidden = false;
      status.textContent = 'Add your location to see rankings for your area, state and country.';
      return;
    }
    heading.textContent = result.location[scope];
    status.textContent = result.rows.length ? '' : 'No volunteers have shared points in this ranking yet.';
    list.replaceChildren(...result.rows.map(row => rankRow(row, result.pointsPerEvent)));
    list.hidden = !result.rows.length;
  } catch (error) {
    if (!controller.signal.aborted) status.textContent = error.message;
  }
}

buttons.forEach(button => button.addEventListener('click', () => select(button.dataset.scope)));
select('city');
