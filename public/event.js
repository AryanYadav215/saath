import { request } from './api.js';
import { eventFields, eventFieldNames } from './event-fields.js';

const id = location.pathname.split('/').at(-1);
const endpoint = `/api/ideas/${id}`;
const byId = name => document.getElementById(name);
const status = byId('event-status');
const dialog = byId('event-dialog');
const form = byId('event-form');
let event;
let noticeTimer;

function notify(message) {
  status.textContent = message;
  status.classList.add('event-notice');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { status.textContent = ''; }, 6000);
}

function node(tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function button(label, action, type = 'secondary') {
  const control = node('button', label, `button ${type} small`);
  control.type = 'button';
  control.onclick = async () => {
    control.disabled = true;
    try { await action(); }
    catch (error) { notify(error.message); }
    finally { control.disabled = false; }
  };
  return control;
}

function post(path, body) {
  return request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function dateText(value) {
  return value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(value)) : 'Date to be confirmed';
}

function openAction(title, help, label, fields, action, values = {}) {
  byId('action-title').textContent = title;
  byId('action-help').textContent = help;
  byId('action-submit').textContent = label;
  byId('action-fields').innerHTML = fields;
  for (const [key, value] of Object.entries(values)) form.elements[key].value = value ?? '';
  const errorBox = byId('action-error');
  errorBox.hidden = true;
  form.onsubmit = async submission => {
    submission.preventDefault();
    submission.submitter.disabled = true;
    errorBox.hidden = true;
    try {
      const message = await action(Object.fromEntries(new FormData(form)));
      dialog.close();
      await load();
      notify(message);
    } catch (error) {
      if (dialog.open) { errorBox.textContent = error.message; errorBox.hidden = false; }
      else notify(error.message);
    } finally { submission.submitter.disabled = false; }
  };
  dialog.showModal();
}

function renderRole(role) {
  const row = node('li');
  const details = node('div');
  const open = role.capacity - role.filled;
  const availability = event.completed ? 'Event complete' : open ? `${open} of ${role.capacity} spots open` : 'All spots filled';
  details.append(node('strong', role.title), node('div', role.joined ? `${availability} · You offered to help` : availability, 'note'));
  row.append(details);
  if (event.sample) {
    const demo = node('a', 'Try the sample', 'button secondary small');
    demo.href = `/#idea-${id}`;
    row.append(demo);
  } else if (!event.completed && !event.own && role.joined) {
    row.append(button('Withdraw offer', async () => {
      await request(`/api/roles/${role.id}/offer`, { method: 'DELETE' });
      await load();
      notify('Offer withdrawn.');
    }));
  } else if (!event.completed && !event.own && open) {
    row.append(button('Offer to help', () => openAction('Offer to help', role.title, 'Send offer',
      '<label class="field">Your name<input name="name" maxlength="60" autocomplete="name" required></label><label class="field">Email or phone<input name="contact" maxlength="180" required></label><p class="note">Only the event organizer can see your contact details.</p>',
      async values => { await post(`/api/roles/${role.id}/offer`, values); return 'Your offer was sent to the organizer.'; }), 'primary'));
  }
  return row;
}

function renderVolunteer(person) {
  const card = node('li', '', 'volunteer-card');
  card.append(node('strong', person.name), node('div', person.roles.split('\n').join(' · '), 'note'),
    node('div', `${person.eventsAttended} confirmed ${person.eventsAttended === 1 ? 'event' : 'events'} on Saath`, 'note'));
  if (person.attended) card.append(node('span', 'Attendance confirmed for this event', 'event-tag'));
  if (person.bio) card.append(node('p', person.bio));
  return card;
}

async function load() {
  event = await request(endpoint);
  document.title = `${event.title} · Saath`;
  byId('event-label').textContent = `${event.category} · ${event.sample ? 'Sample event' : event.completed ? 'Completed' : 'Community event'}`;
  byId('event-title').textContent = event.title;
  byId('event-description').textContent = event.description;
  const facts = [['When', dateText(event.eventDate) + (event.startsAt ? ` · ${event.startsAt} local time` : '')], ['Area', event.city], ['Where to meet', event.venue || 'Meeting point to be confirmed']];
  byId('facts').replaceChildren(...facts.map(([label, value]) => {
    const item = node('div'); item.append(node('dt', label), node('dd', value)); return item;
  }));
  const sections = [['Schedule and activities', event.agenda], ['What to bring, costs or requirements', event.preparation], ['Accessibility and travel', event.accessibility]];
  byId('logistics').replaceChildren(...sections.map(([title, description]) => {
    const section = node('section'); section.append(node('h3', title), node('p', description || 'The organizer hasn’t added this information yet.')); return section;
  }));
  const host = byId('host');
  host.replaceChildren(node('strong', event.organizer));
  if (event.host) {
    if (event.host.name !== event.organizer) host.append(node('p', `Posted by ${event.host.name}`, 'note'));
    if (event.host.bio) host.append(node('p', event.host.bio, 'event-copy'));
    host.append(node('p', `${event.host.eventsOrganized} completed ${event.host.eventsOrganized === 1 ? 'project' : 'projects'} organized · ${event.host.eventsAttended} confirmed ${event.host.eventsAttended === 1 ? 'event' : 'events'} attended`, 'event-tag'));
  } else host.append(node('p', 'This is an example of how a project could work on Saath.', 'note'));
  byId('role-list').replaceChildren(...event.roles.map(renderRole));
  byId('volunteer-list').replaceChildren(...(event.volunteers.length ? event.volunteers.map(renderVolunteer) : [node('li', 'No volunteers have shared their profiles on this event yet.', 'note')]));
  byId('bookmark').hidden = Boolean(event.sample);
  byId('bookmark').textContent = event.saved ? 'Remove from saved' : 'Save idea';
  byId('edit-event').hidden = !event.own || Boolean(event.completed);
  const manage = byId('manage');
  manage.hidden = !event.own;
  manage.href = `/activity#idea-${id}`;
  byId('report').hidden = event.sample || Boolean(event.own);
  byId('event-content').hidden = false;
}

byId('edit-event').onclick = () => openAction('Edit event details', 'Update the information volunteers need before they arrive.', 'Save changes', eventFields,
  async data => { await post(`${endpoint}/details`, data); return 'Event details updated.'; }, Object.fromEntries(eventFieldNames.map(key => [key, event[key]])));

byId('share').onclick = async () => {
  try { await navigator.clipboard.writeText(location.href.split('#')[0]); notify('Event link copied.'); }
  catch { notify('Copy the event URL from your browser address bar.'); }
};

byId('bookmark').onclick = async eventClick => {
  const control = eventClick.currentTarget;
  control.disabled = true;
  try {
    if (event.saved) await request(`${endpoint}/save`, { method: 'DELETE' });
    else await post(`${endpoint}/save`, {});
    await load();
    notify(event.saved ? 'Saved to your activity.' : 'Removed from saved ideas.');
  } catch (error) { notify(error.message); }
  finally { control.disabled = false; }
};

byId('report').onclick = () => openAction('Report this idea', 'Your report goes privately to Saath’s moderation team.', 'Send report',
  '<label class="field">Reason<select name="reason" required><option value="">Choose a reason</option><option>Spam</option><option>Unsafe activity</option><option>Misleading information</option><option>Other</option></select></label><label class="field">Details (optional)<textarea name="details" maxlength="500"></textarea></label>',
  async data => { await post(`${endpoint}/report`, data); return 'Report sent for review.'; });
byId('close-event-dialog').onclick = () => dialog.close();
load().then(() => { status.textContent = ''; }).catch(error => { status.textContent = error.message; });
