import { request } from './api.js';
import { control, link, mediaElement, node, post, submit } from './community-ui.js';

const byId = id => document.getElementById(id);
const dialog = byId('feed-dialog');
const form = byId('feed-form');
const status = byId('feed-status');
const list = byId('feed-list');
let scope = 'nearby';
let latestLoad = 0;

function renderItem(item) {
  const card = node('article', '', 'page-panel feed-card');
  const type = { idea:'New idea', achievement:'Project completed', event:'Event photo', help:'Help appeal' }[item.kind];
  const date = new Date(`${item.createdAt.replace(' ', 'T')}Z`);
  card.append(node('span', type, 'feed-tag'), node('h3', item.title), node('div', `${item.author} · ${item.city}${item.region ? `, ${item.region}` : ''} · ${date.toLocaleDateString(undefined, { dateStyle:'medium' })}`, 'note'), node('p', item.body));
  if (item.mediaType) card.append(mediaElement(item.id, item.mediaType, item.title));
  const actions = node('div', '', 'community-line');
  if (item.ideaId) actions.append(link('View event', `/ideas/${item.ideaId}`));
  if (item.kind === 'help' && !item.own) {
    if (item.responded) actions.append(node('span', 'Offer sent privately', 'note'));
    else actions.append(control('Offer help privately', event => {
      event.currentTarget.hidden = true;
      actions.append(responseForm(item));
    }, 'button primary small'));
  }
  if (actions.childElementCount) card.append(actions);
  return card;
}

function responseForm(item) {
  const form = node('form', '', 'inline-response');
  const label = node('label', 'How can you help?', 'field');
  const input = node('textarea');
  input.name = 'message'; input.maxLength = 600; input.required = true;
  label.append(input);
  const send = node('button', 'Send offer', 'button primary small');
  const state = node('p', '', 'note'); state.setAttribute('role','status');
  form.append(label, node('p', 'Your account email and message go only to the poster.', 'note'), send, state);
  form.onsubmit = event => submit(event,state,async values => {
    await post(`/api/feed/${item.id}/respond`,Object.fromEntries(values));
    await load();
    return 'Offer sent.';
  });
  return form;
}

function myPost(item) {
  const row = node('div', '', 'feed-mini');
  row.append(node('strong', item.title), node('p', {pending:'Awaiting review',approved:'Published',rejected:'Declined by a moderator'}[item.status], 'note'));
  if (item.mediaType) row.append(link('Open attachment',`/api/feed/${item.id}/media`));
  const remove = control('Remove', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try { await request(`/api/feed/${item.id}`, { method:'DELETE' }); await load(); }
    catch (error) { status.textContent = error.message; button.disabled = false; }
  });
  const actions = node('div','', 'community-line');
  actions.append(remove);
  row.append(actions);
  return row;
}

function syncForm() {
  const photo = form.elements.kind.value === 'event';
  byId('feed-event-label').hidden = !photo;
  const select = form.elements.ideaId;
  select.disabled = !photo;
  select.required = photo;
  byId('feed-media').required = photo;
  byId('feed-media').accept = photo ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,video/mp4,video/webm';
  byId('feed-event-empty').hidden = !photo || select.options.length > 1;
}

async function load() {
  const version = ++latestLoad;
  const data = await request(`/api/feed?scope=${scope}`);
  if (version !== latestLoad) return;
  byId('feed-place').textContent = data.location ? `Updates, achievements and requests for help around ${data.location}.` : 'Set your location to see activity near you.';
  byId('feed-profile').hidden = Boolean(data.location) || scope === 'all';
  byId('new-feed-post').disabled = !data.location;
  status.textContent = data.items.length ? '' : scope === 'nearby' && !data.location ? 'Add your city, state and country to start your local feed.' : 'No recent activity to show here yet.';
  list.replaceChildren(...data.items.map(renderItem));
  const select = form.elements.ideaId;
  const option = (title, value) => { const item = node('option', title); item.value = value; return item; };
  select.replaceChildren(option('Select an event',''), ...data.events.map(event => option(event.title,event.id)));
  byId('own-posts').replaceChildren(...(data.own.length ? data.own.map(myPost) : [node('p','Your photos and appeals will appear here.','note')]));
  byId('appeal-inbox').replaceChildren(...(data.responses.length ? data.responses.map(response => {
    const row = node('div','','feed-mini');
    row.append(node('strong',response.title), node('p',`${response.name} · ${response.email}`,'note'), node('p',response.message,'community-copy'));
    return row;
  }) : [node('p','Private offers of help will appear here.','note')]));
  syncForm();
}

for (const button of document.querySelectorAll('[data-scope]')) button.onclick = () => {
  scope = button.dataset.scope;
  for (const control of document.querySelectorAll('[data-scope]')) control.setAttribute('aria-pressed',String(control === button));
  load().catch(error => { status.textContent = error.message; });
};
byId('new-feed-post').onclick = () => { byId('feed-form-status').textContent = ''; dialog.showModal(); };
byId('feed-close').onclick = () => dialog.close();
form.elements.kind.onchange = syncForm;
form.onsubmit = event => submit(event,byId('feed-form-status'),async values => {
  if (values.get('media')?.size > 12 * 1024 * 1024) throw new Error('Choose a file up to 12 MB.');
  await request('/api/feed',{ method:'POST', body:values });
  form.reset();
  dialog.close();
  await load();
  status.textContent = 'Update submitted for review. See its status under Your updates.';
  return '';
});
load().catch(error => { status.textContent = error.message; });
